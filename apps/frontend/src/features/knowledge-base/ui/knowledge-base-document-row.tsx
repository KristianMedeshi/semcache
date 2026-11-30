import type { KnowledgeDocumentResponseDto } from '@semcache/shared-dtos';
import { KnowledgeDocumentStatus } from '@semcache/shared-types';
import { AlertTriangle, CheckCircle2, Eye, Loader2, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  getCategoryLabels,
  getFormatLabels,
  getStatusLabels,
} from '@/features/knowledge-base/model/knowledge-base-helpers';
import { getBcp47Locale } from '@/i18n';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';

export interface KnowledgeBaseDocumentRowProps {
  doc: KnowledgeDocumentResponseDto;
  isReprocessing: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onRetry: () => void;
  onDelete: () => void;
}

function DocumentStatusBadge({ status }: { status: KnowledgeDocumentStatus }) {
  const { t } = useTranslation();
  const statusLabels = getStatusLabels(t);

  if (status === KnowledgeDocumentStatus.READY) {
    return (
      <Badge variant="success">
        <CheckCircle2 className="size-3" />
        {statusLabels[status]}
      </Badge>
    );
  }
  if (status === KnowledgeDocumentStatus.FAILED) {
    return (
      <Badge variant="outline" className="border-destructive/50 text-destructive">
        <AlertTriangle className="size-3" />
        {statusLabels[status]}
      </Badge>
    );
  }
  return (
    <Badge variant="teal">
      <Loader2 className="size-3 animate-spin" />
      {statusLabels[status]}
    </Badge>
  );
}

export function KnowledgeBaseDocumentRow({
  doc,
  isReprocessing,
  onSelect,
  onEdit,
  onRetry,
  onDelete,
}: KnowledgeBaseDocumentRowProps) {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const categoryLabels = getCategoryLabels(t);
  const formatLabels = getFormatLabels(t);

  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border bg-background p-3.5 sm:flex-row sm:items-center">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-semibold text-foreground">{doc.title}</p>
          <DocumentStatusBadge status={doc.status} />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="text-[11px]">
            {categoryLabels[doc.category]}
          </Badge>
          <span>{formatLabels[doc.format]}</span>
          {doc.fileName ? <span>• {doc.fileName}</span> : null}
          <span>• {t('knowledgeBase.row.chunksCount', { count: doc.chunkCount })}</span>
          <span>
            •{' '}
            {t('knowledgeBase.row.charsCount', {
              chars: doc.characterCount.toLocaleString(locale),
            })}
          </span>
        </div>

        {doc.status === KnowledgeDocumentStatus.FAILED && doc.errorMessage ? (
          <p className="text-xs text-destructive">{doc.errorMessage}</p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button type="button" variant="outline" size="sm" onClick={onSelect}>
          <Eye className="size-3.5" />
          {t('knowledgeBase.row.details')}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={t('knowledgeBase.row.editAriaLabel', { title: doc.title })}
          onClick={onEdit}
        >
          <Pencil className="size-3.5" />
          {t('common.edit')}
        </Button>

        {doc.status === KnowledgeDocumentStatus.FAILED ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            disabled={isReprocessing}
          >
            <RefreshCw className={`size-3.5 ${isReprocessing ? 'animate-spin' : ''}`} />
            {t('common.retry')}
          </Button>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('knowledgeBase.row.deleteAriaLabel', { title: doc.title })}
          onClick={onDelete}
        >
          <Trash2 className="size-4 text-destructive" />
        </Button>
      </div>
    </div>
  );
}
