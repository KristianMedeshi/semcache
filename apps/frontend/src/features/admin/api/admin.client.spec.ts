import { CacheMode, QueryCategory } from '@semcache/shared-types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/shared/api/api-client';
import {
  clearAllSemanticCache,
  deleteBenchmarkRun,
  getAdminDialogStats,
  getBenchmarkDatasetInfo,
  getBenchmarkRun,
  getSemanticCacheSettings,
  getSemanticCacheStats,
  invalidateSemanticCacheByCategory,
  invalidateSemanticCacheBySources,
  listBenchmarkRuns,
  startBenchmarkRun,
  updateSemanticCacheSettings,
} from './admin.client';

vi.mock('@/shared/api/api-client', () => ({
  apiClient: {
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

describe('admin.client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches and updates semantic cache settings', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { mode: CacheMode.ADAPTIVE } });
    const settings = await getSemanticCacheSettings();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/semantic-cache/settings');
    expect(settings.mode).toBe(CacheMode.ADAPTIVE);

    vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: { mode: CacheMode.FIXED } });
    const updated = await updateSemanticCacheSettings({
      mode: CacheMode.FIXED,
      fixedThreshold: 0.9,
    });
    expect(apiClient.patch).toHaveBeenCalledWith('/admin/semantic-cache/settings', {
      mode: CacheMode.FIXED,
      fixedThreshold: 0.9,
    });
    expect(updated.mode).toBe(CacheMode.FIXED);
  });

  it('fetches semantic cache stats and dialog stats', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { totalEntries: 12 } });
    const cacheStats = await getSemanticCacheStats();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/semantic-cache/stats');
    expect(cacheStats.totalEntries).toBe(12);

    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { totalDialogs: 5 } });
    const dialogStats = await getAdminDialogStats();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/dialogs/stats');
    expect(dialogStats.totalDialogs).toBe(5);
  });

  it('invalidates cache by sources, by category, and clears all entries', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { invalidatedCount: 2 } });
    await invalidateSemanticCacheBySources({ documentIds: ['doc-1'] });
    expect(apiClient.post).toHaveBeenCalledWith('/admin/semantic-cache/invalidate/sources', {
      documentIds: ['doc-1'],
    });

    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { invalidatedCount: 1 } });
    await invalidateSemanticCacheByCategory(QueryCategory.BILLING);
    expect(apiClient.delete).toHaveBeenCalledWith(
      `/admin/semantic-cache/entries/category/${QueryCategory.BILLING}`,
    );

    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { invalidatedCount: 10 } });
    await clearAllSemanticCache();
    expect(apiClient.delete).toHaveBeenCalledWith('/admin/semantic-cache/entries');
  });

  it('calls benchmark dataset, start, list, get, and delete endpoints', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { totalQueries: 2000 } });
    const dataset = await getBenchmarkDatasetInfo();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/benchmarks/dataset');
    expect(dataset.totalQueries).toBe(2000);

    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { id: 'run-1', status: 'queued' } });
    const started = await startBenchmarkRun({ totalRequests: 50, modes: [CacheMode.ADAPTIVE] });
    expect(apiClient.post).toHaveBeenCalledWith('/admin/benchmarks', {
      totalRequests: 50,
      modes: [CacheMode.ADAPTIVE],
    });
    expect(started.id).toBe('run-1');

    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: [{ id: 'run-1' }] });
    const list = await listBenchmarkRuns();
    expect(apiClient.get).toHaveBeenCalledWith('/admin/benchmarks');
    expect(list).toHaveLength(1);

    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { id: 'run-1', status: 'completed' } });
    const detail = await getBenchmarkRun('run-1');
    expect(apiClient.get).toHaveBeenCalledWith('/admin/benchmarks/run-1');
    expect(detail.status).toBe('completed');

    vi.mocked(apiClient.delete).mockResolvedValueOnce({ data: { id: 'run-1', deleted: true } });
    const deleted = await deleteBenchmarkRun('run-1');
    expect(apiClient.delete).toHaveBeenCalledWith('/admin/benchmarks/run-1');
    expect(deleted.deleted).toBe(true);
  });
});
