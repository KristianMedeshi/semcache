import { KNOWLEDGE_BASE_VALIDATION_LIMITS } from '@semcache/shared-dtos';
import { KnowledgeDocumentFormat, QueryCategory } from '@semcache/shared-types';
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  type ParsedUploadFile,
  buildUploadPayloads,
  readUploadedFile,
} from '@/features/knowledge-base/model/knowledge-base-helpers';
import { useUploadKnowledgeDocumentsMutation } from '@/features/knowledge-base/model/use-knowledge-base';
import { getAuthServerError } from '@/shared/api/api-client';
import { useFileDropZone } from '@/shared/lib/use-file-drop-zone';

export type UploadMode = 'files' | 'manual';

interface ManualUploadForm {
  title: string;
  fileName: string;
  format: KnowledgeDocumentFormat;
  content: string;
}

const EMPTY_MANUAL_FORM: ManualUploadForm = {
  title: '',
  fileName: '',
  format: KnowledgeDocumentFormat.MARKDOWN,
  content: '',
};

export function useKnowledgeBaseUpload({
  open,
  onOpenChange,
  pendingFiles,
  onPendingFilesConsumed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingFiles?: File[];
  onPendingFilesConsumed?: () => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<UploadMode>('files');
  const [queuedFiles, setQueuedFiles] = useState<ParsedUploadFile[]>([]);
  const [category, setCategory] = useState<QueryCategory>(QueryCategory.GENERAL);
  const [chunkSize, setChunkSize] = useState<number>(
    KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_CHUNK_SIZE,
  );
  const [chunkOverlap, setChunkOverlap] = useState<number>(
    KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_CHUNK_OVERLAP,
  );
  const [manual, setManual] = useState<ManualUploadForm>(EMPTY_MANUAL_FORM);
  const [progress, setProgress] = useState<{ completed: number; total: number } | null>(null);

  const uploadMutation = useUploadKnowledgeDocumentsMutation();

  const enqueueFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) {
        return;
      }
      try {
        const parsed = await Promise.all(files.map((file) => readUploadedFile(file)));
        const nonEmpty = parsed.filter((item) => item.content.trim().length > 0);
        if (nonEmpty.length < parsed.length) {
          toast.error(t('knowledgeBase.upload.emptyFilesSkippedToast'));
        }
        if (nonEmpty.length > 0) {
          setQueuedFiles((prev) => [...prev, ...nonEmpty]);
        }
      } catch {
        toast.error(t('knowledgeBase.upload.readFilesErrorToast'));
      }
    },
    [t],
  );

  useEffect(() => {
    if (open && pendingFiles && pendingFiles.length > 0) {
      void enqueueFiles(pendingFiles);
      onPendingFilesConsumed?.();
    }
  }, [open, pendingFiles, enqueueFiles, onPendingFilesConsumed]);

  const { isDragging, dropZoneProps } = useFileDropZone({
    disabled: mode !== 'files' || uploadMutation.isPending,
    onDropFiles: (files) => {
      void enqueueFiles(files);
    },
  });

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) {
      return;
    }
    try {
      await enqueueFiles(Array.from(fileList));
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const { payloads, error } = buildUploadPayloads({
      mode,
      queuedFiles,
      manualTitle: manual.title,
      manualFileName: manual.fileName,
      manualFormat: manual.format,
      manualContent: manual.content,
      category,
      chunkSize,
      chunkOverlap,
      t,
    });
    if (error || !payloads) {
      toast.error(error ?? t('knowledgeBase.upload.invalidInputToast'));
      return;
    }

    try {
      setProgress({ completed: 0, total: payloads.length });
      const uploaded = await uploadMutation.mutateAsync({
        documents: payloads,
        onProgress: (completed, total) => setProgress({ completed, total }),
      });

      const failedCount = uploaded.filter((doc) => doc.status === 'failed').length;
      if (failedCount > 0) {
        toast.warning(
          t('knowledgeBase.upload.uploadedPartialToast', {
            total: uploaded.length,
            failed: failedCount,
          }),
        );
      } else {
        toast.success(
          t('knowledgeBase.upload.uploadedSuccessToast', { count: uploaded.length }),
        );
      }

      setQueuedFiles([]);
      setManual(EMPTY_MANUAL_FORM);
      setProgress(null);
      onOpenChange(false);
    } catch (err) {
      toast.error(getAuthServerError(err as Error, t('knowledgeBase.upload.uploadErrorToast')));
      setProgress(null);
    }
  };

  return {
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
  };
}
