import type { DialogStatsResponseDto } from '@semcache/shared-dtos';
import { Clock, Loader2, MessageSquare, Sparkles, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatLatencyMs, formatPercent } from '@/features/admin/model/admin-helpers';
import { getBcp47Locale } from '@/i18n';
import { Badge } from '@/shared/ui/badge';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { CardDescription } from '@/shared/ui/card-description';
import { CardHeader } from '@/shared/ui/card-header';
import { CardTitle } from '@/shared/ui/card-title';

export interface DialogStatsPanelProps {
  stats?: DialogStatsResponseDto;
  isPending: boolean;
  isError: boolean;
}

export function DialogStatsPanel({ stats, isPending, isError }: DialogStatsPanelProps) {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);

  if (isPending) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('admin.dialogStats.loading')}
        </CardContent>
      </Card>
    );
  }

  if (isError || !stats) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-destructive">
          {t('admin.dialogStats.error')}
        </CardContent>
      </Card>
    );
  }

  return (
    <section aria-label={t('admin.dialogStats.sectionAriaLabel')} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.dialogStats.totalDialogs')}
            </p>
            <MessageSquare className="size-4 text-primary" />
          </div>
          <p className="mt-1 text-2xl font-bold">{stats.totalDialogs.toLocaleString(locale)}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="size-3.5" />
            {t('admin.dialogStats.activeUsers', { count: stats.activeUsersCount })}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {t('admin.dialogStats.totalMessages')}
          </p>
          <p className="mt-1 text-2xl font-bold">{stats.totalMessages.toLocaleString(locale)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('admin.dialogStats.messagesBreakdown', {
              user: stats.userMessages.toLocaleString(locale),
              assistant: stats.assistantMessages.toLocaleString(locale),
            })}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">
              {t('admin.dialogStats.cacheHitRate')}
            </p>
            <Sparkles className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatPercent(stats.cacheHitRate)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('admin.dialogStats.cacheBreakdown', {
              cached: stats.cachedAssistantMessages.toLocaleString(locale),
              llm: stats.llmAssistantMessages.toLocaleString(locale),
            })}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-muted-foreground">
            {t('admin.dialogStats.totalTokens')}
          </p>
          <p className="mt-1 text-2xl font-bold">{stats.totalTokens.toLocaleString(locale)}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t('admin.dialogStats.tokensBreakdown', {
              prompt: stats.promptTokens.toLocaleString(locale),
              completion: stats.completionTokens.toLocaleString(locale),
            })}
          </p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="size-4 text-primary" />
              {t('admin.dialogStats.latencyTitle')}
            </CardTitle>
            <CardDescription>{t('admin.dialogStats.latencyDescription')}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                {t('admin.dialogStats.overallAvg')}
              </p>
              <p className="mt-1 text-base font-semibold">
                {formatLatencyMs(stats.averageLatencyMs, t('admin.msUnit'), locale)}
              </p>
            </div>
            <div className="rounded-xl border bg-emerald-500/5 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                {t('admin.dialogStats.cacheHitAvg')}
              </p>
              <p className="mt-1 text-base font-semibold text-emerald-600 dark:text-emerald-400">
                {formatLatencyMs(stats.averageCachedLatencyMs, t('admin.msUnit'), locale)}
              </p>
            </div>
            <div className="rounded-xl border bg-muted/20 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">
                {t('admin.dialogStats.llmCallAvg')}
              </p>
              <p className="mt-1 text-base font-semibold">
                {formatLatencyMs(stats.averageLlmLatencyMs, t('admin.msUnit'), locale)}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{t('admin.dialogStats.recentActivityTitle')}</CardTitle>
            <CardDescription>{t('admin.dialogStats.recentActivityDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.recentDialogs.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                {t('admin.dialogStats.noActivity')}
              </p>
            ) : (
              <div className="space-y-2">
                {stats.recentDialogs.map((dialog) => (
                  <div
                    key={dialog.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{dialog.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('admin.dialogStats.updatedAt', {
                          date: new Date(dialog.updatedAt).toLocaleString(locale),
                        })}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {t('admin.dialogStats.messageCount', { count: dialog.messageCount })}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
