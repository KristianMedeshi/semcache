import type { KnowledgeDocumentResponseDto } from '@semcache/shared-dtos';
import { KnowledgeDocumentStatus, QueryCategory } from '@semcache/shared-types';
import { FileText, Loader2, Plus, RefreshCw, Search, Trash2, UploadCloud } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  filterKnowledgeDocuments,
  getStatusLabels,
} from '@/features/knowledge-base/model/knowledge-base-helpers';
import {
  useDeleteAllKnowledgeDocumentsMutation,
  useDeleteKnowledgeDocumentMutation,
  useKnowledgeDocumentsQuery,
  useReprocessKnowledgeDocumentMutation,
} from '@/features/knowledge-base/model/use-knowledge-base';
import { KnowledgeBaseDetailDialog } from '@/features/knowledge-base/ui/knowledge-base-detail-dialog';
import { KnowledgeBaseDocumentRow } from '@/features/knowledge-base/ui/knowledge-base-document-row';
import { KnowledgeBaseRetrievalTester } from '@/features/knowledge-base/ui/knowledge-base-retrieval-tester';
import { KnowledgeBaseStats } from '@/features/knowledge-base/ui/knowledge-base-stats';
import { KnowledgeBaseUploadDialog } from '@/features/knowledge-base/ui/knowledge-base-upload-dialog';
import { QueryCategorySelect } from '@/features/knowledge-base/ui/query-category-select';
import { runWithErrorToast } from '@/shared/lib/toast';
import { useFileDropZone } from '@/shared/lib/use-file-drop-zone';
import { Button } from '@/shared/ui/button';
import { Card, CardContent } from '@/shared/ui/card';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Input } from '@/shared/ui/input';

export function KnowledgeBaseWorkspace() {
  const { t } = useTranslation();
  const statusLabels = getStatusLabels(t);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<QueryCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<KnowledgeDocumentStatus | 'all'>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pendingDroppedFiles, setPendingDroppedFiles] = useState<File[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<{ id: string; edit: boolean } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeDocumentResponseDto | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  const { isDragging, dropZoneProps } = useFileDropZone({
    disabled: uploadOpen || Boolean(selectedDoc) || Boolean(deleteTarget) || resetDialogOpen,
    onDropFiles: (files) => {
      setPendingDroppedFiles(files);
      setUploadOpen(true);
    },
  });

  const documentsQuery = useKnowledgeDocumentsQuery();
  const reprocessMutation = useReprocessKnowledgeDocumentMutation();
  const deleteMutation = useDeleteKnowledgeDocumentMutation();

  const documents = documentsQuery.data ?? [];

  const filteredDocuments = useMemo(
    () =>
      filterKnowledgeDocuments(documents, {
        searchQuery,
        category: categoryFilter,
        status: statusFilter,
      }),
    [documents, searchQuery, categoryFilter, statusFilter],
  );

  const handleRetry = (documentId: string) =>
    runWithErrorToast(async () => {
      const updated = await reprocessMutation.mutateAsync(documentId);
      if (updated.status === KnowledgeDocumentStatus.FAILED) {
        toast.error(updated.errorMessage || t('knowledgeBase.workspace.reprocessFailedToast'));
      } else {
        toast.success(t('knowledgeBase.workspace.reprocessSuccessToast', { title: updated.title }));
      }
    }, t('knowledgeBase.workspace.retryErrorToast'));

  const handleConfirmDelete = () => {
    if (!deleteTarget) {
      return;
    }
    void runWithErrorToast(async () => {
      const result = await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success(
        t('knowledgeBase.workspace.deletedToast', {
          title: deleteTarget.title,
          count: result.deletedChunksCount,
        }),
      );
      if (selectedDoc?.id === deleteTarget.id) {
        setSelectedDoc(null);
      }
      setDeleteTarget(null);
    }, t('knowledgeBase.workspace.deleteErrorToast'));
  };

  const deleteAllMutation = useDeleteAllKnowledgeDocumentsMutation();
  const handleConfirmReset = () => {
    void runWithErrorToast(async () => {
      const result = await deleteAllMutation.mutateAsync();
      toast.success(
        t('knowledgeBase.workspace.resetSuccessToast', {
          count: result.deletedCount,
        }),
      );
      setSelectedDoc(null);
      setDeleteTarget(null);
      setResetDialogOpen(false);
    }, t('knowledgeBase.workspace.resetErrorToast'));
  };

  const dropOverlay = isDragging ? (
    <div
      data-testid="kb-page-drop-overlay"
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-background/80 p-6 backdrop-blur-xs"
    >
      <div className="flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-primary bg-card/95 px-8 py-10 text-center shadow-xl">
        <div className="mb-3 flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UploadCloud className="size-7" />
        </div>
        <p className="text-base font-semibold text-foreground">
          {t('knowledgeBase.workspace.dropOverlayTitle')}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {t('knowledgeBase.workspace.supportedFormats')}
        </p>
      </div>
    </div>
  ) : null;

  return (
    <>
      {dropOverlay}
      <div {...dropZoneProps} data-testid="kb-workspace-dropzone" className="relative space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              {t('knowledgeBase.pageTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('admin.sections.knowledgeBase.description')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={documents.length === 0 || deleteAllMutation.isPending}
              onClick={() => setResetDialogOpen(true)}
            >
              <Trash2 className="size-4" />
              {t('knowledgeBase.workspace.resetButton')}
            </Button>
            <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
              <Plus className="size-4" />
              {t('knowledgeBase.uploadDocuments')}
            </Button>
          </div>
        </div>
        <KnowledgeBaseStats documents={documents} />

        <div className="grid gap-6 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-7">
            <Card>
              <CardContent className="space-y-4 p-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-52 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      aria-label={t('knowledgeBase.workspace.searchAriaLabel')}
                      placeholder={t('knowledgeBase.workspace.searchPlaceholder')}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  <QueryCategorySelect
                    ariaLabel={t('knowledgeBase.workspace.filterCategoryAriaLabel')}
                    value={categoryFilter}
                    onChange={setCategoryFilter}
                    includeAllOption
                    className="w-auto text-xs"
                  />

                  <select
                    aria-label={t('knowledgeBase.workspace.filterStatusAriaLabel')}
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as KnowledgeDocumentStatus | 'all')
                    }
                    className="h-9 rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="all">{t('knowledgeBase.statuses.all')}</option>
                    {Object.values(KnowledgeDocumentStatus).map((status) => (
                      <option key={status} value={status}>
                        {statusLabels[status]}
                      </option>
                    ))}
                  </select>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void documentsQuery.refetch()}
                    disabled={documentsQuery.isFetching}
                    aria-label={t('knowledgeBase.workspace.refreshAriaLabel')}
                  >
                    <RefreshCw
                      className={`size-4 ${documentsQuery.isFetching ? 'animate-spin' : ''}`}
                    />
                  </Button>
                </div>

                {documentsQuery.isPending ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" />
                    {t('knowledgeBase.workspace.loadingDocuments')}
                  </div>
                ) : filteredDocuments.length === 0 ? (
                  <div className="rounded-xl border border-dashed py-12 text-center">
                    <FileText className="mx-auto size-8 text-muted-foreground/60" />
                    <p className="mt-2 text-sm font-medium text-foreground">
                      {documents.length === 0
                        ? t('knowledgeBase.workspace.emptyNoDocsTitle')
                        : t('knowledgeBase.workspace.emptyFilteredTitle')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {documents.length === 0
                        ? t('knowledgeBase.workspace.emptyNoDocsDescription')
                        : t('knowledgeBase.workspace.emptyFilteredDescription')}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredDocuments.map((doc) => (
                      <KnowledgeBaseDocumentRow
                        key={doc.id}
                        doc={doc}
                        isReprocessing={reprocessMutation.isPending}
                        onSelect={() => setSelectedDoc({ id: doc.id, edit: false })}
                        onEdit={() => setSelectedDoc({ id: doc.id, edit: true })}
                        onRetry={() => void handleRetry(doc.id)}
                        onDelete={() => setDeleteTarget(doc)}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>

          <aside className="lg:col-span-5">
            <KnowledgeBaseRetrievalTester />
          </aside>
        </div>
      </div>

      <KnowledgeBaseUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        pendingFiles={pendingDroppedFiles}
        onPendingFilesConsumed={() => setPendingDroppedFiles([])}
      />

      <KnowledgeBaseDetailDialog
        documentId={selectedDoc?.id ?? null}
        initialEditMode={selectedDoc?.edit ?? false}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedDoc(null);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
        title={t('knowledgeBase.workspace.deleteDialogTitle')}
        description={
          <Trans
            i18nKey="knowledgeBase.workspace.deleteDialogDescription"
            values={{
              title: deleteTarget?.title ?? '',
              count: deleteTarget?.chunkCount ?? 0,
            }}
            components={{ strong: <strong /> }}
          />
        }
        confirmLabel={t('knowledgeBase.workspace.deleteDocumentButton')}
        pendingLabel={t('common.deleting')}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        contentClassName="max-w-md"
      />

      <ConfirmDialog
        open={resetDialogOpen}
        onOpenChange={setResetDialogOpen}
        title={t('knowledgeBase.workspace.resetDialogTitle')}
        description={t('knowledgeBase.workspace.resetDialogDescription', {
          count: documents.length,
        })}
        confirmLabel={t('knowledgeBase.workspace.resetConfirmButton')}
        pendingLabel={t('common.deleting')}
        isPending={deleteAllMutation.isPending}
        onConfirm={handleConfirmReset}
        contentClassName="max-w-md"
      />
    </>
  );
}
