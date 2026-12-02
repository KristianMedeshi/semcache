import { Module } from '@nestjs/common';
import { AiModule } from '@nestjs/ai';
import { ConfigService } from '@semcache/shared-config';
import type { LlmEnv } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import { DatabaseModule } from '../db/database.module';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import { LlmProvidersController } from '../providers/llm-providers.controller';
import { LlmProvidersService } from '../providers/llm-providers.service';
import { LlmController } from './llm.controller';
import { LlmRateLimiterService } from './llm-rate-limiter.service';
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
      useFactory: (config: ConfigService<LlmEnv, true>) => ({
        models: {
          default: createLanguageModelForProvider(
            {
              type: config.getOrThrow('FALLBACK_LLM_PROVIDER'),
              apiKey: config.getOrThrow('FALLBACK_LLM_API_KEY'),
              baseUrl: config.getOrThrow('FALLBACK_LLM_BASE_URL'),
              modelId: config.getOrThrow('FALLBACK_LLM_MODEL'),
            },
            config.getOrThrow('LLM_PROVIDER_DEFAULTS'),
          ),
        },
        defaults: {
          timeout: config.getOrThrow('LLM_TIMEOUT_MS'),
          retry: { attempts: 2 },
        },
      }),
    }),
  ],
  controllers: [LlmController, LlmProvidersController],
  providers: [
    ApiKeyCryptoService,
    LlmConfigRepository,
    LlmProviderClientFactory,
    LlmProvidersService,
    LlmRateLimiterService,
    LlmService,
    LlmPolicy,
  ],
  exports: [LlmService, LlmProvidersService, LlmRateLimiterService, LlmConfigRepository, ApiKeyCryptoService],
})
export class LlmModule {}
