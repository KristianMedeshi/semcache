import { KNOWLEDGE_BASE_VALIDATION_LIMITS } from '@semcache/shared-dtos';
import type { QueryCategory } from '@semcache/shared-types';
import { Loader2, UploadCloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useKnowledgeBaseUpload } from '@/features/knowledge-base/model/use-knowledge-base-upload';
import { ManualDocumentForm } from '@/features/knowledge-base/ui/manual-document-form';
import { QueryCategorySelect } from '@/features/knowledge-base/ui/query-category-select';
import { UploadFilesPanel } from '@/features/knowledge-base/ui/upload-files-panel';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { FormDialogFooter } from '@/shared/ui/form-dialog-footer';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

function UploadChunkingSettings({
  category,
  onCategoryChange,
  chunkSize,
  onChunkSizeChange,
  chunkOverlap,
  onChunkOverlapChange,
}: {
  category: QueryCategory;
  onCategoryChange: (value: QueryCategory) => void;
  chunkSize: number;
  onChunkSizeChange: (value: number) => void;
  chunkOverlap: number;
  onChunkOverlapChange: (value: number) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5">
        <Label htmlFor="kb-upload-category">{t('knowledgeBase.upload.domainCategory')}</Label>
        <QueryCategorySelect
          id="kb-upload-category"
          value={category}
          onChange={(val) => onCategoryChange(val as QueryCategory)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="kb-chunk-size">{t('knowledgeBase.upload.chunkSize')}</Label>
        <Input
          id="kb-chunk-size"
          type="number"
          min={KNOWLEDGE_BASE_VALIDATION_LIMITS.MIN_CHUNK_SIZE}
          max={KNOWLEDGE_BASE_VALIDATION_LIMITS.MAX_CHUNK_SIZE}
          value={chunkSize}
          onChange={(e) => onChunkSizeChange(Number(e.target.value))}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="kb-chunk-overlap">{t('knowledgeBase.upload.chunkOverlap')}</Label>
        <Input
          id="kb-chunk-overlap"
          type="number"
          min={0}
          max={KNOWLEDGE_BASE_VALIDATION_LIMITS.MAX_CHUNK_OVERLAP}
          value={chunkOverlap}
          onChange={(e) => onChunkOverlapChange(Number(e.target.value))}
        />
      </div>
    </div>
  );
}

export interface KnowledgeBaseUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingFiles?: File[];
  onPendingFilesConsumed?: () => void;
}

export function KnowledgeBaseUploadDialog({
  open,
  onOpenChange,
  pendingFiles,
  onPendingFilesConsumed,
}: KnowledgeBaseUploadDialogProps) {
  const { t } = useTranslation();
  const {
    mode,
    setMode,
    queuedFiles,
    setQueuedFiles,
    category,
    setCategory,
    chunkSize,
    setChunkSize,
    chunkOverlap,
    setChunkOverlap,
    manual,
    setManual,
    progress,
    uploadMutation,
    isDragging,
    dropZoneProps,
    handleFileChange,
    handleSubmit,
  } = useKnowledgeBaseUpload({
    open,
    onOpenChange,
    pendingFiles,
    onPendingFilesConsumed,
  });

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setMode('files');
    }
    onOpenChange(nextOpen);
  };

  const submitLabel =
    mode === 'files'
      ? queuedFiles.length === 0
        ? t('knowledgeBase.upload.uploadFilesEmpty')
        : t('knowledgeBase.upload.uploadFiles', { count: queuedFiles.length })
      : t('knowledgeBase.upload.uploadManualButton');

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UploadCloud className="size-5 text-primary" />
            {t('knowledgeBase.upload.title')}
          </DialogTitle>
          <DialogDescription>{t('knowledgeBase.upload.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 border-b pb-3">
          <Button
            type="button"
            variant={mode === 'files' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('files')}
          >
            {t('knowledgeBase.upload.tabFiles')}
          </Button>
          <Button
            type="button"
            variant={mode === 'manual' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('manual')}
          >
            {t('knowledgeBase.upload.tabManual')}
          </Button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === 'files' ? (
            <UploadFilesPanel
              isDragging={isDragging}
              dropZoneProps={dropZoneProps}
              queuedFiles={queuedFiles}
              onFileChange={(e) => void handleFileChange(e)}
              onUpdateTitle={(index, title) =>
                setQueuedFiles((prev) =>
                  prev.map((item, idx) => (idx === index ? { ...item, title } : item)),
                )
              }
              onRemoveFile={(index) =>
                setQueuedFiles((prev) => prev.filter((_, idx) => idx !== index))
              }
            />
          ) : (
            <ManualDocumentForm
              title={manual.title}
              onTitleChange={(title) => setManual((prev) => ({ ...prev, title }))}
              fileName={manual.fileName}
              onFileNameChange={(fileName) => setManual((prev) => ({ ...prev, fileName }))}
              format={manual.format}
              onFormatChange={(format) => setManual((prev) => ({ ...prev, format }))}
              content={manual.content}
              onContentChange={(content) => setManual((prev) => ({ ...prev, content }))}
            />
          )}

          <UploadChunkingSettings
            category={category}
            onCategoryChange={setCategory}
            chunkSize={chunkSize}
            onChunkSizeChange={setChunkSize}
            chunkOverlap={chunkOverlap}
            onChunkOverlapChange={setChunkOverlap}
          />

          {progress && uploadMutation.isPending ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border bg-accent/50 px-3 py-2 text-xs text-accent-foreground"
            >
              <Loader2 className="size-4 animate-spin" />
              <span>
                {t('knowledgeBase.upload.uploadingProgress', {
                  current: Math.min(progress.completed + 1, progress.total),
                  total: progress.total,
                })}
              </span>
            </div>
          ) : null}

          <FormDialogFooter
            onCancel={() => onOpenChange(false)}
            isSubmitting={uploadMutation.isPending}
            cancelDisabled={uploadMutation.isPending}
            submitLabel={submitLabel}
            submittingLabel={t('knowledgeBase.upload.uploading')}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
