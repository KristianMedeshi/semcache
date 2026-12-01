import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { FakeModel } from '@nestjs/ai/testing';
import { ConfigService } from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import { DEFAULT_LM_STUDIO_API_KEY, type LlmEnv, resolveBootstrapModel } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import { DatabaseModule } from '../db/database.module';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import { LlmProvidersController } from '../providers/llm-providers.controller';
import { LlmProvidersService } from '../providers/llm-providers.service';
import { LlmController } from './llm.controller';
import { LlmService } from './llm.service';
import { LlmPolicy } from './policies/llm.policy';
import {
  LlmProviderClientFactory,
  createLanguageModelForProvider,
} from './provider-client.factory';

@Module({
  imports: [
    DatabaseModule,
    AiModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<LlmEnv, true>) => {
        const bootstrapProvider = config.getOrThrow('BOOTSTRAP_LLM_PROVIDER');
        const bootstrapModel = resolveBootstrapModel(
          bootstrapProvider,
          config.get('BOOTSTRAP_LLM_MODEL'),
        );
        const bootstrapApiKey = (config.get('BOOTSTRAP_LLM_API_KEY') ?? '').trim();
        const bootstrapBaseUrl = config.get('BOOTSTRAP_LLM_BASE_URL') ?? '';

        const effectiveApiKey =
          bootstrapApiKey ||
          (bootstrapProvider === LlmProviderType.LM_STUDIO ? DEFAULT_LM_STUDIO_API_KEY : '');

        const defaultModel =
          config.getOrThrow('NODE_ENV') === 'test' && bootstrapApiKey.length === 0
            ? new FakeModel(() => 'Simulated assistant response', {
                provider: bootstrapProvider,
                modelId: bootstrapModel,
              })
            : createLanguageModelForProvider({
                type: bootstrapProvider,
                apiKey: effectiveApiKey || 'unconfigured-api-key',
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
