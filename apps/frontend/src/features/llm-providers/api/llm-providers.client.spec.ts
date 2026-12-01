import { LlmProviderType } from '@semcache/shared-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/shared/api/api-client';
import {
  createLlmModel,
  createLlmProvider,
  deleteLlmModel,
  deleteLlmProvider,
  getLlmRoutingConfig,
  listLlmProviders,
  replaceLlmProviderApiKey,
  testLlmProviderConnectivity,
  updateLlmModel,
  updateLlmProvider,
  updateLlmRoutingConfig,
} from './llm-providers.client';

vi.mock('@/shared/api/api-client', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('llm-providers.client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists, creates, updates, deletes providers and replaces API keys', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: [] });
    await listLlmProviders();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/llm/providers');

    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'p-1' } });
    await createLlmProvider({
      name: 'Gemini',
      type: LlmProviderType.GEMINI,
      apiKey: 'secret',
    });
    expect(apiClient.post).toHaveBeenCalledWith('/admin/llm/providers', {
      name: 'Gemini',
      type: LlmProviderType.GEMINI,
      apiKey: 'secret',
    });

    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { id: 'p-1' } });
    await updateLlmProvider('p-1', { enabled: false });
    expect(apiClient.patch).toHaveBeenCalledWith('/admin/llm/providers/p-1', { enabled: false });

    vi.mocked(apiClient.put).mockResolvedValueOnce({ data: { id: 'p-1', hasApiKey: true } });
    await replaceLlmProviderApiKey('p-1', { apiKey: 'new-secret' });
    expect(apiClient.put).toHaveBeenCalledWith('/admin/llm/providers/p-1/api-key', {
      apiKey: 'new-secret',
    });

    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { ok: true } });
    await testLlmProviderConnectivity('p-1', { modelId: 'gemini-2.5-flash' });
    expect(apiClient.post).toHaveBeenCalledWith('/admin/llm/providers/p-1/test', {
      modelId: 'gemini-2.5-flash',
    });

    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { id: 'p-1', deleted: true } });
    await deleteLlmProvider('p-1');
    expect(apiClient.delete).toHaveBeenCalledWith('/admin/llm/providers/p-1');
  });

  it('manages models and routing settings', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'm-1' } });
    await createLlmModel('p-1', { modelId: 'gemini-2.5-flash' });
    expect(apiClient.post).toHaveBeenCalledWith('/admin/llm/providers/p-1/models', {
      modelId: 'gemini-2.5-flash',
    });

    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { id: 'm-1' } });
    await updateLlmModel('p-1', 'm-1', { enabled: true });
    expect(apiClient.patch).toHaveBeenCalledWith('/admin/llm/providers/p-1/models/m-1', {
      enabled: true,
    });

    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { id: 'm-1', deleted: true } });
    await deleteLlmModel('p-1', 'm-1');
    expect(apiClient.delete).toHaveBeenCalledWith('/admin/llm/providers/p-1/models/m-1');

    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { id: 'default' } });
    await getLlmRoutingConfig();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/llm/settings');

    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { id: 'default' } });
    await updateLlmRoutingConfig({ activeProviderId: 'p-1', activeModelId: 'm-1' });
    expect(apiClient.patch).toHaveBeenCalledWith('/admin/llm/settings', {
      activeProviderId: 'p-1',
      activeModelId: 'm-1',
    });
  });
});
