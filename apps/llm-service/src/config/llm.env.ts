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

const FREE_MODEL_PATTERN = /^(openrouter\/free|[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+:free)$/;

/**
 * Validates that an OpenRouter model identifier is explicitly zero-cost (`openrouter/free` or `*:free`).
 */
export function isFreeOpenRouterModel(modelId: string): boolean {
  return FREE_MODEL_PATTERN.test(modelId.trim());
}

/**
 * Returns true if the requested model should be routed to the local LM Studio provider.
 */
export function isLocalLlmModel(modelId: string, allowedLocalModels: readonly string[]): boolean {
  const trimmed = modelId.trim();
  return (
    allowedLocalModels.includes(trimmed) ||
    trimmed.startsWith('local/') ||
    trimmed.endsWith(':local')
  );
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
  return provider === LlmProviderType.GEMINI ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENROUTER_MODEL;
}

export const llmEnvSchema = baseEnvSchema
  .extend({
    LLM_SERVICE_HOST: optionalString(),
    LLM_SERVICE_PORT: positiveInt('LLM_SERVICE_PORT').optional(),
    DATABASE_URL: defaultString(''),
    ENCRYPTION_KEY: defaultString(''),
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
    BOOTSTRAP_LLM_API_KEY: defaultString(''),
    BOOTSTRAP_LLM_BASE_URL: defaultString('').transform((val) => val.replace(/\/+$/, '')),
    LLM_TIMEOUT_MS: positiveInt('LLM_TIMEOUT_MS').default(DEFAULT_LLM_TIMEOUT_MS),
    LLM_PROVIDER: z.preprocess(
      emptyToUndefined,
      z.enum(['openrouter', 'lmstudio']).default('openrouter'),
    ),
    LM_STUDIO_BASE_URL: defaultString('').transform((val) => val.replace(/\/+$/, '')),
    LM_STUDIO_API_KEY: defaultString('lm-studio'),
    LM_STUDIO_DEFAULT_MODEL: defaultString(DEFAULT_LM_STUDIO_MODEL),
    LM_STUDIO_ALLOWED_MODELS: defaultString('support-llm,qwen/qwen3-1.7b').transform((val) =>
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    INTERNAL_SERVICE_SECRET: defaultString(''),
  })
  .superRefine(checkInternalSecret)
  .superRefine((data, ctx) => {
    if (data.ENCRYPTION_KEY.length > 0) {
      try {
        parseEncryptionKey(data.ENCRYPTION_KEY);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          path: ['ENCRYPTION_KEY'],
          message:
            error instanceof Error
              ? error.message
              : 'ENCRYPTION_KEY must be a valid 256-bit hex or base64 key',
        });
      }
    } else if (data.NODE_ENV === 'production' && data.LLM_PROVIDER !== 'lmstudio') {
      ctx.addIssue({
        code: 'custom',
        path: ['ENCRYPTION_KEY'],
        message: 'Missing required environment variable: ENCRYPTION_KEY',
      });
    }
  });

export type LlmEnv = z.infer<typeof llmEnvSchema>;
