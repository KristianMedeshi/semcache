import { KnowledgeDocumentStatus } from '@semcache/shared-types';
import { AlertTriangle, FileText, Loader2, Pencil, RefreshCw } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  getCategoryLabels,
  getFormatLabels,
  getStatusLabels,
  readUploadedFile,
} from '@/features/knowledge-base/model/knowledge-base-helpers';
import {
  useKnowledgeDocumentDetailQuery,
  useReprocessKnowledgeDocumentMutation,
} from '@/features/knowledge-base/model/use-knowledge-base';
import {
  DocumentChunksList,
  DocumentEditForm,
  isBinaryFormat,
} from '@/features/knowledge-base/ui/knowledge-base-detail-sections';
import { getBcp47Locale } from '@/i18n';
import { runWithErrorToast } from '@/shared/lib/toast';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Separator } from '@/shared/ui/separator';

export interface KnowledgeBaseDetailDialogProps {
  documentId: string | null;
  initialEditMode?: boolean;
  onOpenChange: (open: boolean) => void;
}

const STATUS_BADGE_VARIANTS: Record<KnowledgeDocumentStatus, 'success' | 'outline' | 'teal'> = {
  [KnowledgeDocumentStatus.READY]: 'success',
  [KnowledgeDocumentStatus.FAILED]: 'outline',
  [KnowledgeDocumentStatus.PROCESSING]: 'teal',
  [KnowledgeDocumentStatus.PENDING]: 'teal',
};

export function KnowledgeBaseDetailDialog({
  documentId,
  initialEditMode = false,
  onOpenChange,
}: KnowledgeBaseDetailDialogProps) {
  const { t, i18n } = useTranslation();
  const locale = getBcp47Locale(i18n.resolvedLanguage ?? i18n.language);
  const categoryLabels = getCategoryLabels(t);
  const formatLabels = getFormatLabels(t);
  const statusLabels = getStatusLabels(t);
  const detailQuery = useKnowledgeDocumentDetailQuery(documentId);
  const reprocessMutation = useReprocessKnowledgeDocumentMutation();
  const doc = detailQuery.data;

  const [isEditing, setIsEditing] = useState(initialEditMode);
  const [titleDraft, setTitleDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [replacementContent, setReplacementContent] = useState<string | null>(null);
  const [replacementFileName, setReplacementFileName] = useState<string | null>(null);

  const resetDrafts = useCallback(
    (editMode: boolean) => {
      if (doc) {
        setTitleDraft(doc.title);
        setContentDraft(doc.content);
      }
      setReplacementContent(null);
      setReplacementFileName(null);
      setIsEditing(editMode);
    },
    [doc],
  );

  useEffect(() => {
    setIsEditing(initialEditMode);
    setReplacementContent(null);
    setReplacementFileName(null);
  }, [documentId, initialEditMode]);

  useEffect(() => {
    if (doc) {
      setTitleDraft(doc.title);
      setContentDraft(doc.content);
    }
  }, [doc]);

  const handleReplacementFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    try {
      const parsed = await readUploadedFile(file);
      setReplacementContent(parsed.content);
      setReplacementFileName(parsed.fileName);
    } catch {
      toast.error(t('knowledgeBase.detail.readReplacementErrorToast'));
    }
  };

  const handleSaveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!doc) {
      return;
    }

    const trimmedTitle = titleDraft.trim();
    if (trimmedTitle.length === 0) {
      toast.error(t('knowledgeBase.detail.titleRequiredToast'));
      return;
    }

    const binary = isBinaryFormat(doc.format);
    if (!binary && contentDraft.trim().length === 0) {
      toast.error(t('knowledgeBase.detail.contentEmptyToast'));
      return;
    }

    await runWithErrorToast(async () => {
      const updated = await reprocessMutation.mutateAsync({
        documentId: doc.id,
        dto: {
          title: trimmedTitle,
          ...(binary
            ? replacementContent
              ? { content: replacementContent }
              : {}
            : { content: contentDraft }),
          includeChunks: true,
        },
      });
      toast.success(t('knowledgeBase.detail.updatedToast', { title: updated.title }));
      setReplacementContent(null);
      setReplacementFileName(null);
      setIsEditing(false);
    }, t('knowledgeBase.detail.updateErrorToast'));
  };

  return (
    <Dialog open={Boolean(documentId)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="size-5 text-primary" />
                {doc ? doc.title : t('knowledgeBase.detail.fallbackTitle')}
              </DialogTitle>
              <DialogDescription className="mt-1">
                {doc?.fileName
                  ? t('knowledgeBase.detail.sourceFile', { fileName: doc.fileName })
                  : t('knowledgeBase.detail.defaultDescription')}
              </DialogDescription>
            </div>

            {doc && !isEditing ? (
              <Button type="button" variant="outline" size="sm" onClick={() => resetDrafts(true)}>
                <Pencil className="size-3.5" />
                {t('knowledgeBase.detail.editAndReprocess')}
              </Button>
            ) : null}
          </div>
        </DialogHeader>

        {detailQuery.isPending ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            {t('knowledgeBase.detail.loading')}
          </div>
        ) : !doc ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {t('knowledgeBase.detail.loadError')}
          </p>
        ) : (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={STATUS_BADGE_VARIANTS[doc.status]}>{statusLabels[doc.status]}</Badge>
              <Badge variant="secondary">{categoryLabels[doc.category]}</Badge>
              <Badge variant="outline">{formatLabels[doc.format]}</Badge>
              <span className="text-xs text-muted-foreground">
                {t('knowledgeBase.detail.chunksAndChars', {
                  chunks: doc.chunkCount,
                  chars: doc.characterCount.toLocaleString(locale),
                })}
              </span>
              <span className="text-xs text-muted-foreground">
                {t('knowledgeBase.detail.updatedAt', {
                  date: new Date(doc.updatedAt).toLocaleString(locale),
                })}
              </span>
            </div>

            {doc.status === KnowledgeDocumentStatus.FAILED ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  <span>
                    {doc.errorMessage || t('knowledgeBase.detail.processingFailedFallback')}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => reprocessMutation.mutate(doc.id)}
                  disabled={reprocessMutation.isPending}
                >
                  <RefreshCw
                    className={`size-3.5 ${reprocessMutation.isPending ? 'animate-spin' : ''}`}
                  />
                  {t('knowledgeBase.detail.retryProcessing')}
                </Button>
              </div>
            ) : null}

            {isEditing ? (
              <DocumentEditForm
                format={doc.format}
                titleDraft={titleDraft}
                contentDraft={contentDraft}
                replacementFileName={replacementFileName}
                isPending={reprocessMutation.isPending}
                onTitleChange={setTitleDraft}
                onContentChange={setContentDraft}
                onReplacementFileChange={(e) => void handleReplacementFileChange(e)}
                onCancel={() => resetDrafts(false)}
                onSubmit={(e) => void handleSaveEdit(e)}
              />
            ) : null}

            <Separator />

            <DocumentChunksList chunks={doc.chunks} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
