import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import type { LanguageModel } from 'ai';
import { type LlmEnv, type LlmProviderDefaults, normalizeLocalModelId } from '../config/llm.env';

export interface CreateLanguageModelParams {
  type: LlmProviderType;
  apiKey: string;
  baseUrl?: string | null;
  modelId: string;
}

/**
 * Instantiates an AI SDK `LanguageModel` for the given provider backend and API key.
 */
export function createLanguageModelForProvider(
  params: CreateLanguageModelParams,
  providerDefaults: Record<LlmProviderType, LlmProviderDefaults>,
): LanguageModel {
  const defaults = providerDefaults[params.type];
  const baseURL = params.baseUrl?.trim().replace(/\/+$/, '') || defaults.baseUrl;
  const apiKey = params.apiKey || defaults.apiKey || '';

  switch (params.type) {
    case LlmProviderType.GEMINI: {
      const google = createGoogleGenerativeAI({ apiKey, baseURL });
      return google(params.modelId);
    }

    case LlmProviderType.LM_STUDIO: {
      const lmStudio = createOpenAICompatible({
        name: 'lmstudio',
        baseURL,
        apiKey,
      });
      return lmStudio.chatModel(normalizeLocalModelId(params.modelId));
    }

    case LlmProviderType.OPENROUTER: {
      const openrouter = createOpenAICompatible({
        name: 'openrouter',
        baseURL,
        apiKey,
        headers: {
          'X-Title': 'SemCache',
        },
      });
      return openrouter.chatModel(params.modelId);
    }
  }
}

@Injectable()
export class LlmProviderClientFactory {
  constructor(private readonly config: ConfigService<LlmEnv, true>) {}

  /**
   * Instantiates an AI SDK `LanguageModel` for the given provider backend and decrypted API key.
   */
  createLanguageModel(params: CreateLanguageModelParams): LanguageModel {
    return createLanguageModelForProvider(params, this.config.getOrThrow('LLM_PROVIDER_DEFAULTS'));
  }
}
