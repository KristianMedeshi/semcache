import { createOpenAICompatible, type OpenAICompatibleProvider } from '@ai-sdk/openai-compatible';
import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { FakeModel } from '@nestjs/ai/testing';
import { ConfigService } from '@semcache/shared-config';
import { DEFAULT_LM_STUDIO_BASE_URL, type LlmEnv, resolveBootstrapModel } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import { DatabaseModule } from '../db/database.module';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import { LlmProvidersController } from '../providers/llm-providers.controller';
import { LlmProvidersService } from '../providers/llm-providers.service';
import { LlmController } from './llm.controller';
import { LM_STUDIO_PROVIDER, LlmService } from './llm.service';
import { LlmPolicy } from './policies/llm.policy';
import {
  LlmProviderClientFactory,
  createLanguageModelForProvider,
} from './provider-client.factory';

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
        const lmStudioDefaultModel = config.getOrThrow('LM_STUDIO_DEFAULT_MODEL');
        const lmStudioProvider = createLmStudioProvider(config);

        const bootstrapProvider = config.getOrThrow('BOOTSTRAP_LLM_PROVIDER');
        const bootstrapModel = resolveBootstrapModel(
          bootstrapProvider,
          config.get('BOOTSTRAP_LLM_MODEL'),
        );
        const bootstrapApiKey = (config.get('BOOTSTRAP_LLM_API_KEY') ?? '').trim();
        const bootstrapBaseUrl = config.get('BOOTSTRAP_LLM_BASE_URL') ?? '';

        const defaultModel =
          provider === 'lmstudio' && lmStudioProvider
            ? lmStudioProvider.chatModel(lmStudioDefaultModel)
            : config.getOrThrow('NODE_ENV') === 'test' && bootstrapApiKey.length === 0
              ? new FakeModel(() => 'Simulated assistant response', {
                  provider: bootstrapProvider,
                  modelId: bootstrapModel,
                })
              : createLanguageModelForProvider({
                  type: bootstrapProvider,
                  apiKey: bootstrapApiKey || 'unconfigured-api-key',
                  baseUrl: bootstrapBaseUrl || null,
                  modelId: bootstrapModel,
                });

        return {
          models: {
            default: defaultModel,
          },
          defaults: {
            timeout: config.getOrThrow('LLM_TIMEOUT_MS'),
            retry: { attempts: 2 },
          },
        };
      },
    }),
  ],
  controllers: [LlmController, LlmProvidersController],
  providers: [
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
