import { createOpenAICompatible, type OpenAICompatibleProvider } from '@ai-sdk/openai-compatible';
import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { FakeModel } from '@nestjs/ai/testing';
import { ConfigService } from '@semcache/shared-config';
import { DEFAULT_LM_STUDIO_BASE_URL, type LlmEnv } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import { DatabaseModule } from '../db/database.module';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import { LlmProvidersController } from '../providers/llm-providers.controller';
import { LlmProvidersService } from '../providers/llm-providers.service';
import { LlmController } from './llm.controller';
import { LM_STUDIO_PROVIDER, LlmService, OPENROUTER_PROVIDER } from './llm.service';
import { LlmPolicy } from './policies/llm.policy';
import { LlmProviderClientFactory } from './provider-client.factory';

export function createOpenRouterProvider(
  config: ConfigService<LlmEnv, true>,
): OpenAICompatibleProvider {
  return createOpenAICompatible({
    name: 'openrouter',
    baseURL: config.getOrThrow('OPENROUTER_BASE_URL'),
    apiKey: config.get('OPENROUTER_API_KEY') || 'unconfigured-api-key',
    headers: {
      'X-Title': 'SemCache',
    },
  });
}

export function createLmStudioProvider(
  config: ConfigService<LlmEnv, true>,
): OpenAICompatibleProvider | null {
  const provider = config.get('LLM_PROVIDER') ?? 'openrouter';
  const configuredBaseUrl = config.get('LM_STUDIO_BASE_URL') ?? '';
  const baseURL =
    configuredBaseUrl.length > 0
      ? configuredBaseUrl
      : provider === 'lmstudio'
        ? DEFAULT_LM_STUDIO_BASE_URL
        : '';

  if (baseURL.length === 0) {
    return null;
  }

  return createOpenAICompatible({
    name: 'lmstudio',
    baseURL,
    apiKey: config.get('LM_STUDIO_API_KEY') || 'lm-studio',
  });
}

@Module({
  imports: [
    DatabaseModule,
    AiModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<LlmEnv, true>) => {
        const provider = config.get('LLM_PROVIDER') ?? 'openrouter';
        const openRouterApiKey = config.get('OPENROUTER_API_KEY') ?? '';
        const hasApiKey =
          openRouterApiKey.length > 0 &&
          openRouterApiKey !== 'replace_with_your_openrouter_api_key';
        const defaultModelName = config.getOrThrow('OPENROUTER_DEFAULT_MODEL');
        const lmStudioDefaultModel = config.getOrThrow('LM_STUDIO_DEFAULT_MODEL');
        const lmStudioProvider = createLmStudioProvider(config);

        const defaultModel =
          provider === 'lmstudio' && lmStudioProvider
            ? lmStudioProvider.chatModel(lmStudioDefaultModel)
            : config.getOrThrow('NODE_ENV') === 'test' && !hasApiKey
              ? new FakeModel(() => 'Simulated free OpenRouter assistant response', {
                  provider: 'openrouter',
                  modelId: defaultModelName,
                })
              : createOpenRouterProvider(config).chatModel(defaultModelName);

        return {
          models: {
            default: defaultModel,
          },
          defaults: {
            timeout: config.getOrThrow('OPENROUTER_TIMEOUT_MS'),
            retry: { attempts: 2 },
          },
        };
      },
    }),
  ],
  controllers: [LlmController, LlmProvidersController],
  providers: [
    {
      provide: OPENROUTER_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<LlmEnv, true>) => createOpenRouterProvider(config),
    },
    {
      provide: LM_STUDIO_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<LlmEnv, true>) => createLmStudioProvider(config),
    },
    ApiKeyCryptoService,
    LlmConfigRepository,
    LlmProviderClientFactory,
    LlmProvidersService,
    LlmService,
    LlmPolicy,
  ],
  exports: [LlmService, LlmProvidersService, LlmConfigRepository, ApiKeyCryptoService],
})
export class LlmModule {}
