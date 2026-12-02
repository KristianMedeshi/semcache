import { BENCHMARK_VALIDATION_LIMITS } from '@semcache/shared-dtos';
import { BenchmarkRunStatus, CacheMode } from '@semcache/shared-types';
import { useQueryClient } from '@tanstack/react-query';
import { Database, Loader2, Play, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getCacheModeShortLabels } from '@/features/admin/model/admin-helpers';
import {
  useBenchmarkDatasetInfoQuery,
  useBenchmarkRunDetailQuery,
  useBenchmarkRunStream,
  useBenchmarkRunsQuery,
  useCancelBenchmarkRunMutation,
  useDeleteAllBenchmarkRunsMutation,
  useDeleteBenchmarkRunMutation,
  useStartBenchmarkRunMutation,
} from '@/features/admin/model/use-admin';
import { BenchmarkResultsView } from '@/features/admin/ui/benchmark-results-view';
import { getBcp47Locale } from '@/i18n';
import { queryKeys } from '@/shared/api/query-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

const ALL_MODES: readonly CacheMode[] = [CacheMode.DISABLED, CacheMode.FIXED, CacheMode.ADAPTIVE];
const REQUEST_PRESETS = [25, 100, 500, 2000] as const;

export function AdminBenchmarksPanel() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const modeLabels = getCacheModeShortLabels(t);

  const [totalRequests, setTotalRequests] = useState<number>(
    BENCHMARK_VALIDATION_LIMITS.DEFAULT_REQUESTS,
  );
  const [concurrency, setConcurrency] = useState<number>(
    BENCHMARK_VALIDATION_LIMITS.DEFAULT_CONCURRENCY,
  );
  const [fixedThreshold, setFixedThreshold] = useState<number>(
    BENCHMARK_VALIDATION_LIMITS.DEFAULT_FIXED_THRESHOLD,
  );
  const [maxLlmRpm, setMaxLlmRpm] = useState<number>(
    BENCHMARK_VALIDATION_LIMITS.DEFAULT_MAX_LLM_RPM,
  );
  const [selectedModes, setSelectedModes] = useState<CacheMode[]>([
    CacheMode.DISABLED,
    CacheMode.FIXED,
    CacheMode.ADAPTIVE,
  ]);
  const [clearCacheBeforeEachMode, setClearCacheBeforeEachMode] = useState(true);
  const [ensureKbIngested, setEnsureKbIngested] = useState(true);
  const [runInvalidationTest, setRunInvalidationTest] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const datasetQuery = useBenchmarkDatasetInfoQuery();
  const runsListQuery = useBenchmarkRunsQuery(false);
  const activeInList = (runsListQuery.data ?? []).find(
    (r) => r.status === BenchmarkRunStatus.QUEUED || r.status === BenchmarkRunStatus.RUNNING,
  );
  const effectiveRunId = selectedRunId ?? activeInList?.id ?? runsListQuery.data?.[0]?.id ?? null;

  const detailQuery = useBenchmarkRunDetailQuery(effectiveRunId);
  useBenchmarkRunStream(effectiveRunId, detailQuery.data?.status);
  const startMutation = useStartBenchmarkRunMutation();
  const cancelMutation = useCancelBenchmarkRunMutation();
  const deleteMutation = useDeleteBenchmarkRunMutation();
  const deleteAllMutation = useDeleteAllBenchmarkRunsMutation();

  const currentDetail = detailQuery.data;
  const isRunActive =
    currentDetail?.status === BenchmarkRunStatus.QUEUED ||
    currentDetail?.status === BenchmarkRunStatus.RUNNING ||
    Boolean(activeInList);

  const previousStatusRef = useRef<{ id: string; status: BenchmarkRunStatus } | null>(null);
  useEffect(() => {
    if (!currentDetail) {
      return;
    }
    const prev = previousStatusRef.current;
    if (
      prev &&
      prev.id === currentDetail.id &&
      (prev.status === BenchmarkRunStatus.QUEUED || prev.status === BenchmarkRunStatus.RUNNING)
    ) {
      if (currentDetail.status === BenchmarkRunStatus.COMPLETED) {
        toast.success(t('admin.benchmarks.completedToast'));
        void queryClient.invalidateQueries({ queryKey: queryKeys.dialogs.stats() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.semanticCache.stats() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
      } else if (currentDetail.status === BenchmarkRunStatus.FAILED) {
        toast.error(
          t('admin.benchmarks.failedToast', {
            message: currentDetail.errorMessage ?? 'Unknown error',
          }),
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
      } else if (currentDetail.status === BenchmarkRunStatus.CANCELLED) {
        toast.info(t('admin.benchmarks.cancelledToast'));
        void queryClient.invalidateQueries({ queryKey: queryKeys.benchmarks.list() });
      }
    }
    previousStatusRef.current = { id: currentDetail.id, status: currentDetail.status };
  }, [currentDetail, queryClient, t]);

  const toggleMode = (mode: CacheMode) => {
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode],
    );
  };

  const handleStart = async () => {
    if (selectedModes.length === 0) {
      toast.error(t('admin.benchmarks.selectOneModeToast'));
      return;
    }
    try {
      const created = await startMutation.mutateAsync({
        totalRequests,
        modes: selectedModes,
        concurrency,
        fixedThreshold,
        clearCacheBeforeEachMode,
        ensureKbIngested,
        maxLlmRpm,
        runInvalidationTest,
      });
      setSelectedRunId(created.id);
      previousStatusRef.current = { id: created.id, status: created.status };
      toast.success(t('admin.benchmarks.startedToast'));
    } catch {
      toast.error(t('admin.benchmarks.startErrorToast'));
    }
  };

  const handleCancel = async (runId: string) => {
    try {
      await cancelMutation.mutateAsync(runId);
    } catch {
      toast.error(t('admin.benchmarks.cancelErrorToast'));
    }
  };

  const handleDelete = async (runId: string) => {
    try {
      await deleteMutation.mutateAsync(runId);
      if (selectedRunId === runId) {
        setSelectedRunId(null);
      }
      toast.success(t('admin.benchmarks.deletedToast'));
    } catch {
      toast.error(t('admin.benchmarks.deleteErrorToast'));
    }
  };

  const handleConfirmReset = async () => {
    try {
      const result = await deleteAllMutation.mutateAsync();
      setSelectedRunId(null);
      setResetDialogOpen(false);
      toast.success(
        t('admin.benchmarks.resetSuccessToast', { count: result.deletedCount }),
      );
    } catch {
      toast.error(t('admin.benchmarks.resetErrorToast'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          {t('admin.sections.benchmarks.title')}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t('admin.sections.benchmarks.description')}
        </p>
      </div>

      {datasetQuery.data ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <Database className="size-4 text-primary" />
            <span>
              {t('admin.benchmarks.datasetBanner', {
                name: datasetQuery.data.datasetName,
                total: datasetQuery.data.totalQueries.toLocaleString(locale),
                base: datasetQuery.data.countsByType.base.toLocaleString(locale),
                paraphrase: datasetQuery.data.countsByType.paraphrase.toLocaleString(locale),
                hardNegative: datasetQuery.data.countsByType.hard_negative.toLocaleString(locale),
              })}
            </span>
          </div>
          <Badge variant={datasetQuery.data.kbAvailable ? 'success' : 'outline'}>
            {datasetQuery.data.kbAvailable
              ? t('admin.benchmarks.kbStatusReady', { count: datasetQuery.data.kbDocumentCount })
              : t('admin.benchmarks.kbStatusMissing')}
          </Badge>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('admin.benchmarks.configTitle')}</CardTitle>
          <CardDescription>{t('admin.benchmarks.configDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="benchmark-total-requests">
                {t('admin.benchmarks.totalRequestsLabel')}
              </Label>
              <Input
                id="benchmark-total-requests"
                type="number"
                min={BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS}
                max={BENCHMARK_VALIDATION_LIMITS.MAX_REQUESTS}
                value={totalRequests}
                onChange={(e) =>
                  setTotalRequests(
                    Math.max(
                      BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS,
                      Math.min(
                        BENCHMARK_VALIDATION_LIMITS.MAX_REQUESTS,
                        Number(e.target.value) || BENCHMARK_VALIDATION_LIMITS.MIN_REQUESTS,
                      ),
                    ),
                  )
                }
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {REQUEST_PRESETS.map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={totalRequests === preset ? 'default' : 'outline'}
                    className="h-6 px-2 text-xs"
                    onClick={() => setTotalRequests(preset)}
                  >
                    {preset}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="benchmark-concurrency">
                {t('admin.benchmarks.concurrencyLabel')}
              </Label>
              <Input
                id="benchmark-concurrency"
                type="number"
                min={BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY}
                max={BENCHMARK_VALIDATION_LIMITS.MAX_CONCURRENCY}
                value={concurrency}
                onChange={(e) =>
                  setConcurrency(
                    Math.max(
                      BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY,
                      Math.min(
                        BENCHMARK_VALIDATION_LIMITS.MAX_CONCURRENCY,
                        Number(e.target.value) || BENCHMARK_VALIDATION_LIMITS.MIN_CONCURRENCY,
                      ),
                    ),
                  )
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="benchmark-fixed-threshold">
                {t('admin.benchmarks.fixedThresholdLabel')}
              </Label>
              <Input
                id="benchmark-fixed-threshold"
                type="number"
                step="0.01"
                min={BENCHMARK_VALIDATION_LIMITS.MIN_THRESHOLD}
                max={BENCHMARK_VALIDATION_LIMITS.MAX_THRESHOLD}
                value={fixedThreshold}
                onChange={(e) =>
                  setFixedThreshold(
                    Math.max(
                      BENCHMARK_VALIDATION_LIMITS.MIN_THRESHOLD,
                      Math.min(
                        BENCHMARK_VALIDATION_LIMITS.MAX_THRESHOLD,
                        Number(e.target.value) || 0,
                      ),
                    ),
                  )
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="benchmark-max-llm-rpm">
                {t('admin.benchmarks.maxLlmRpmLabel')}
              </Label>
              <Input
                id="benchmark-max-llm-rpm"
                type="number"
                min={BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM}
                max={BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM}
                value={maxLlmRpm}
                onChange={(e) =>
                  setMaxLlmRpm(
                    Math.max(
                      BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM,
                      Math.min(
                        BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM,
                        Number(e.target.value) || BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM,
                      ),
                    ),
                  )
                }
              />
              <p className="text-[11px] text-muted-foreground">
                {t('admin.benchmarks.maxLlmRpmHint')}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t('admin.benchmarks.modesLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              {ALL_MODES.map((mode) => {
                const active = selectedModes.includes(mode);
                return (
                  <Button
                    key={mode}
                    type="button"
                    variant={active ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={active}
                    onClick={() => toggleMode(mode)}
                  >
                    {modeLabels[mode]}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-xs">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={clearCacheBeforeEachMode}
                onChange={(e) => setClearCacheBeforeEachMode(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>{t('admin.benchmarks.clearCacheLabel')}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={ensureKbIngested}
                onChange={(e) => setEnsureKbIngested(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>{t('admin.benchmarks.ensureKbLabel')}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={runInvalidationTest}
                onChange={(e) => setRunInvalidationTest(e.target.checked)}
                className="size-4 accent-primary"
              />
              <span>{t('admin.benchmarks.runInvalidationTestLabel')}</span>
            </label>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              onClick={() => void handleStart()}
              disabled={startMutation.isPending || isRunActive}
            >
              {startMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Play className="size-4" />
              )}
              <span>
                {startMutation.isPending
                  ? t('admin.benchmarks.startingButton')
                  : t('admin.benchmarks.startButton')}
              </span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {currentDetail &&
      (currentDetail.status === BenchmarkRunStatus.QUEUED ||
        currentDetail.status === BenchmarkRunStatus.RUNNING) ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="space-y-3 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span className="text-sm font-semibold">{t('admin.benchmarks.progressTitle')}</span>
                {currentDetail.currentMode ? (
                  <Badge variant="teal">
                    {t('admin.benchmarks.currentModeLabel', {
                      mode: modeLabels[currentDetail.currentMode],
                    })}
                  </Badge>
                ) : null}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleCancel(currentDetail.id)}
                disabled={cancelMutation.isPending}
              >
                <Square className="size-3.5" />
                <span>
                  {cancelMutation.isPending
                    ? t('admin.benchmarks.cancellingButton')
                    : t('admin.benchmarks.cancelButton')}
                </span>
              </Button>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${currentDetail.progressPercent}%` }}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              {t('admin.benchmarks.progressMeta', {
                completed: currentDetail.completedRequests.toLocaleString(locale),
                total: currentDetail.totalPlannedRequests.toLocaleString(locale),
                percent: currentDetail.progressPercent,
              })}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {currentDetail ? <BenchmarkResultsView run={currentDetail} /> : null}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="text-base">{t('admin.benchmarks.historyTitle')}</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={(runsListQuery.data ?? []).length === 0 || isRunActive || deleteAllMutation.isPending}
            onClick={() => setResetDialogOpen(true)}
          >
            <Trash2 className="size-4" />
            <span>{t('admin.benchmarks.resetButton')}</span>
          </Button>
        </CardHeader>
        <CardContent>
          {(runsListQuery.data ?? []).length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {t('admin.benchmarks.historyEmpty')}
            </p>
          ) : (
            <div className="space-y-2">
              {(runsListQuery.data ?? []).map((run) => {
                const isSelected = currentDetail?.id === run.id;
                const active =
                  run.status === BenchmarkRunStatus.QUEUED ||
                  run.status === BenchmarkRunStatus.RUNNING;
                return (
                  <div
                    key={run.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                      isSelected ? 'border-primary bg-primary/5' : 'bg-background'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRunId(run.id)}
                      className="flex min-w-0 flex-1 flex-col text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={run.status === BenchmarkRunStatus.COMPLETED ? 'success' : 'secondary'}>
                          {t(`admin.benchmarks.statuses.${run.status}`)}
                        </Badge>
                        <span className="text-xs font-medium">
                          {run.modes.map((m) => modeLabels[m]).join(' • ')}
                        </span>
                      </div>
                      <span className="mt-0.5 text-xs text-muted-foreground">
                        {t('admin.benchmarks.historyItemMeta', {
                          requests: run.totalRequestsPerMode,
                          concurrency: run.concurrency,
                          date: new Date(run.createdAt).toLocaleString(locale),
                        })}
                      </span>
                    </button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={active || deleteMutation.isPending}
                      onClick={() => void handleDelete(run.id)}
                      aria-label={t('admin.benchmarks.deleteButton')}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={resetDialogOpen}
        onOpenChange={setResetDialogOpen}
        title={t('admin.benchmarks.resetDialogTitle')}
        description={t('admin.benchmarks.resetDialogDescription', {
          count: (runsListQuery.data ?? []).length,
        })}
        confirmLabel={t('admin.benchmarks.resetConfirmButton')}
        pendingLabel={t('common.deleting')}
        isPending={deleteAllMutation.isPending}
        onConfirm={() => void handleConfirmReset()}
        contentClassName="max-w-md"
      />
    </div>
  );
}
