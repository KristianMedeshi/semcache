import type { OpenAICompatibleProvider } from '@ai-sdk/openai-compatible';
import { AiService } from '@nestjs/ai';
import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type {
  LlmChatCompletionRequestDto,
  LlmChatCompletionResponseDto,
  LlmChatStreamEventDto,
} from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { Observable } from 'rxjs';
import { type LlmEnv, isFreeOpenRouterModel, isLocalLlmModel } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import type { LlmProviderRecord } from '../db/schema';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import {
  buildLlmCompletionResponse,
  extractPromptMessages,
  formatProviderErrorLog,
  prepareLlmChatCall,
  sanitizeProviderErrorMessage,
} from './llm-call-builder';
import { LlmProviderClientFactory } from './provider-client.factory';

export const OPENROUTER_PROVIDER = Symbol('OPENROUTER_PROVIDER');
export const LM_STUDIO_PROVIDER = Symbol('LM_STUDIO_PROVIDER');

interface ResolvedRuntimeCall {
  targetModel: string;
  callOptions: ReturnType<typeof prepareLlmChatCall>['callOptions'];
  secrets: string[];
}

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(
    private readonly aiService: AiService,
    private readonly config: ConfigService<LlmEnv, true>,
    @Inject(OPENROUTER_PROVIDER) private readonly openRouterProvider: OpenAICompatibleProvider,
    @Optional()
    @Inject(LM_STUDIO_PROVIDER)
    private readonly lmStudioProvider?: OpenAICompatibleProvider | null,
    @Optional() private readonly llmConfigRepository?: LlmConfigRepository,
    @Optional() private readonly apiKeyCryptoService?: ApiKeyCryptoService,
    @Optional() private readonly providerClientFactory?: LlmProviderClientFactory,
  ) {}

  async generateChatCompletion(
    dto: LlmChatCompletionRequestDto,
  ): Promise<LlmChatCompletionResponseDto> {
    const { targetModel, callOptions, secrets } = await this.resolveChatCall(dto);
    const startedAt = performance.now();

    try {
      const result = await this.aiService.generateText(callOptions);
      return buildLlmCompletionResponse(result, targetModel, startedAt);
    } catch (error) {
      throw this.toProviderException(error, targetModel, secrets);
    }
  }

  streamChatCompletion(dto: LlmChatCompletionRequestDto): Observable<LlmChatStreamEventDto> {
    return new Observable<LlmChatStreamEventDto>((subscriber) => {
      let aborted = false;
      let abortStream: (() => void) | undefined;

      const run = async () => {
        const { targetModel, callOptions, secrets } = await this.resolveChatCall(dto);
        const startedAt = performance.now();
        const stream = this.aiService.streamText(callOptions);
        abortStream = () => stream.abort();

        if (aborted) {
          stream.abort();
          return;
        }

        try {
          for await (const delta of stream.textStream) {
            if (aborted) {
              return;
            }
            if (delta.length > 0) {
              subscriber.next({ type: 'delta', delta });
            }
          }

          const result = await stream.result;
          if (aborted) {
            return;
          }

          subscriber.next({
            type: 'done',
            completion: buildLlmCompletionResponse(result, targetModel, startedAt),
          });
          subscriber.complete();
        } catch (error) {
          if (!aborted) {
            subscriber.error(this.toProviderException(error, targetModel, secrets));
          }
        }
      };

      void run().catch((error: unknown) => {
        if (!aborted) {
          subscriber.error(error);
        }
      });

      return () => {
        aborted = true;
        abortStream?.();
      };
    });
  }

  private async resolveChatCall(dto: LlmChatCompletionRequestDto): Promise<ResolvedRuntimeCall> {
    const providerEnv = this.config.get('LLM_PROVIDER') ?? 'openrouter';
    const lmStudioDefaultModel = this.config.get('LM_STUDIO_DEFAULT_MODEL') ?? 'support-llm';
    const allowedLocalModels = [
      ...(this.config.get('LM_STUDIO_ALLOWED_MODELS') ?? ['support-llm', 'qwen/qwen3-1.7b']),
      lmStudioDefaultModel,
    ];
    const requestedModel = dto.model?.trim();
    const useLocalProvider =
      providerEnv === 'lmstudio' ||
      (requestedModel !== undefined && isLocalLlmModel(requestedModel, allowedLocalModels));

    if (
      useLocalProvider ||
      !this.llmConfigRepository ||
      !this.apiKeyCryptoService ||
      !this.providerClientFactory
    ) {
      const prepared = prepareLlmChatCall(
        dto,
        this.config,
        this.openRouterProvider,
        this.lmStudioProvider,
      );
      return { ...prepared, secrets: [] };
    }

    const { instructions, messages } = extractPromptMessages(dto);
    const snapshot = await this.llmConfigRepository.getRuntimeResolutionSnapshot();

    if (!snapshot.hasAnyProvider) {
      if (this.config.getOrThrow('NODE_ENV') === 'test') {
        const prepared = prepareLlmChatCall(
          dto,
          this.config,
          this.openRouterProvider,
          this.lmStudioProvider,
        );
        return { ...prepared, secrets: [] };
      }

      throw new ServiceUnavailableException(
        'No LLM provider configured in PostgreSQL. Seed an initial provider or configure one in the admin panel.',
      );
    }

    let primaryProvider: LlmProviderRecord | null = null;
    let targetModel = '';
    let attachFallback = false;

    if (!requestedModel) {
      if (
        !snapshot.activeProvider ||
        !snapshot.activeModel ||
        !snapshot.activeProvider.enabled ||
        !snapshot.activeModel.enabled
      ) {
        throw new ServiceUnavailableException(
          'No active enabled LLM provider and model configured',
        );
      }
      primaryProvider = snapshot.activeProvider;
      targetModel = snapshot.activeModel.modelId;
      attachFallback = true;
    } else {
      const explicitMatch =
        await this.llmConfigRepository.findEnabledModelByIdentifier(requestedModel);
      if (explicitMatch) {
        primaryProvider = explicitMatch.provider;
        targetModel = explicitMatch.model.modelId;
        attachFallback = snapshot.activeModel?.id === explicitMatch.model.id;
      } else if (
        snapshot.activeProvider &&
        snapshot.activeProvider.enabled &&
        snapshot.activeProvider.type === LlmProviderType.OPENROUTER &&
        isFreeOpenRouterModel(requestedModel)
      ) {
        primaryProvider = snapshot.activeProvider;
        targetModel = requestedModel;
        attachFallback = true;
      } else {
        throw new BadRequestException('Requested LLM model is not enabled or supported');
      }
    }

    if (!primaryProvider.encryptedApiKey) {
      throw new ServiceUnavailableException(
        `LLM provider "${primaryProvider.name}" has no stored API key`,
      );
    }

    const secrets: string[] = [];
    const primaryApiKey = this.apiKeyCryptoService.decrypt(primaryProvider.encryptedApiKey);
    secrets.push(primaryApiKey);

    const primaryLanguageModel = this.providerClientFactory.createLanguageModel({
      type: primaryProvider.type as LlmProviderType,
      apiKey: primaryApiKey,
      baseUrl: primaryProvider.baseUrl,
      modelId: targetModel,
    });

    let fallbackLanguageModel:
      ReturnType<LlmProviderClientFactory['createLanguageModel']> | undefined;
    if (
      attachFallback &&
      snapshot.fallbackProvider &&
      snapshot.fallbackModel &&
      snapshot.fallbackProvider.enabled &&
      snapshot.fallbackModel.enabled &&
      snapshot.fallbackProvider.encryptedApiKey
    ) {
      const fallbackApiKey = this.apiKeyCryptoService.decrypt(
        snapshot.fallbackProvider.encryptedApiKey,
      );
      secrets.push(fallbackApiKey);
      fallbackLanguageModel = this.providerClientFactory.createLanguageModel({
        type: snapshot.fallbackProvider.type as LlmProviderType,
        apiKey: fallbackApiKey,
        baseUrl: snapshot.fallbackProvider.baseUrl,
        modelId: snapshot.fallbackModel.modelId,
      });
    }

    const callOptions: ReturnType<typeof prepareLlmChatCall>['callOptions'] = {
      model: primaryLanguageModel,
      ...(fallbackLanguageModel ? { fallback: fallbackLanguageModel } : {}),
      timeout: primaryProvider.timeoutMs,
      ...(instructions !== undefined ? { instructions } : {}),
      messages,
      ...(dto.temperature !== undefined ? { temperature: dto.temperature } : {}),
      ...(dto.maxTokens !== undefined ? { maxOutputTokens: dto.maxTokens } : {}),
    };

    return { targetModel, callOptions, secrets };
  }

  private toProviderException(
    error: unknown,
    targetModel: string,
    secrets: readonly string[] = [],
  ): HttpException {
    if (error instanceof HttpException) {
      return error;
    }

    this.logger.error(formatProviderErrorLog(error, targetModel, secrets));
    const detail = sanitizeProviderErrorMessage(error, secrets);
    return new BadGatewayException(
      detail
        ? `Failed to generate completion: ${detail}`
        : 'Failed to generate completion from LLM provider',
    );
  }
}
