import type { OpenAICompatibleProvider } from '@ai-sdk/openai-compatible';
import type { AiCallOptions, AiTextResult } from '@nestjs/ai';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@semcache/shared-config';
import {
  FREE_OPENROUTER_MODEL_MESSAGE,
  type LlmChatCompletionRequestDto,
  type LlmChatCompletionResponseDto,
} from '@semcache/shared-dtos';
import { ChatMessageRole, LlmProviderType } from '@semcache/shared-types';
import {
  type LlmEnv,
  isFreeOpenRouterModel,
  normalizeLocalModelId,
  resolveBootstrapModel,
} from '../config/llm.env';
import type { LlmProviderClientFactory } from './provider-client.factory';

export interface PreparedChatCall {
  targetModel: string;
  callOptions: AiCallOptions;
  secrets: string[];
}

export function extractPromptMessages(dto: LlmChatCompletionRequestDto): {
  instructions?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
} {
  const systemParts = dto.messages
    .filter((message) => message.role === ChatMessageRole.SYSTEM)
    .map((message) => message.content.trim())
    .filter((content) => content.length > 0);
  const instructions = systemParts.length > 0 ? systemParts.join('\n\n') : undefined;

  const messages = dto.messages
    .filter((message) => message.role !== ChatMessageRole.SYSTEM)
    .map((message) => ({
      role: message.role === ChatMessageRole.USER ? ('user' as const) : ('assistant' as const),
      content: message.content,
    }));

  if (messages.length === 0) {
    throw new BadRequestException('At least one non-system message is required');
  }

  return {
    ...(instructions !== undefined ? { instructions } : {}),
    messages,
  };
}

export function prepareLocalLmStudioCall(
  dto: LlmChatCompletionRequestDto,
  config: ConfigService<LlmEnv, true>,
  lmStudioProvider?: OpenAICompatibleProvider | null,
): PreparedChatCall {
  const provider = config.get('LLM_PROVIDER') ?? 'openrouter';
  const lmStudioDefaultModel = config.get('LM_STUDIO_DEFAULT_MODEL') ?? 'support-llm';
  const requestedModel = dto.model?.trim();
  const targetModel = normalizeLocalModelId(requestedModel || lmStudioDefaultModel);
  const { instructions, messages } = extractPromptMessages(dto);

  const customModelOption =
    provider !== 'lmstudio' || targetModel !== lmStudioDefaultModel
      ? (() => {
          if (!lmStudioProvider) {
            throw new ServiceUnavailableException(
              'LM_STUDIO_BASE_URL is not configured for local models',
            );
          }
          return { model: lmStudioProvider.chatModel(targetModel) };
        })()
      : undefined;

  const callOptions: AiCallOptions = {
    ...customModelOption,
    ...(instructions !== undefined ? { instructions } : {}),
    messages,
    ...(dto.temperature !== undefined ? { temperature: dto.temperature } : {}),
    ...(dto.maxTokens !== undefined ? { maxOutputTokens: dto.maxTokens } : {}),
  };

  return { targetModel, callOptions, secrets: [] };
}

export function prepareBootstrapLlmCall(
  dto: LlmChatCompletionRequestDto,
  config: ConfigService<LlmEnv, true>,
  providerClientFactory: LlmProviderClientFactory,
): PreparedChatCall {
  const { instructions, messages } = extractPromptMessages(dto);
  const bootstrapProvider = config.getOrThrow('BOOTSTRAP_LLM_PROVIDER');
  const bootstrapModel = resolveBootstrapModel(
    bootstrapProvider,
    config.get('BOOTSTRAP_LLM_MODEL'),
  );
  const requestedModel = dto.model?.trim();
  const targetModel = requestedModel || bootstrapModel;

  if (
    requestedModel &&
    bootstrapProvider === LlmProviderType.OPENROUTER &&
    !isFreeOpenRouterModel(targetModel)
  ) {
    throw new BadRequestException(FREE_OPENROUTER_MODEL_MESSAGE);
  }

  const bootstrapApiKey = (config.get('BOOTSTRAP_LLM_API_KEY') ?? '').trim();
  const bootstrapBaseUrl = config.get('BOOTSTRAP_LLM_BASE_URL') ?? '';
  const timeout = config.getOrThrow('LLM_TIMEOUT_MS');

  if (bootstrapApiKey.length === 0) {
    if (config.getOrThrow('NODE_ENV') !== 'test') {
      throw new ServiceUnavailableException(
        'No LLM provider configured in PostgreSQL and BOOTSTRAP_LLM_API_KEY is not configured',
      );
    }

    return {
      targetModel,
      callOptions: {
        timeout,
        ...(instructions !== undefined ? { instructions } : {}),
        messages,
        ...(dto.temperature !== undefined ? { temperature: dto.temperature } : {}),
        ...(dto.maxTokens !== undefined ? { maxOutputTokens: dto.maxTokens } : {}),
      },
      secrets: [],
    };
  }

  const languageModel = providerClientFactory.createLanguageModel({
    type: bootstrapProvider,
    apiKey: bootstrapApiKey,
    baseUrl: bootstrapBaseUrl || null,
    modelId: targetModel,
  });

  return {
    targetModel,
    callOptions: {
      model: languageModel,
      timeout,
      ...(instructions !== undefined ? { instructions } : {}),
      messages,
      ...(dto.temperature !== undefined ? { temperature: dto.temperature } : {}),
      ...(dto.maxTokens !== undefined ? { maxOutputTokens: dto.maxTokens } : {}),
    },
    secrets: [bootstrapApiKey],
  };
}

export function buildLlmCompletionResponse(
  result: AiTextResult,
  targetModel: string,
  startedAt: number,
): LlmChatCompletionResponseDto {
  const latencyMs = Math.max(1, Math.round(performance.now() - startedAt));
  const promptTokens = result.usage.inputTokens ?? 0;
  const completionTokens = result.usage.outputTokens ?? 0;
  const totalTokens = result.usage.totalTokens ?? promptTokens + completionTokens;
  const resolvedModel =
    result.model?.provider !== 'fake' && result.model?.modelId ? result.model.modelId : targetModel;

  return {
    content: result.text,
    model: resolvedModel,
    latencyMs,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
    },
  };
}

/**
 * Redacts any sensitive secret values and URL `key=` query parameters from error text.
 */
export function sanitizeSecretText(text: string, secrets: readonly string[] = []): string {
  let sanitized = text.replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]');
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length > 0) {
      sanitized = sanitized.split(trimmed).join('[REDACTED]');
    }
  }
  return sanitized;
}

/**
 * Extracts a concise, secret-redacted error message for upstream provider failures.
 */
export function sanitizeProviderErrorMessage(
  error: unknown,
  secrets: readonly string[] = [],
): string {
  const rawMessage = error instanceof Error ? error.message : 'Unknown LLM provider error';
  const causeObj =
    error instanceof Error && error.cause && typeof error.cause === 'object'
      ? (error.cause as { statusCode?: unknown; message?: unknown })
      : undefined;

  const statusCode =
    typeof (error as { statusCode?: unknown })?.statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : typeof causeObj?.statusCode === 'number'
        ? causeObj.statusCode
        : undefined;

  const sanitized = sanitizeSecretText(rawMessage, secrets);
  if (statusCode === 401 || statusCode === 403) {
    return `Authentication failed (${statusCode}): ${sanitized}`;
  }
  if (statusCode === 429) {
    return `Rate limit exceeded (429): ${sanitized}`;
  }
  return sanitized;
}

export function formatProviderErrorLog(
  error: unknown,
  targetModel: string,
  secrets: readonly string[] = [],
): string {
  const causeObj =
    error instanceof Error && error.cause && typeof error.cause === 'object'
      ? (error.cause as { responseBody?: unknown; message?: unknown })
      : undefined;

  const rawResponseBody =
    causeObj?.responseBody !== undefined
      ? typeof causeObj.responseBody === 'string'
        ? causeObj.responseBody
        : JSON.stringify(causeObj.responseBody)
      : undefined;

  return JSON.stringify({
    event: 'llm.chat.provider_error',
    model: targetModel,
    error: sanitizeProviderErrorMessage(error, secrets),
    ...(rawResponseBody !== undefined
      ? { responseBody: sanitizeSecretText(rawResponseBody, secrets) }
      : typeof causeObj?.message === 'string'
        ? { cause: sanitizeSecretText(causeObj.message, secrets) }
        : {}),
  });
}
