import {
  baseEnvSchema,
  checkInternalSecret,
  defaultString,
  emptyToUndefined,
  optionalString,
  positiveInt,
  z,
} from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import { parseEncryptionKey } from '../crypto/api-key-crypto.service';

export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';
export const DEFAULT_LLM_TIMEOUT_MS = 180_000;
export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_LM_STUDIO_BASE_URL = 'http://localhost:1234/v1';
export const DEFAULT_LM_STUDIO_MODEL = 'support-llm';
export const DEFAULT_LM_STUDIO_API_KEY = 'lm-studio';

export const DEFAULT_PROVIDER_MODELS: Record<LlmProviderType, string> = {
  [LlmProviderType.OPENROUTER]: DEFAULT_OPENROUTER_MODEL,
  [LlmProviderType.GEMINI]: DEFAULT_GEMINI_MODEL,
  [LlmProviderType.LM_STUDIO]: DEFAULT_LM_STUDIO_MODEL,
};

export const DEFAULT_PROVIDER_NAMES: Record<LlmProviderType, string> = {
  [LlmProviderType.OPENROUTER]: 'OpenRouter',
  [LlmProviderType.GEMINI]: 'Google Gemini',
  [LlmProviderType.LM_STUDIO]: 'LM Studio',
};

const FREE_MODEL_PATTERN = /^(openrouter\/free|[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+:free)$/;

/**
 * Validates that an OpenRouter model identifier is explicitly zero-cost (`openrouter/free` or `*:free`).
 */
export function isFreeOpenRouterModel(modelId: string): boolean {
  return FREE_MODEL_PATTERN.test(modelId.trim());
}

/**
 * Normalizes `local/<name>` or `<name>:local` identifiers into the raw LM Studio model ID.
 */
export function normalizeLocalModelId(modelId: string): string {
  const trimmed = modelId.trim();
  if (trimmed.startsWith('local/')) {
    return trimmed.slice('local/'.length);
  }
  if (trimmed.endsWith(':local')) {
    return trimmed.slice(0, -':local'.length);
  }
  return trimmed;
}

/**
 * Resolves the effective bootstrap model ID for a given provider type.
 */
export function resolveBootstrapModel(provider: LlmProviderType, model?: string): string {
  const trimmed = model?.trim();
  if (trimmed && trimmed.length > 0) {
    return trimmed;
  }
  return DEFAULT_PROVIDER_MODELS[provider];
}

/**
 * Shared Zod field for `BOOTSTRAP_LLM_PROVIDER` (case-insensitive enum with OpenRouter default).
 */
export const bootstrapLlmProviderSchema = z.preprocess(
  (val) => {
    const normalized = emptyToUndefined(val);
    return typeof normalized === 'string' ? normalized.toLowerCase() : normalized;
  },
  z
    .enum([LlmProviderType.OPENROUTER, LlmProviderType.GEMINI, LlmProviderType.LM_STUDIO])
    .default(LlmProviderType.OPENROUTER),
);

/**
 * Validates `ENCRYPTION_KEY` format and records a Zod custom issue on failure.
 */
export function validateEncryptionKeyIssue(
  value: string,
  ctx: z.RefinementCtx,
  path?: (string | number)[],
): void {
  try {
    parseEncryptionKey(value);
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      ...(path ? { path } : {}),
      message:
        error instanceof Error
          ? error.message
          : 'ENCRYPTION_KEY must be a valid 256-bit hex or base64 key',
    });
  }
}

export const llmEnvSchema = baseEnvSchema
  .extend({
    LLM_SERVICE_HOST: optionalString(),
    LLM_SERVICE_PORT: positiveInt('LLM_SERVICE_PORT').optional(),
    DATABASE_URL: defaultString(''),
    ENCRYPTION_KEY: defaultString(''),
    BOOTSTRAP_LLM_PROVIDER: bootstrapLlmProviderSchema,
    BOOTSTRAP_LLM_MODEL: optionalString(),
    BOOTSTRAP_LLM_API_KEY: defaultString(''),
    BOOTSTRAP_LLM_BASE_URL: defaultString('').transform((val) => val.replace(/\/+$/, '')),
    LLM_TIMEOUT_MS: positiveInt('LLM_TIMEOUT_MS').default(DEFAULT_LLM_TIMEOUT_MS),
    INTERNAL_SERVICE_SECRET: defaultString(''),
  })
  .superRefine(checkInternalSecret)
  .superRefine((data, ctx) => {
    if (data.ENCRYPTION_KEY.length > 0) {
      validateEncryptionKeyIssue(data.ENCRYPTION_KEY, ctx, ['ENCRYPTION_KEY']);
    } else if (
      data.NODE_ENV === 'production' &&
      data.BOOTSTRAP_LLM_PROVIDER !== LlmProviderType.LM_STUDIO
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['ENCRYPTION_KEY'],
        message: 'Missing required environment variable: ENCRYPTION_KEY',
      });
    }
  });

export type LlmEnv = z.infer<typeof llmEnvSchema>;
