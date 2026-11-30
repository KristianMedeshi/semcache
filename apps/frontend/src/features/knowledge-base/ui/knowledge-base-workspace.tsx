import { Link } from '@tanstack/react-router';
import type { KnowledgeDocumentResponseDto, UserResponseDto } from '@semcache/shared-dtos';
import { KnowledgeDocumentStatus, QueryCategory } from '@semcache/shared-types';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UploadCloud,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  filterKnowledgeDocuments,
  getStatusLabels,
} from '@/features/knowledge-base/model/knowledge-base-helpers';
import {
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
import { resolveLanguage } from '@/i18n';
import { getAuthServerError } from '@/shared/api/api-client';
import { useFileDropZone } from '@/shared/lib/use-file-drop-zone';
import { Badge } from '@/shared/ui/badge';
import { BrandLogo } from '@/shared/ui/brand-logo';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { AppHeader } from '@/widgets/app-header/ui/app-header';

export interface KnowledgeBaseWorkspaceProps {
  user: UserResponseDto;
}

export function KnowledgeBaseWorkspace({ user }: KnowledgeBaseWorkspaceProps) {
  const { t, i18n } = useTranslation();
  const lang = resolveLanguage(i18n.resolvedLanguage ?? i18n.language);
  const statusLabels = getStatusLabels(t);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<QueryCategory | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<KnowledgeDocumentStatus | 'all'>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pendingDroppedFiles, setPendingDroppedFiles] = useState<File[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<{ id: string; edit: boolean } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeDocumentResponseDto | null>(null);

  const { isDragging, dropZoneProps } = useFileDropZone({
    disabled: uploadOpen || Boolean(selectedDoc) || Boolean(deleteTarget),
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

  const handleRetry = async (documentId: string) => {
    try {
      const updated = await reprocessMutation.mutateAsync(documentId);
      if (updated.status === KnowledgeDocumentStatus.FAILED) {
        toast.error(updated.errorMessage || t('knowledgeBase.workspace.reprocessFailedToast'));
      } else {
        toast.success(
          t('knowledgeBase.workspace.reprocessSuccessToast', { title: updated.title }),
        );
      }
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('knowledgeBase.workspace.retryErrorToast')));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }
    try {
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
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('knowledgeBase.workspace.deleteErrorToast')));
    }
  };

  return (
    <div {...dropZoneProps} className="relative min-h-screen bg-background text-foreground">
      {isDragging ? (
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
      ) : null}

      <AppHeader containerClassName="mx-auto max-w-7xl px-4 sm:px-6">
        <AppHeader.Left>
          <AppHeader.Brand to="/">
            <BrandLogo compact className="sm:hidden" />
            <BrandLogo subtitle={t('common.operatorDashboard')} className="hidden sm:flex" />
          </AppHeader.Brand>
          <AppHeader.Divider />
          <AppHeader.Title
            title={t('knowledgeBase.pageTitle')}
            badge={
              <Badge variant="teal" className="hidden sm:inline-flex">
                <BookOpen className="size-3" />
                {t('knowledgeBase.ragCorpusBadge')}
              </Badge>
            }
            subtitle={t('common.signedInAs', { email: user.email })}
          />
        </AppHeader.Left>
      </AppHeader>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang" params={{ lang }}>
                <ArrowLeft className="size-4" />
                <span>{t('common.supportChat')}</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/$lang/admin" params={{ lang }}>
                <SlidersHorizontal className="size-4 text-primary" />
                <span>{t('common.adminPanel')}</span>
              </Link>
            </Button>
          </div>
          <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
            <Plus className="size-4" />
            {t('knowledgeBase.uploadDocuments')}
          </Button>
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
      </main>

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

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('knowledgeBase.workspace.deleteDialogTitle')}</DialogTitle>
            <DialogDescription>
              <Trans
                i18nKey="knowledgeBase.workspace.deleteDialogDescription"
                values={{
                  title: deleteTarget?.title ?? '',
                  count: deleteTarget?.chunkCount ?? 0,
                }}
                components={{ strong: <strong /> }}
              />
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmDelete()}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending
                ? t('common.deleting')
                : t('knowledgeBase.workspace.deleteDocumentButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
