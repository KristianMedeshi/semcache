import type {
  InvalidateCacheBySourcesRequestDto,
  StartBenchmarkRunRequestDto,
  UpdateSemanticCacheSettingsRequestDto,
} from '@semcache/shared-dtos';
import { BenchmarkRunStatus, type QueryCategory } from '@semcache/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelBenchmarkRun,
  clearAllSemanticCache,
  deleteAllBenchmarkRuns,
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
} from '@/features/admin/api/admin.client';
import { queryKeys, useInvalidatingMutation } from '@/shared/api/query-client';

export function useSemanticCacheSettingsQuery() {
  return useQuery({
    queryKey: queryKeys.semanticCache.settings(),
    queryFn: getSemanticCacheSettings,
  });
}

export function useUpdateSemanticCacheSettingsMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (dto: UpdateSemanticCacheSettingsRequestDto) => updateSemanticCacheSettings(dto),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.semanticCache.settings(), updated);
      void client.invalidateQueries({ queryKey: queryKeys.semanticCache.stats() });
    },
  });
}

export function useSemanticCacheStatsQuery() {
  return useQuery({
    queryKey: queryKeys.semanticCache.stats(),
    queryFn: getSemanticCacheStats,
  });
}

export function useInvalidateCacheBySourcesMutation() {
  return useInvalidatingMutation(
    (dto: InvalidateCacheBySourcesRequestDto) => invalidateSemanticCacheBySources(dto),
    queryKeys.semanticCache.stats(),
  );
}

export function useInvalidateCacheByCategoryMutation() {
  return useInvalidatingMutation(
    (category: QueryCategory) => invalidateSemanticCacheByCategory(category),
    queryKeys.semanticCache.stats(),
  );
}

export function useClearAllSemanticCacheMutation() {
  return useInvalidatingMutation(() => clearAllSemanticCache(), queryKeys.semanticCache.stats());
}

export function useAdminDialogStatsQuery() {
  return useQuery({
    queryKey: queryKeys.dialogs.stats(),
    queryFn: getAdminDialogStats,
  });
}

export function useBenchmarkDatasetInfoQuery() {
  return useQuery({
    queryKey: queryKeys.benchmarks.dataset(),
    queryFn: getBenchmarkDatasetInfo,
  });
}

export function useBenchmarkRunsQuery(pollActive = false) {
  return useQuery({
    queryKey: queryKeys.benchmarks.list(),
    queryFn: listBenchmarkRuns,
    refetchInterval: pollActive ? 2500 : false,
  });
}

export function useBenchmarkRunDetailQuery(runId: string | null) {
  return useQuery({
    queryKey: queryKeys.benchmarks.detail(runId ?? ''),
    queryFn: () => getBenchmarkRun(runId as string),
    enabled: Boolean(runId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === BenchmarkRunStatus.QUEUED || status === BenchmarkRunStatus.RUNNING
        ? 2000
        : false;
    },
  });
}

export function useStartBenchmarkRunMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (dto: StartBenchmarkRunRequestDto) => startBenchmarkRun(dto),
    onSuccess: (created) => {
      client.setQueryData(queryKeys.benchmarks.detail(created.id), created);
      void client.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
    },
  });
}

export function useCancelBenchmarkRunMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (runId: string) => cancelBenchmarkRun(runId),
    onSuccess: (updated) => {
      client.setQueryData(queryKeys.benchmarks.detail(updated.id), updated);
      void client.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
    },
  });
}

export function useDeleteBenchmarkRunMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (runId: string) => deleteBenchmarkRun(runId),
    onSuccess: (_deleted, runId) => {
      client.removeQueries({ queryKey: queryKeys.benchmarks.detail(runId) });
      void client.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
    },
  });
}

export function useDeleteAllBenchmarkRunsMutation() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: () => deleteAllBenchmarkRuns(),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: queryKeys.benchmarks.all });
    },
  });
}
