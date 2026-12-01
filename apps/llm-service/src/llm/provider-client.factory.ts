import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { Injectable } from '@nestjs/common';
import { LlmProviderType } from '@semcache/shared-types';
import type { LanguageModel } from 'ai';
import { DEFAULT_OPENROUTER_BASE_URL } from '../config/llm.env';

export interface CreateLanguageModelParams {
  type: LlmProviderType;
  apiKey: string;
  baseUrl?: string | null;
  modelId: string;
}

/**
 * Instantiates an AI SDK `LanguageModel` for the given provider backend and API key.
 */
export function createLanguageModelForProvider(params: CreateLanguageModelParams): LanguageModel {
  const normalizedBaseUrl = params.baseUrl?.trim().replace(/\/+$/, '');

  if (params.type === LlmProviderType.GEMINI) {
    const google = createGoogleGenerativeAI({
      apiKey: params.apiKey,
      ...(normalizedBaseUrl ? { baseURL: normalizedBaseUrl } : {}),
    });
    return google(params.modelId);
  }

  const openrouter = createOpenAICompatible({
    name: 'openrouter',
    baseURL: normalizedBaseUrl || DEFAULT_OPENROUTER_BASE_URL,
    apiKey: params.apiKey,
    headers: {
      'X-Title': 'SemCache',
    },
  });
  return openrouter.chatModel(params.modelId);
}

@Injectable()
export class LlmProviderClientFactory {
  /**
   * Instantiates an AI SDK `LanguageModel` for the given provider backend and decrypted API key.
   */
  createLanguageModel(params: CreateLanguageModelParams): LanguageModel {
    return createLanguageModelForProvider(params);
  }
}
