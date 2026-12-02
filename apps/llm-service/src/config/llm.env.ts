import {
  baseEnvSchema,
  checkInternalSecret,
  defaultString,
  emptyToUndefined,
  optionalString,
  positiveInt,
  z,
} from '@semcache/shared-config';
import { FREE_OPENROUTER_MODEL_MESSAGE } from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { parseEncryptionKey } from '../crypto/api-key-crypto.service';

const DEFAULT_LLM_TIMEOUT_MS = 180_000;
const DEFAULT_LLM_MAX_RPM = 900;

export interface LlmProviderDefaults {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

const DEFAULT_PROVIDER_CONFIG: Record<LlmProviderType, LlmProviderDefaults> = {
  [LlmProviderType.OPENROUTER]: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openrouter/free',
  },
  [LlmProviderType.GEMINI]: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
  },
  [LlmProviderType.LM_STUDIO]: {
    baseUrl: 'http://localhost:1234/v1',
    model: 'support-llm',
    apiKey: 'lm-studio',
  },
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
 * Shared Zod field for `FALLBACK_LLM_PROVIDER` (required, case-insensitive enum).
 */
const fallbackLlmProviderSchema = z.preprocess(
  (val) => {
    const normalized = emptyToUndefined(val);
    return typeof normalized === 'string' ? normalized.toLowerCase() : normalized;
  },
  z.enum([LlmProviderType.OPENROUTER, LlmProviderType.GEMINI, LlmProviderType.LM_STUDIO], {
    message: `FALLBACK_LLM_PROVIDER must be one of: ${LlmProviderType.OPENROUTER}, ${LlmProviderType.GEMINI}, ${LlmProviderType.LM_STUDIO}`,
  }),
);

const requiredNonEmptyString = (fieldName: string) =>
  z.preprocess(
    (val) => (val === undefined ? '' : val),
    z.string().trim().min(1, `Missing required environment variable: ${fieldName}`),
  );

/**
 * Validates `ENCRYPTION_KEY` format and records a Zod custom issue on failure.
 */
function validateEncryptionKeyIssue(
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
    FALLBACK_LLM_PROVIDER: fallbackLlmProviderSchema,
    FALLBACK_LLM_MODEL: requiredNonEmptyString('FALLBACK_LLM_MODEL'),
    FALLBACK_LLM_API_KEY: defaultString(''),
    FALLBACK_LLM_BASE_URL: defaultString('').transform((val) => val.replace(/\/+$/, '')),
    LLM_TIMEOUT_MS: positiveInt('LLM_TIMEOUT_MS').default(DEFAULT_LLM_TIMEOUT_MS),
    LLM_MAX_RPM: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number({ message: 'LLM_MAX_RPM must be a non-negative integer' })
        .int('LLM_MAX_RPM must be a non-negative integer')
        .min(0, 'LLM_MAX_RPM must be a non-negative integer')
        .default(DEFAULT_LLM_MAX_RPM),
    ),
    INTERNAL_SERVICE_SECRET: defaultString(''),
  })
  .superRefine(checkInternalSecret)
  .superRefine((data, ctx) => {
    if (data.ENCRYPTION_KEY.length > 0) {
      validateEncryptionKeyIssue(data.ENCRYPTION_KEY, ctx, ['ENCRYPTION_KEY']);
    } else if (
      data.NODE_ENV === 'production' &&
      data.FALLBACK_LLM_PROVIDER !== LlmProviderType.LM_STUDIO
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['ENCRYPTION_KEY'],
        message: 'Missing required environment variable: ENCRYPTION_KEY',
      });
    }

    if (
      data.FALLBACK_LLM_PROVIDER === LlmProviderType.OPENROUTER &&
      !isFreeOpenRouterModel(data.FALLBACK_LLM_MODEL)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['FALLBACK_LLM_MODEL'],
        message: FREE_OPENROUTER_MODEL_MESSAGE,
      });
    }

    if (
      data.FALLBACK_LLM_PROVIDER !== LlmProviderType.LM_STUDIO &&
      data.FALLBACK_LLM_API_KEY.length === 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['FALLBACK_LLM_API_KEY'],
        message: 'Missing required environment variable: FALLBACK_LLM_API_KEY',
      });
    }

    if (data.FALLBACK_LLM_BASE_URL.length > 0) {
      try {
        new URL(data.FALLBACK_LLM_BASE_URL);
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['FALLBACK_LLM_BASE_URL'],
          message: 'FALLBACK_LLM_BASE_URL must be a valid URL',
        });
      }
    }
  })
  .transform((data) => {
    const fallbackDefaults = DEFAULT_PROVIDER_CONFIG[data.FALLBACK_LLM_PROVIDER];
    return {
      ...data,
      FALLBACK_LLM_MODEL:
        data.FALLBACK_LLM_PROVIDER === LlmProviderType.LM_STUDIO
          ? normalizeLocalModelId(data.FALLBACK_LLM_MODEL)
          : data.FALLBACK_LLM_MODEL,
      FALLBACK_LLM_API_KEY: data.FALLBACK_LLM_API_KEY || fallbackDefaults.apiKey || '',
      FALLBACK_LLM_BASE_URL: data.FALLBACK_LLM_BASE_URL || fallbackDefaults.baseUrl,
      LLM_PROVIDER_DEFAULTS: DEFAULT_PROVIDER_CONFIG,
    };
  });

export type LlmEnv = z.infer<typeof llmEnvSchema>;
