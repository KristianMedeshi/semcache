import { AiService } from '@nestjs/ai';
import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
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
import { type LlmEnv, isFreeOpenRouterModel, normalizeLocalModelId } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import type { LlmProviderRecord } from '../db/schema';
import {
  LlmConfigRepository,
  type LlmRuntimeResolutionSnapshot,
} from '../providers/llm-config.repository';
import {
  type PreparedChatCall,
  buildAiCallOptions,
  buildLlmCompletionResponse,
  extractPromptMessages,
  formatProviderErrorLog,
  prepareFallbackLlmCall,
  sanitizeProviderErrorMessage,
} from './llm-call-builder';
import { LlmRateLimiterService } from './llm-rate-limiter.service';
import { LlmProviderClientFactory } from './provider-client.factory';

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(
    private readonly aiService: AiService,
    private readonly config: ConfigService<LlmEnv, true>,
    @Optional() private readonly llmConfigRepository?: LlmConfigRepository,
    @Optional() private readonly apiKeyCryptoService?: ApiKeyCryptoService,
    @Optional() private readonly providerClientFactory?: LlmProviderClientFactory,
    @Optional() private readonly rateLimiter?: LlmRateLimiterService,
  ) {}

  async generateChatCompletion(
    dto: LlmChatCompletionRequestDto,
  ): Promise<LlmChatCompletionResponseDto> {
    const { providerType, targetModel, callOptions, secrets } = await this.resolveChatCall(dto);
    await this.rateLimiter?.acquire(providerType);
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
        const { providerType, targetModel, callOptions, secrets } = await this.resolveChatCall(dto);
        await this.rateLimiter?.acquire(providerType);
        if (aborted) {
          return;
        }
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

  private async resolveChatCall(dto: LlmChatCompletionRequestDto): Promise<PreparedChatCall> {
    const clientFactory = this.providerClientFactory ?? new LlmProviderClientFactory(this.config);
    const hasDatabaseUrl = (this.config.get('DATABASE_URL') ?? '').trim().length > 0;
    const isTestEnv = this.config.getOrThrow('NODE_ENV') === 'test';
    const shouldQueryDb =
      Boolean(this.llmConfigRepository && this.apiKeyCryptoService) &&
      (isTestEnv || hasDatabaseUrl);

    if (!shouldQueryDb || !this.llmConfigRepository || !this.apiKeyCryptoService) {
      return this.resolveFallbackChatCall(dto, clientFactory, 'database_not_configured');
    }

    const snapshot = await this.llmConfigRepository.getRuntimeResolutionSnapshot();
    if (!snapshot.hasAnyProvider) {
      return this.resolveFallbackChatCall(dto, clientFactory, 'no_providers_in_db');
    }

    const resolvedPrimary = await this.resolvePrimaryTarget(dto.model?.trim(), snapshot);
    if (!resolvedPrimary) {
      return this.resolveFallbackChatCall(dto, clientFactory, 'no_active_model_in_db');
    }

    const { instructions, messages } = extractPromptMessages(dto);
    const { primaryProvider, targetModel, attachFallback } = resolvedPrimary;

    if (!primaryProvider.encryptedApiKey) {
      throw new ServiceUnavailableException(
        `LLM provider "${primaryProvider.name}" has no stored API key`,
      );
    }

    const secrets: string[] = [];
    const primaryApiKey = this.apiKeyCryptoService.decrypt(primaryProvider.encryptedApiKey);
    secrets.push(primaryApiKey);

    const primaryLanguageModel = clientFactory.createLanguageModel({
      type: primaryProvider.type as LlmProviderType,
      apiKey: primaryApiKey,
      baseUrl: primaryProvider.baseUrl,
      modelId: targetModel,
    });

    const fallbackLanguageModel = this.buildFallbackModel(
      attachFallback,
      snapshot,
      clientFactory,
      secrets,
    );

    return {
      providerType: primaryProvider.type as LlmProviderType,
      targetModel,
      callOptions: buildAiCallOptions({
        model: primaryLanguageModel,
        fallback: fallbackLanguageModel,
        timeout: primaryProvider.timeoutMs,
        instructions,
        messages,
        temperature: dto.temperature,
        maxTokens: dto.maxTokens,
      }),
      secrets,
    };
  }

  private resolveFallbackChatCall(
    dto: LlmChatCompletionRequestDto,
    clientFactory: LlmProviderClientFactory,
    reason: 'database_not_configured' | 'no_providers_in_db' | 'no_active_model_in_db',
  ): PreparedChatCall {
    const prepared = prepareFallbackLlmCall(dto, this.config, clientFactory);
    this.logger.warn(
      JSON.stringify({
        event: 'llm.chat.using_fallback_model',
        reason,
        provider: this.config.getOrThrow('FALLBACK_LLM_PROVIDER'),
        model: prepared.targetModel,
      }),
    );
    return prepared;
  }

  private async resolvePrimaryTarget(
    requestedModel: string | undefined,
    snapshot: LlmRuntimeResolutionSnapshot,
  ): Promise<{
    primaryProvider: LlmProviderRecord;
    targetModel: string;
    attachFallback: boolean;
  } | null> {
    let primaryProvider: LlmProviderRecord;
    let targetModel: string;
    let attachFallback = false;
    const hasActiveTarget = Boolean(
      snapshot.activeProvider?.enabled && snapshot.activeModel?.enabled,
    );

    if (!requestedModel) {
      if (!hasActiveTarget) {
        return null;
      }
      primaryProvider = snapshot.activeProvider!;
      targetModel = snapshot.activeModel!.modelId;
      attachFallback = true;
    } else {
      const explicitMatch =
        await this.llmConfigRepository!.findEnabledModelByIdentifier(requestedModel);
      if (explicitMatch) {
        primaryProvider = explicitMatch.provider;
        targetModel = explicitMatch.model.modelId;
        attachFallback = snapshot.activeModel?.id === explicitMatch.model.id;
      } else if (
        snapshot.activeProvider?.enabled &&
        snapshot.activeProvider.type === LlmProviderType.OPENROUTER &&
        isFreeOpenRouterModel(requestedModel)
      ) {
        primaryProvider = snapshot.activeProvider;
        targetModel = requestedModel;
        attachFallback = true;
      } else if (!hasActiveTarget) {
        return null;
      } else {
        throw new BadRequestException('Requested LLM model is not enabled or supported');
      }
    }

    if (primaryProvider.type === LlmProviderType.LM_STUDIO) {
      targetModel = normalizeLocalModelId(targetModel);
    }

    return { primaryProvider, targetModel, attachFallback };
  }

  private buildFallbackModel(
    attachFallback: boolean,
    snapshot: LlmRuntimeResolutionSnapshot,
    clientFactory: LlmProviderClientFactory,
    secrets: string[],
  ): ReturnType<LlmProviderClientFactory['createLanguageModel']> | undefined {
    if (
      !attachFallback ||
      !snapshot.fallbackProvider?.enabled ||
      !snapshot.fallbackModel?.enabled ||
      !snapshot.fallbackProvider.encryptedApiKey
    ) {
      return undefined;
    }

    const fallbackApiKey = this.apiKeyCryptoService!.decrypt(
      snapshot.fallbackProvider.encryptedApiKey,
    );
    secrets.push(fallbackApiKey);

    return clientFactory.createLanguageModel({
      type: snapshot.fallbackProvider.type as LlmProviderType,
      apiKey: fallbackApiKey,
      baseUrl: snapshot.fallbackProvider.baseUrl,
      modelId: snapshot.fallbackModel.modelId,
    });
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
    const statusCode = extractUpstreamStatusCode(error);
    if (statusCode === HttpStatus.TOO_MANY_REQUESTS) {
      this.rateLimiter?.notifyRateLimited(5_000);
      return new HttpException(
        detail || 'LLM provider rate limit exceeded (429)',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return new BadGatewayException(
      detail
        ? `Failed to generate completion: ${detail}`
        : 'Failed to generate completion from LLM provider',
    );
  }
}

function extractUpstreamStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const direct = (error as { statusCode?: unknown }).statusCode;
  if (typeof direct === 'number') {
    return direct;
  }
  const cause = (error as { cause?: unknown }).cause;
  if (cause && typeof cause === 'object') {
    const causeCode = (cause as { statusCode?: unknown }).statusCode;
    if (typeof causeCode === 'number') {
      return causeCode;
    }
  }
  return undefined;
}
