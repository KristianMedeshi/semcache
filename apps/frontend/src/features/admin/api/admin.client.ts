import type {
  BenchmarkDatasetInfoDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
  BenchmarkStreamEventDto,
  CacheInvalidationResponseDto,
  DeleteAllBenchmarkRunsResponseDto,
  DeleteBenchmarkRunResponseDto,
  DialogStatsResponseDto,
  InvalidateCacheBySourcesRequestDto,
  SemanticCacheSettingsResponseDto,
  SemanticCacheStatsResponseDto,
  StartBenchmarkRunRequestDto,
  UpdateSemanticCacheSettingsRequestDto,
} from '@semcache/shared-dtos';
import type { QueryCategory } from '@semcache/shared-types';
import { apiClient, getApiBaseUrl } from '@/shared/api/api-client';

export async function getSemanticCacheSettings(): Promise<SemanticCacheSettingsResponseDto> {
  const { data } = await apiClient.get<SemanticCacheSettingsResponseDto>(
    '/semantic-cache/settings',
  );
  return data;
}

export async function updateSemanticCacheSettings(
  dto: UpdateSemanticCacheSettingsRequestDto,
): Promise<SemanticCacheSettingsResponseDto> {
  const { data } = await apiClient.patch<SemanticCacheSettingsResponseDto>(
    '/semantic-cache/settings',
    dto,
  );
  return data;
}

export async function getSemanticCacheStats(): Promise<SemanticCacheStatsResponseDto> {
  const { data } = await apiClient.get<SemanticCacheStatsResponseDto>('/semantic-cache/stats');
  return data;
}

export async function invalidateSemanticCacheBySources(
  dto: InvalidateCacheBySourcesRequestDto,
): Promise<CacheInvalidationResponseDto> {
  const { data } = await apiClient.post<CacheInvalidationResponseDto>(
    '/semantic-cache/invalidate/sources',
    dto,
  );
  return data;
}

export async function invalidateSemanticCacheByCategory(
  category: QueryCategory,
): Promise<CacheInvalidationResponseDto> {
  const { data } = await apiClient.delete<CacheInvalidationResponseDto>(
    `/semantic-cache/entries/category/${encodeURIComponent(category)}`,
  );
  return data;
}

export async function clearAllSemanticCache(): Promise<CacheInvalidationResponseDto> {
  const { data } = await apiClient.delete<CacheInvalidationResponseDto>('/semantic-cache/entries');
  return data;
}

export async function getAdminDialogStats(): Promise<DialogStatsResponseDto> {
  const { data } = await apiClient.get<DialogStatsResponseDto>('/dialogs/stats');
  return data;
}

export async function getBenchmarkDatasetInfo(): Promise<BenchmarkDatasetInfoDto> {
  const { data } = await apiClient.get<BenchmarkDatasetInfoDto>('/benchmarks/dataset');
  return data;
}

export async function startBenchmarkRun(
  dto: StartBenchmarkRunRequestDto,
): Promise<BenchmarkRunDetailDto> {
  const { data } = await apiClient.post<BenchmarkRunDetailDto>('/benchmarks', dto);
  return data;
}

export async function listBenchmarkRuns(): Promise<BenchmarkRunSummaryDto[]> {
  const { data } = await apiClient.get<BenchmarkRunSummaryDto[]>('/benchmarks');
  return data;
}

export async function getBenchmarkRun(runId: string): Promise<BenchmarkRunDetailDto> {
  const { data } = await apiClient.get<BenchmarkRunDetailDto>(
    `/benchmarks/${encodeURIComponent(runId)}`,
  );
  return data;
}

export function subscribeBenchmarkRunStream(
  runId: string,
  handlers: {
    onEvent: (event: BenchmarkStreamEventDto) => void;
    onError?: () => void;
  },
): () => void {
  const url = `${getApiBaseUrl()}/benchmarks/${encodeURIComponent(runId)}/stream`;
  const source = new EventSource(url, { withCredentials: true });

  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as BenchmarkStreamEventDto;
      handlers.onEvent(event);
      if (event.type === 'done' || event.type === 'error') {
        source.close();
      }
    } catch {
      // Ignore malformed SSE chunks
    }
  };

  source.onerror = () => {
    source.close();
    handlers.onError?.();
  };

  return () => {
    source.close();
  };
}

export async function cancelBenchmarkRun(runId: string): Promise<BenchmarkRunDetailDto> {
  const { data } = await apiClient.post<BenchmarkRunDetailDto>(
    `/benchmarks/${encodeURIComponent(runId)}/cancel`,
  );
  return data;
}

export async function deleteBenchmarkRun(runId: string): Promise<DeleteBenchmarkRunResponseDto> {
  const { data } = await apiClient.delete<DeleteBenchmarkRunResponseDto>(
    `/benchmarks/${encodeURIComponent(runId)}`,
  );
  return data;
}

export async function deleteAllBenchmarkRuns(): Promise<DeleteAllBenchmarkRunsResponseDto> {
  const { data } = await apiClient.delete<DeleteAllBenchmarkRunsResponseDto>('/benchmarks');
  return data;
}
