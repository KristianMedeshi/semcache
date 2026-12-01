import { NestFactory } from '@nestjs/core';
import {
  createValidatedConfigService,
  databaseOnlyEnvSchema,
  emptyToUndefined,
  optionalString,
  z,
} from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import { AppModule } from '../app.module';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  DEFAULT_OPENROUTER_TIMEOUT_MS,
} from '../config/llm.env';
import { ApiKeyCryptoService, parseEncryptionKey } from '../crypto/api-key-crypto.service';
import {
  LlmConfigRepository,
  type SeedInitialProviderRepoResult,
} from '../providers/llm-config.repository';

export const llmSeedEnvSchema = databaseOnlyEnvSchema.extend({
  ENCRYPTION_KEY: z
    .string()
    .trim()
    .min(1, 'Missing required environment variable: ENCRYPTION_KEY')
    .superRefine((val, ctx) => {
      try {
        parseEncryptionKey(val);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message:
            error instanceof Error
              ? error.message
              : 'ENCRYPTION_KEY must be a valid 256-bit hex or base64 key',
        });
      }
    }),
  BOOTSTRAP_LLM_PROVIDER: z.preprocess(
    (val) => {
      const normalized = emptyToUndefined(val);
      return typeof normalized === 'string' ? normalized.toLowerCase() : normalized;
    },
    z
      .enum([LlmProviderType.OPENROUTER, LlmProviderType.GEMINI])
      .default(LlmProviderType.OPENROUTER),
  ),
  BOOTSTRAP_LLM_MODEL: optionalString(),
  BOOTSTRAP_LLM_API_KEY: z
    .string()
    .trim()
    .min(1, 'Missing required environment variable: BOOTSTRAP_LLM_API_KEY'),
  BOOTSTRAP_LLM_BASE_URL: optionalString(),
  BOOTSTRAP_LLM_PROVIDER_NAME: optionalString(),
});

export type LlmSeedEnv = z.infer<typeof llmSeedEnvSchema>;

export interface BootstrapSeedInput {
  provider: LlmProviderType;
  modelId: string;
  apiKey: string;
  baseUrl: string | null;
  providerName: string;
}

/**
 * Resolves normalized bootstrap provider/model defaults from validated seed environment variables.
 */
export function buildBootstrapSeedInput(
  env: Pick<
    LlmSeedEnv,
    | 'BOOTSTRAP_LLM_PROVIDER'
    | 'BOOTSTRAP_LLM_MODEL'
    | 'BOOTSTRAP_LLM_API_KEY'
    | 'BOOTSTRAP_LLM_BASE_URL'
    | 'BOOTSTRAP_LLM_PROVIDER_NAME'
  >,
): BootstrapSeedInput {
  const provider = env.BOOTSTRAP_LLM_PROVIDER;
  const defaultModel =
    provider === LlmProviderType.GEMINI ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENROUTER_MODEL;
  const defaultName = provider === LlmProviderType.GEMINI ? 'Google Gemini' : 'OpenRouter';

  return {
    provider,
    modelId: env.BOOTSTRAP_LLM_MODEL || defaultModel,
    apiKey: env.BOOTSTRAP_LLM_API_KEY,
    baseUrl: env.BOOTSTRAP_LLM_BASE_URL ? env.BOOTSTRAP_LLM_BASE_URL.replace(/\/+$/, '') : null,
    providerName: env.BOOTSTRAP_LLM_PROVIDER_NAME || defaultName,
  };
}

/**
 * Idempotently seeds the initial LLM provider, model, and active routing configuration.
 * Never overwrites or modifies existing administrator configuration if any provider exists.
 */
export async function seedInitialLlmProvider(
  repository: Pick<LlmConfigRepository, 'listProviders' | 'seedInitialProvider'>,
  cryptoService: Pick<ApiKeyCryptoService, 'encrypt'>,
  input: BootstrapSeedInput,
): Promise<SeedInitialProviderRepoResult> {
  const existingProviders = await repository.listProviders();
  if (existingProviders.length > 0) {
    return { seeded: false };
  }

  const encryptedApiKey = cryptoService.encrypt(input.apiKey);

  return repository.seedInitialProvider({
    name: input.providerName,
    type: input.provider,
    baseUrl: input.baseUrl,
    encryptedApiKey,
    timeoutMs: DEFAULT_OPENROUTER_TIMEOUT_MS,
    modelId: input.modelId,
    displayName: input.modelId,
  });
}

/**
 * CLI entrypoint for seeding the `llm-service` database via the NestJS application context.
 */
export async function runSeed(): Promise<void> {
  const config = createValidatedConfigService(llmSeedEnvSchema);
  const input = buildBootstrapSeedInput({
    BOOTSTRAP_LLM_PROVIDER: config.getOrThrow('BOOTSTRAP_LLM_PROVIDER'),
    BOOTSTRAP_LLM_MODEL: config.get('BOOTSTRAP_LLM_MODEL'),
    BOOTSTRAP_LLM_API_KEY: config.getOrThrow('BOOTSTRAP_LLM_API_KEY'),
    BOOTSTRAP_LLM_BASE_URL: config.get('BOOTSTRAP_LLM_BASE_URL'),
    BOOTSTRAP_LLM_PROVIDER_NAME: config.get('BOOTSTRAP_LLM_PROVIDER_NAME'),
  });

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const repository = app.get(LlmConfigRepository);
    const cryptoService = app.get(ApiKeyCryptoService);
    const result = await seedInitialLlmProvider(repository, cryptoService, input);

    if (result.seeded && result.provider) {
      console.info(
        `Seeded initial LLM provider "${result.provider.name}" (${result.provider.type}) with active model "${input.modelId}"`,
      );
    } else {
      console.info('LLM providers already exist in PostgreSQL; skipping bootstrap seed.');
    }
  } finally {
    await app.close();
  }
}

if (require.main === module) {
  runSeed().catch((error: unknown) => {
    console.error('Failed to seed llm-service database:', error);
    process.exitCode = 1;
  });
}
