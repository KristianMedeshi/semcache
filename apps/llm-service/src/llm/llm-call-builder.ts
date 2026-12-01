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
  DEFAULT_LM_STUDIO_API_KEY,
  type LlmEnv,
  isFreeOpenRouterModel,
  normalizeLocalModelId,
  resolveBootstrapModel,
} from '../config/llm.env';
import type { LlmProviderClientFactory } from './provider-client.factory';

export {
  formatProviderErrorLog,
  sanitizeProviderErrorMessage,
  sanitizeSecretText,
} from './llm-error.helpers';

export interface PreparedChatCall {
  targetModel: string;
  callOptions: AiCallOptions;
  secrets: string[];
}

export interface BuildAiCallOptionsParams {
  model?: AiCallOptions['model'];
  fallback?: AiCallOptions['fallback'];
  timeout: number;
  instructions?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  temperature?: number;
  maxTokens?: number;
}

export function buildAiCallOptions(params: BuildAiCallOptionsParams): AiCallOptions {
  return {
    ...(params.model ? { model: params.model } : {}),
    ...(params.fallback ? { fallback: params.fallback } : {}),
    timeout: params.timeout,
    ...(params.instructions !== undefined ? { instructions: params.instructions } : {}),
    messages: params.messages,
    ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
    ...(params.maxTokens !== undefined ? { maxOutputTokens: params.maxTokens } : {}),
  };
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
  const rawTargetModel = requestedModel || bootstrapModel;
  const targetModel =
    bootstrapProvider === LlmProviderType.LM_STUDIO
      ? normalizeLocalModelId(rawTargetModel)
      : rawTargetModel;

  if (
    requestedModel &&
    bootstrapProvider === LlmProviderType.OPENROUTER &&
    !isFreeOpenRouterModel(targetModel)
  ) {
    throw new BadRequestException(FREE_OPENROUTER_MODEL_MESSAGE);
  }

  const rawApiKey = (config.get('BOOTSTRAP_LLM_API_KEY') ?? '').trim();
  const effectiveApiKey =
    rawApiKey || (bootstrapProvider === LlmProviderType.LM_STUDIO ? DEFAULT_LM_STUDIO_API_KEY : '');
  const bootstrapBaseUrl = config.get('BOOTSTRAP_LLM_BASE_URL') ?? '';
  const timeout = config.getOrThrow('LLM_TIMEOUT_MS');

  if (effectiveApiKey.length === 0) {
    if (config.getOrThrow('NODE_ENV') !== 'test') {
      throw new ServiceUnavailableException(
        'No LLM provider configured in PostgreSQL and BOOTSTRAP_LLM_API_KEY is not configured',
      );
    }

    return {
      targetModel,
      callOptions: buildAiCallOptions({
        timeout,
        instructions,
        messages,
        temperature: dto.temperature,
        maxTokens: dto.maxTokens,
      }),
      secrets: [],
    };
  }

  const languageModel = providerClientFactory.createLanguageModel({
    type: bootstrapProvider,
    apiKey: effectiveApiKey,
    baseUrl: bootstrapBaseUrl || null,
    modelId: targetModel,
  });

  return {
    targetModel,
    callOptions: buildAiCallOptions({
      model: languageModel,
      timeout,
      instructions,
      messages,
      temperature: dto.temperature,
      maxTokens: dto.maxTokens,
    }),
    secrets: rawApiKey ? [rawApiKey] : [],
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
