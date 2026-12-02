import type { AiCallOptions, AiTextResult } from '@nestjs/ai';
import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@semcache/shared-config';
import {
  FREE_OPENROUTER_MODEL_MESSAGE,
  type LlmChatCompletionRequestDto,
  type LlmChatCompletionResponseDto,
} from '@semcache/shared-dtos';
import { ChatMessageRole, LlmProviderType } from '@semcache/shared-types';
import { type LlmEnv, isFreeOpenRouterModel, normalizeLocalModelId } from '../config/llm.env';
import type { LlmProviderClientFactory } from './provider-client.factory';

export {
  formatProviderErrorLog,
  sanitizeProviderErrorMessage,
  sanitizeSecretText,
} from './llm-error.helpers';

export interface PreparedChatCall {
  providerType: LlmProviderType;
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
    instructions,
    messages,
  };
}

export function prepareFallbackLlmCall(
  dto: LlmChatCompletionRequestDto,
  config: ConfigService<LlmEnv, true>,
  providerClientFactory: LlmProviderClientFactory,
): PreparedChatCall {
  const { instructions, messages } = extractPromptMessages(dto);
  const fallbackProvider = config.getOrThrow('FALLBACK_LLM_PROVIDER');
  const fallbackModel = config.getOrThrow('FALLBACK_LLM_MODEL');
  const requestedModel = dto.model?.trim();
  const rawTargetModel = requestedModel || fallbackModel;
  const targetModel =
    fallbackProvider === LlmProviderType.LM_STUDIO
      ? normalizeLocalModelId(rawTargetModel)
      : rawTargetModel;

  if (
    requestedModel &&
    fallbackProvider === LlmProviderType.OPENROUTER &&
    !isFreeOpenRouterModel(targetModel)
  ) {
    throw new BadRequestException(FREE_OPENROUTER_MODEL_MESSAGE);
  }

  const apiKey = config.getOrThrow('FALLBACK_LLM_API_KEY');
  const baseUrl = config.getOrThrow('FALLBACK_LLM_BASE_URL');
  const timeout = config.getOrThrow('LLM_TIMEOUT_MS');

  const languageModel = providerClientFactory.createLanguageModel({
    type: fallbackProvider,
    apiKey,
    baseUrl,
    modelId: targetModel,
  });

  return {
    providerType: fallbackProvider,
    targetModel,
    callOptions: buildAiCallOptions({
      model: languageModel,
      timeout,
      instructions,
      messages,
      temperature: dto.temperature,
      maxTokens: dto.maxTokens,
    }),
    secrets: [apiKey],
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
