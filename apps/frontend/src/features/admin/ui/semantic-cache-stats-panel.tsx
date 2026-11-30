import type {
  KnowledgeDocumentResponseDto,
  SemanticCacheStatsResponseDto,
} from '@semcache/shared-dtos';
import { QueryCategory } from '@semcache/shared-types';
import { Database, Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { getCacheModeShortLabels } from '@/features/admin/model/admin-helpers';
import {
  useClearAllSemanticCacheMutation,
  useInvalidateCacheByCategoryMutation,
  useInvalidateCacheBySourcesMutation,
} from '@/features/admin/model/use-admin';
import { getCategoryLabels } from '@/features/knowledge-base/model/knowledge-base-helpers';
import { getBcp47Locale } from '@/i18n';
import { getAuthServerError } from '@/shared/api/api-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { CardDescription } from '@/shared/ui/card-description';
import { CardHeader } from '@/shared/ui/card-header';
import { CardTitle } from '@/shared/ui/card-title';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Label } from '@/shared/ui/label';
import { Separator } from '@/shared/ui/separator';

export interface SemanticCacheStatsPanelProps {
  stats?: SemanticCacheStatsResponseDto;
  documents: KnowledgeDocumentResponseDto[];
  isPending: boolean;
}

export function SemanticCacheStatsPanel({
  stats,
  documents,
  isPending,
}: SemanticCacheStatsPanelProps) {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const modeShortLabels = getCacheModeShortLabels(t);
  const categoryLabels = getCategoryLabels(t);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const invalidateSourcesMutation = useInvalidateCacheBySourcesMutation();
  const invalidateCategoryMutation = useInvalidateCacheByCategoryMutation();
  const clearAllMutation = useClearAllSemanticCacheMutation();

  const isMutating =
    invalidateSourcesMutation.isPending ||
    invalidateCategoryMutation.isPending ||
    clearAllMutation.isPending;

  const handleInvalidateCategory = async (category: QueryCategory) => {
    try {
      const result = await invalidateCategoryMutation.mutateAsync(category);
      toast.success(
        t('admin.cacheStats.invalidatedCategoryToast', {
          count: result.invalidatedCount,
          category: categoryLabels[category],
        }),
      );
    } catch (error) {
      toast.error(
        getAuthServerError(error as Error, t('admin.cacheStats.invalidateCategoryErrorToast')),
      );
    }
  };

  const handleInvalidateSource = async () => {
    if (!selectedDocId) {
      toast.error(t('admin.cacheStats.selectDocumentFirstToast'));
      return;
    }
    try {
      const result = await invalidateSourcesMutation.mutateAsync({ documentIds: [selectedDocId] });
      toast.success(
        t('admin.cacheStats.invalidatedSourceToast', { count: result.invalidatedCount }),
      );
    } catch (error) {
      toast.error(
        getAuthServerError(error as Error, t('admin.cacheStats.invalidateSourceErrorToast')),
      );
    }
  };

  const handleConfirmClearAll = async () => {
    try {
      const result = await clearAllMutation.mutateAsync();
      toast.success(t('admin.cacheStats.clearedAllToast', { count: result.invalidatedCount }));
      setConfirmClearOpen(false);
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('admin.cacheStats.clearAllErrorToast')));
    }
  };

  const avgHitsPerEntry =
    stats && stats.totalEntries > 0 ? (stats.totalHits / stats.totalEntries).toFixed(2) : '0.00';

  return (
    <Card className="h-fit">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="size-4 text-primary" />
          {t('admin.cacheStats.title')}
        </CardTitle>
        <CardDescription>{t('admin.cacheStats.description')}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isPending || !stats ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('admin.cacheStats.loading')}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t('admin.cacheStats.entries')}
                </p>
                <p className="mt-1 text-lg font-bold">
                  {stats.totalEntries.toLocaleString(locale)}
                </p>
              </div>
              <div className="rounded-xl border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t('admin.cacheStats.totalHits')}
                </p>
                <p className="mt-1 text-lg font-bold">{stats.totalHits.toLocaleString(locale)}</p>
              </div>
              <div className="rounded-xl border bg-muted/20 p-3">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t('admin.cacheStats.hitsPerEntry')}
                </p>
                <p className="mt-1 text-lg font-bold">{avgHitsPerEntry}</p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('admin.cacheStats.currentMode')}</span>
              <Badge variant="teal">{modeShortLabels[stats.mode]}</Badge>
            </div>

            <Separator />

            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">
                {t('admin.cacheStats.byCategory')}
              </p>
              <div className="space-y-2">
                {stats.byCategory.map((item) => (
                  <div
                    key={item.category}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-background px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground">
                        {categoryLabels[item.category]}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {t('admin.cacheStats.categoryBreakdown', {
                          entries: item.entryCount,
                          hits: item.totalHits,
                        })}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isMutating || item.entryCount === 0}
                      aria-label={t('admin.cacheStats.invalidateCategoryAriaLabel', {
                        category: categoryLabels[item.category],
                      })}
                      onClick={() => void handleInvalidateCategory(item.category)}
                    >
                      {t('admin.cacheStats.invalidate')}
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <Label htmlFor="cache-invalidate-source-select" className="text-xs">
                {t('admin.cacheStats.invalidateBySource')}
              </Label>
              <div className="flex gap-2">
                <select
                  id="cache-invalidate-source-select"
                  aria-label={t('admin.cacheStats.selectDocumentAriaLabel')}
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="">{t('admin.cacheStats.selectDocumentPlaceholder')}</option>
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isMutating || !selectedDocId}
                  onClick={() => void handleInvalidateSource()}
                >
                  {t('admin.cacheStats.invalidateLinked')}
                </Button>
              </div>
            </div>

            <Separator />

            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="w-full"
              disabled={isMutating || stats.totalEntries === 0}
              onClick={() => setConfirmClearOpen(true)}
            >
              <Trash2 className="size-3.5" />
              {t('admin.cacheStats.clearAllButton')}
            </Button>
          </>
        )}
      </CardContent>

      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('admin.cacheStats.clearDialogTitle')}</DialogTitle>
            <DialogDescription>
              {t('admin.cacheStats.clearDialogDescription', {
                count: stats?.totalEntries ?? 0,
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmClearOpen(false)}
              disabled={clearAllMutation.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmClearAll()}
              disabled={clearAllMutation.isPending}
            >
              {clearAllMutation.isPending
                ? t('admin.cacheStats.clearing')
                : t('admin.cacheStats.confirmClearAll')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
