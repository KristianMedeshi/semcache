import { LlmProviderType } from '@semcache/shared-types';
import {
  ApiKeyCryptoService,
  decryptApiKey,
  parseEncryptionKey,
} from '../crypto/api-key-crypto.service';
import { InMemoryLlmConfigRepository } from '../../test/in-memory-llm-config.repository';
import { buildBootstrapSeedInput, llmSeedEnvSchema, seedInitialLlmProvider } from './seed';

describe('LLM Bootstrap Seed', () => {
  const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  it('validates seed env and defaults model/name for openrouter and gemini', () => {
    const openrouterEnv = llmSeedEnvSchema.parse({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/semcache',
      ENCRYPTION_KEY: hexKey,
      BOOTSTRAP_LLM_PROVIDER: 'OPENROUTER',
      BOOTSTRAP_LLM_API_KEY: 'sk-or-seed-key',
    });
    expect(buildBootstrapSeedInput(openrouterEnv)).toEqual({
      provider: LlmProviderType.OPENROUTER,
      modelId: 'openrouter/free',
      apiKey: 'sk-or-seed-key',
      baseUrl: null,
      providerName: 'OpenRouter',
    });

    const geminiEnv = llmSeedEnvSchema.parse({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/semcache',
      ENCRYPTION_KEY: hexKey,
      BOOTSTRAP_LLM_PROVIDER: 'gemini',
      BOOTSTRAP_LLM_MODEL: 'gemini-2.5-pro',
      BOOTSTRAP_LLM_API_KEY: 'AIzaSySeedGeminiKey',
    });
    expect(buildBootstrapSeedInput(geminiEnv)).toEqual({
      provider: LlmProviderType.GEMINI,
      modelId: 'gemini-2.5-pro',
      apiKey: 'AIzaSySeedGeminiKey',
      baseUrl: null,
      providerName: 'Google Gemini',
    });

    const lmStudioEnv = llmSeedEnvSchema.parse({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/semcache',
      ENCRYPTION_KEY: hexKey,
      BOOTSTRAP_LLM_PROVIDER: 'lmstudio',
      BOOTSTRAP_LLM_BASE_URL: 'http://localhost:1234/v1/',
    });
    expect(buildBootstrapSeedInput(lmStudioEnv)).toEqual({
      provider: LlmProviderType.LM_STUDIO,
      modelId: 'support-llm',
      apiKey: 'lm-studio',
      baseUrl: 'http://localhost:1234/v1',
      providerName: 'LM Studio',
    });
  });

  it('encrypts the initial API key, activates the seeded provider/model, and stays idempotent', async () => {
    const repo = new InMemoryLlmConfigRepository();
    const crypto = new ApiKeyCryptoService({
      get: () => hexKey,
    } as never);

    const first = await seedInitialLlmProvider(repo, crypto, {
      provider: LlmProviderType.GEMINI,
      modelId: 'gemini-2.5-flash',
      apiKey: 'AIzaSyInitialSecret',
      baseUrl: null,
      providerName: 'Google Gemini',
    });

    expect(first.seeded).toBe(true);
    expect(first.provider?.encryptedApiKey).not.toBe('AIzaSyInitialSecret');
    expect(decryptApiKey(first.provider!.encryptedApiKey, parseEncryptionKey(hexKey))).toBe(
      'AIzaSyInitialSecret',
    );
    expect(first.routingConfig?.activeProviderId).toBe(first.provider?.id);
    expect(first.routingConfig?.activeModelId).toBe(first.provider?.models[0]?.id);

    // Simulate administrator updating provider name and adding another provider
    await repo.updateProvider(first.provider!.id, { name: 'Production Gemini' });

    // Subsequent seed run with different env must NOT overwrite admin configuration
    const second = await seedInitialLlmProvider(repo, crypto, {
      provider: LlmProviderType.OPENROUTER,
      modelId: 'openrouter/free',
      apiKey: 'sk-or-should-not-overwrite',
      baseUrl: null,
      providerName: 'OpenRouter',
    });

    expect(second.seeded).toBe(false);
    const providers = await repo.listProviders();
    expect(providers).toHaveLength(1);
    expect(providers[0].name).toBe('Production Gemini');
    expect(providers[0].type).toBe(LlmProviderType.GEMINI);
  });
});
