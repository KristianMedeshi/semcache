import type {
  BenchmarkHypothesisCheckDto,
  BenchmarkModeResultDto,
  BenchmarkRunDetailDto,
} from '@semcache/shared-dtos';
import { BenchmarkModeStatus, QueryCategory } from '@semcache/shared-types';
import {
  CheckCircle2,
  ExternalLink,
  Gauge,
  ShieldCheck,
  Sparkles,
  Timer,
  XCircle,
  Zap,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatLatencyMs,
  formatPercent,
  getCacheModeShortLabels,
} from '@/features/admin/model/admin-helpers';
import { getCategoryLabels } from '@/features/knowledge-base/model/knowledge-base-helpers';
import { getBcp47Locale } from '@/i18n';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';

export interface BenchmarkResultsViewProps {
  run: BenchmarkRunDetailDto;
}

function getStatusBadgeVariant(
  status: string,
): 'default' | 'secondary' | 'teal' | 'outline' | 'success' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'running':
      return 'teal';
    case 'queued':
    case 'pending':
      return 'secondary';
    default:
      return 'outline';
  }
}

function HypothesisStatusBadge({ passed }: { passed: boolean | null }) {
  const { t } = useTranslation();
  if (passed === true) {
    return <Badge variant="success">{t('admin.benchmarks.hypotheses.passed')}</Badge>;
  }
  if (passed === false) {
    return (
      <Badge variant="outline" className="border-destructive/50 text-destructive">
        {t('admin.benchmarks.hypotheses.failed')}
      </Badge>
    );
  }
  return <Badge variant="secondary">{t('admin.benchmarks.hypotheses.pending')}</Badge>;
}

function HypothesisRow({
  title,
  check,
}: {
  title: string;
  check: BenchmarkHypothesisCheckDto;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{check.summary}</p>
      </div>
      <HypothesisStatusBadge passed={check.passed} />
    </div>
  );
}

export function BenchmarkResultsView({ run }: BenchmarkResultsViewProps) {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const modeLabels = getCacheModeShortLabels(t);
  const categoryLabels = getCategoryLabels(t);
  const completedModes = run.modeResults.filter(
    (mode) => mode.status === BenchmarkModeStatus.COMPLETED,
  );

  const bestHitMode = completedModes.reduce<BenchmarkModeResultDto | null>(
    (best, current) => (!best || current.cacheHitRate > best.cacheHitRate ? current : best),
    null,
  );
  const fastestP95Mode = completedModes.reduce<BenchmarkModeResultDto | null>(
    (best, current) =>
      !best || current.latencyMs.p95 < best.latencyMs.p95 ? current : best,
    null,
  );
  const totalTokensSaved = completedModes.reduce((acc, m) => acc + m.tokensSaved, 0);
  const totalCostSaved = completedModes.reduce((acc, m) => acc + m.estimatedCostSavedUsd, 0);
  const maxLatencyScale = Math.max(
    1,
    ...run.modeResults.map((m) => Math.max(m.latencyMs.p50, m.latencyMs.p95)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={getStatusBadgeVariant(run.status)}>
            {t(`admin.benchmarks.statuses.${run.status}`)}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {new Date(run.createdAt).toLocaleString(locale)}
          </span>
        </div>

        {run.grafanaUrl ? (
          <Button asChild variant="outline" size="sm">
            <a href={run.grafanaUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" />
              <span>{t('admin.benchmarks.openGrafana')}</span>
            </a>
          </Button>
        ) : null}
      </div>

      {run.cacheSettings ? (
        <div className="space-y-2 rounded-xl border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-medium text-foreground">
              {t('admin.cacheSettings.title')}:
            </span>
            <span>
              {t('admin.cacheSettings.fixedThreshold')}:{' '}
              <strong className="text-foreground">{run.cacheSettings.fixedThreshold}</strong>
            </span>
            <span>
              {t('admin.cacheSettings.adaptiveBaseThreshold')}:{' '}
              <strong className="text-foreground">{run.cacheSettings.adaptiveBaseThreshold}</strong>
            </span>
            <span>
              {t('admin.cacheSettings.minAdaptiveThreshold')}–
              {t('admin.cacheSettings.maxAdaptiveThreshold')}:{' '}
              <strong className="text-foreground">
                {run.cacheSettings.minAdaptiveThreshold}–{run.cacheSettings.maxAdaptiveThreshold}
              </strong>
            </span>
            <span>
              {t('admin.cacheSettings.densityWeight')}:{' '}
              <strong className="text-foreground">{run.cacheSettings.densityWeight}</strong>
            </span>
            <span>
              {t('admin.cacheSettings.densityKNeighbors')}:{' '}
              <strong className="text-foreground">{run.cacheSettings.densityKNeighbors}</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/50 pt-2">
            <span className="font-medium text-foreground">
              {t('admin.cacheSettings.categoryOffsets')}:
            </span>
            {Object.values(QueryCategory).map((category) => {
              const weight = run.cacheSettings?.categoryWeights[category] ?? 0;
              return (
                <span key={category}>
                  {categoryLabels[category]}:{' '}
                  <strong className="text-foreground">
                    {weight > 0 ? `+${weight}` : weight}
                  </strong>
                </span>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.benchmarks.kpi.totalCompleted')}
            </p>
            <Gauge className="size-4 text-primary" />
          </div>
          <p className="mt-1 text-2xl font-bold">
            {run.completedRequests.toLocaleString(locale)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            / {run.totalPlannedRequests.toLocaleString(locale)} ({run.progressPercent}%)
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.benchmarks.kpi.bestHitRate')}
            </p>
            <Sparkles className="size-4 text-success" />
          </div>
          <p className="mt-1 text-2xl font-bold text-success">
            {bestHitMode ? formatPercent(bestHitMode.cacheHitRate) : '—'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {bestHitMode ? modeLabels[bestHitMode.mode] : '—'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.benchmarks.kpi.fastestP95')}
            </p>
            <Timer className="size-4 text-primary" />
          </div>
          <p className="mt-1 text-2xl font-bold">
            {fastestP95Mode
              ? formatLatencyMs(fastestP95Mode.latencyMs.p95, t('admin.msUnit'), locale)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {fastestP95Mode ? modeLabels[fastestP95Mode.mode] : '—'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.benchmarks.kpi.tokensSaved')}
            </p>
            <Zap className="size-4 text-warning" />
          </div>
          <p className="mt-1 text-2xl font-bold">{totalTokensSaved.toLocaleString(locale)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('admin.benchmarks.kpi.costSaved', { amount: totalCostSaved.toFixed(4) })}
          </p>
        </Card>
      </div>

      {completedModes.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                {t('admin.benchmarks.charts.latencyTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {run.modeResults.map((mode) => {
                const p50Width = Math.round((mode.latencyMs.p50 / maxLatencyScale) * 100);
                const p95Width = Math.round((mode.latencyMs.p95 / maxLatencyScale) * 100);
                return (
                  <div key={mode.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium">{modeLabels[mode.mode]}</span>
                      <span className="text-muted-foreground">
                        {t('admin.benchmarks.charts.p50Label')}:{' '}
                        {formatLatencyMs(mode.latencyMs.p50, t('admin.msUnit'), locale)} •{' '}
                        {t('admin.benchmarks.charts.p95Label')}:{' '}
                        {formatLatencyMs(mode.latencyMs.p95, t('admin.msUnit'), locale)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${Math.max(2, p50Width)}%` }}
                        />
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-warning/80 transition-all"
                          style={{ width: `${Math.max(2, p95Width)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">
                {t('admin.benchmarks.charts.qualityTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {run.modeResults.map((mode) => (
                <div key={mode.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{modeLabels[mode.mode]}</span>
                    <span className="text-muted-foreground">
                      {t('admin.benchmarks.charts.hitRateLabel')}:{' '}
                      {formatPercent(mode.cacheHitRate)} •{' '}
                      {t('admin.benchmarks.charts.accuracyLabel')}:{' '}
                      {formatPercent(mode.responseAccuracy)} •{' '}
                      {t('admin.benchmarks.charts.falseHitLabel')}:{' '}
                      {formatPercent(mode.cacheFalseHitRate)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-success"
                        style={{ width: `${Math.round(mode.cacheHitRate * 100)}%` }}
                      />
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${Math.round(mode.responseAccuracy * 100)}%` }}
                      />
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-destructive"
                        style={{ width: `${Math.round(mode.cacheFalseHitRate * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t('admin.benchmarks.table.title')}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.mode')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.status')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.requests')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.durationRps')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.latency')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.hitRate')}</th>
                <th className="py-2 pr-3 font-medium">
                  {t('admin.benchmarks.table.paraphraseHit')}
                </th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.falseHit')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.accuracy')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.tokens')}</th>
                <th className="py-2 pr-3 font-medium">{t('admin.benchmarks.table.dbSnapshot')}</th>
                <th className="py-2 pr-3 font-medium">
                  {t('admin.benchmarks.table.promSnapshot')}
                </th>
                <th className="py-2 font-medium">{t('admin.benchmarks.table.grafana')}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {run.modeResults.map((mode) => (
                <tr key={mode.id} className="align-middle">
                  <td className="py-2.5 pr-3 font-semibold">{modeLabels[mode.mode]}</td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={getStatusBadgeVariant(mode.status)}>
                      {t(`admin.benchmarks.statuses.${mode.status}`)}
                    </Badge>
                  </td>
                  <td className="py-2.5 pr-3">
                    {mode.completedRequests}/{mode.totalRequests} ({formatPercent(mode.errorRate)})
                  </td>
                  <td className="py-2.5 pr-3">
                    {(mode.durationMs / 1000).toFixed(1)}s • {mode.rps.toFixed(2)} rps
                  </td>
                  <td className="py-2.5 pr-3">
                    {mode.latencyMs.p50.toFixed(0)} / {mode.latencyMs.p95.toFixed(0)} /{' '}
                    {mode.latencyMs.p99.toFixed(0)} {t('admin.msUnit')}
                  </td>
                  <td className="py-2.5 pr-3 font-medium text-success">
                    {formatPercent(mode.cacheHitRate)}
                  </td>
                  <td className="py-2.5 pr-3">{formatPercent(mode.paraphraseHitRate)}</td>
                  <td className="py-2.5 pr-3">
                    {formatPercent(mode.cacheFalseHitRate)} /{' '}
                    {formatPercent(mode.hardNegativeFalseHitRate)}
                  </td>
                  <td className="py-2.5 pr-3">{formatPercent(mode.responseAccuracy)}</td>
                  <td className="py-2.5 pr-3">
                    {mode.tokensConsumed.toLocaleString(locale)} /{' '}
                    {mode.tokensSaved.toLocaleString(locale)}
                  </td>
                  <td className="py-2.5 pr-3">
                    {mode.dbStats
                      ? `${mode.dbStats.cacheEntries} / ${mode.dbStats.cacheTotalHits}`
                      : '—'}
                  </td>
                  <td className="py-2.5 pr-3">
                    {mode.prometheusMetrics
                      ? `${mode.prometheusMetrics.httpRequestsTotal ?? '—'} / ${
                          mode.prometheusMetrics.gatewayP95LatencyMs !== null
                            ? `${mode.prometheusMetrics.gatewayP95LatencyMs} ${t('admin.msUnit')}`
                            : '—'
                        }`
                      : '—'}
                  </td>
                  <td className="py-2.5">
                    {mode.grafanaUrl ? (
                      <a
                        href={mode.grafanaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {run.hypothesisValidation || run.invalidationResult ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {run.hypothesisValidation ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-primary" />
                  <CardTitle className="text-sm font-semibold">
                    {t('admin.benchmarks.hypotheses.title')}
                  </CardTitle>
                </div>
                <HypothesisStatusBadge passed={run.hypothesisValidation.allPassed} />
              </CardHeader>
              <CardContent className="space-y-2">
                <HypothesisRow
                  title={t('admin.benchmarks.hypotheses.h1Title')}
                  check={run.hypothesisValidation.adaptiveHitRateGeFixed}
                />
                <HypothesisRow
                  title={t('admin.benchmarks.hypotheses.h2Title')}
                  check={run.hypothesisValidation.falseHitRateReduced2x}
                />
                <HypothesisRow
                  title={t('admin.benchmarks.hypotheses.h3Title')}
                  check={run.hypothesisValidation.costReduced40Percent}
                />
              </CardContent>
            </Card>
          ) : null}

          {run.invalidationResult ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div className="flex items-center gap-2">
                  {run.invalidationResult.passed ? (
                    <CheckCircle2 className="size-4 text-success" />
                  ) : (
                    <XCircle className="size-4 text-destructive" />
                  )}
                  <CardTitle className="text-sm font-semibold">
                    {t('admin.benchmarks.invalidation.title')}
                  </CardTitle>
                </div>
                <Badge
                  variant={run.invalidationResult.passed ? 'success' : 'outline'}
                  className={
                    run.invalidationResult.passed ? undefined : 'border-destructive/50 text-destructive'
                  }
                >
                  {run.invalidationResult.passed
                    ? t('admin.benchmarks.invalidation.passed')
                    : t('admin.benchmarks.invalidation.failed')}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2">
                  <span className="font-medium text-muted-foreground">
                    {t('admin.benchmarks.invalidation.flowLabel')}
                  </span>
                  <span className="font-mono font-semibold text-foreground">
                    {run.invalidationResult.initialStatus ?? '—'} →{' '}
                    {run.invalidationResult.warmHitStatus ?? '—'} → Reprocess →{' '}
                    {run.invalidationResult.postUpdateStatus ?? '—'}
                  </span>
                </div>
                <p className="text-muted-foreground">
                  {run.invalidationResult.durationMs} {t('admin.msUnit')}
                  {run.invalidationResult.errorMessage
                    ? ` • ${run.invalidationResult.errorMessage}`
                    : ''}
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
