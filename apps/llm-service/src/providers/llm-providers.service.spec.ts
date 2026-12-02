import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AiService } from '@nestjs/ai';
import { createValidatedConfigService } from '@semcache/shared-config';
import { LlmProviderType } from '@semcache/shared-types';
import { InMemoryLlmConfigRepository } from '../../test/in-memory-llm-config.repository';
import { llmEnvSchema } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import type { LlmProviderClientFactory } from '../llm/provider-client.factory';
import { LlmProvidersService } from './llm-providers.service';

describe('LlmProvidersService', () => {
  const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const originalEnv = { ...process.env };
  let repo: InMemoryLlmConfigRepository;
  let crypto: ApiKeyCryptoService;
  let clientFactory: { createLanguageModel: jest.Mock };
  let aiService: { generateText: jest.Mock };
  let service: LlmProvidersService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.FALLBACK_LLM_PROVIDER = 'openrouter';
    process.env.FALLBACK_LLM_MODEL = 'openrouter/free';
    process.env.FALLBACK_LLM_API_KEY = 'sk-or-test-key';
    delete process.env.FALLBACK_LLM_BASE_URL;

    repo = new InMemoryLlmConfigRepository();
    crypto = new ApiKeyCryptoService({ get: () => hexKey } as never);
    clientFactory = {
      createLanguageModel: jest.fn().mockReturnValue({ modelId: 'mocked-model' }),
    };
    aiService = {
      generateText: jest.fn().mockResolvedValue({ text: 'OK' }),
    };
    service = new LlmProvidersService(
      repo as never,
      crypto,
      clientFactory as unknown as LlmProviderClientFactory,
      aiService as unknown as AiService,
      createValidatedConfigService(llmEnvSchema, { loadEnvFiles: false }),
    );
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('creates providers with encrypted API keys and never returns plaintext or ciphertext in DTOs', async () => {
    const created = await service.createProvider({
      name: 'Primary OpenRouter',
      type: LlmProviderType.OPENROUTER,
      apiKey: 'sk-or-secret-value',
      models: [{ modelId: 'openrouter/free', displayName: 'OpenRouter Free' }],
    });

    expect(created.hasApiKey).toBe(true);
    expect('apiKey' in created).toBe(false);
    expect('encryptedApiKey' in created).toBe(false);
    expect(JSON.stringify(created)).not.toContain('sk-or-secret-value');

    const stored = await repo.findProviderById(created.id);
    expect(stored?.encryptedApiKey).not.toBe('sk-or-secret-value');
    expect(crypto.decrypt(stored!.encryptedApiKey)).toBe('sk-or-secret-value');
  });

  it('replaces API keys without retrieving or exposing the previous key', async () => {
    const created = await service.createProvider({
      name: 'Gemini Prod',
      type: LlmProviderType.GEMINI,
      apiKey: 'AIzaSyOldKey',
    });

    const updated = await service.replaceProviderApiKey(created.id, {
      apiKey: 'AIzaSyNewKey',
    });

    expect(updated.hasApiKey).toBe(true);
    expect(JSON.stringify(updated)).not.toContain('AIzaSyNewKey');
    expect(JSON.stringify(updated)).not.toContain('AIzaSyOldKey');

    const stored = await repo.findProviderById(created.id);
    expect(crypto.decrypt(stored!.encryptedApiKey)).toBe('AIzaSyNewKey');
  });

  it('manages active and fallback routing and protects active providers/models from disable or delete', async () => {
    const openrouter = await service.createProvider({
      name: 'OpenRouter',
      type: LlmProviderType.OPENROUTER,
      apiKey: 'sk-or-1',
      models: [{ modelId: 'openrouter/free' }],
    });
    const gemini = await service.createProvider({
      name: 'Gemini',
      type: LlmProviderType.GEMINI,
      apiKey: 'AIzaSy-1',
      models: [{ modelId: 'gemini-2.5-flash' }],
    });

    const routing = await service.updateRoutingConfig(
      {
        activeProviderId: openrouter.id,
        activeModelId: openrouter.models[0].id,
        fallbackProviderId: gemini.id,
        fallbackModelId: gemini.models[0].id,
      },
      'admin-user-1',
    );
    expect(routing.activeProviderId).toBe(openrouter.id);
    expect(routing.fallbackProviderId).toBe(gemini.id);

    await expect(service.updateProvider(openrouter.id, { enabled: false })).rejects.toThrow(
      ConflictException,
    );
    await expect(service.deleteProvider(openrouter.id)).rejects.toThrow(ConflictException);
    await expect(
      service.updateModel(openrouter.id, openrouter.models[0].id, { enabled: false }),
    ).rejects.toThrow(ConflictException);
    await expect(service.deleteModel(openrouter.id, openrouter.models[0].id)).rejects.toThrow(
      ConflictException,
    );

    // Disabling fallback provider clears fallback automatically
    await service.updateProvider(gemini.id, { enabled: false });
    const afterFallbackDisabled = await service.getRoutingConfig();
    expect(afterFallbackDisabled.fallbackProviderId).toBeNull();
    expect(afterFallbackDisabled.fallbackModelId).toBeNull();

    // Rejects setting fallback equal to active
    await service.updateProvider(gemini.id, { enabled: true });
    await expect(
      service.updateRoutingConfig(
        {
          activeProviderId: openrouter.id,
          activeModelId: openrouter.models[0].id,
          fallbackProviderId: openrouter.id,
          fallbackModelId: openrouter.models[0].id,
        },
        'admin-user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('tests provider connectivity and sanitizes any API key from failure messages', async () => {
    const gemini = await service.createProvider({
      name: 'Gemini',
      type: LlmProviderType.GEMINI,
      apiKey: 'AIzaSySuperSecret999',
      models: [{ modelId: 'gemini-2.5-flash' }],
    });

    const successResult = await service.testProviderConnectivity(gemini.id);
    expect(successResult).toEqual({
      ok: true,
      providerId: gemini.id,
      providerType: LlmProviderType.GEMINI,
      modelId: 'gemini-2.5-flash',
      latencyMs: expect.any(Number),
      message: 'Connection succeeded',
    });

    aiService.generateText.mockRejectedValueOnce(
      new Error('Request failed for https://example.test?key=AIzaSySuperSecret999: Unauthorized'),
    );
    const failureResult = await service.testProviderConnectivity(gemini.id);
    expect(failureResult.ok).toBe(false);
    expect(failureResult.message).not.toContain('AIzaSySuperSecret999');
    expect(failureResult.message).toContain('[REDACTED]');
  });

  it('creates LM Studio provider without explicit API key using default local credential', async () => {
    const created = await service.createProvider({
      name: 'Local LM Studio',
      type: LlmProviderType.LM_STUDIO,
      baseUrl: 'http://localhost:1234/v1',
      models: [{ modelId: 'support-llm' }],
    });

    expect(created.type).toBe(LlmProviderType.LM_STUDIO);
    expect(created.hasApiKey).toBe(true);
    const stored = await repo.findProviderById(created.id);
    expect(crypto.decrypt(stored!.encryptedApiKey)).toBe('lm-studio');
  });

  it('throws NotFoundException for unknown provider or model IDs', async () => {
    await expect(service.getProvider('00000000-0000-4000-8000-000000000000')).rejects.toThrow(
      NotFoundException,
    );
  });
});
