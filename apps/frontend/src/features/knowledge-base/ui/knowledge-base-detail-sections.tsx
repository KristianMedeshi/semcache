import type { KnowledgeChunkResponseDto } from '@semcache/shared-dtos';
import { KnowledgeDocumentFormat } from '@semcache/shared-types';
import { Loader2, Save, X } from 'lucide-react';
import type { ChangeEvent, FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { getFormatLabels } from '@/features/knowledge-base/model/knowledge-base-helpers';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';

export function isBinaryFormat(format: KnowledgeDocumentFormat): boolean {
  return format === KnowledgeDocumentFormat.PDF || format === KnowledgeDocumentFormat.DOCX;
}

export function DocumentEditForm({
  format,
  titleDraft,
  contentDraft,
  replacementFileName,
  isPending,
  onTitleChange,
  onContentChange,
  onReplacementFileChange,
  onCancel,
  onSubmit,
}: {
  format: KnowledgeDocumentFormat;
  titleDraft: string;
  contentDraft: string;
  replacementFileName: string | null;
  isPending: boolean;
  onTitleChange: (value: string) => void;
  onContentChange: (value: string) => void;
  onReplacementFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const { t } = useTranslation();
  const formatLabels = getFormatLabels(t);

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div className="space-y-1.5">
        <Label htmlFor="kb-edit-title">{t('knowledgeBase.detail.documentTitle')}</Label>
        <Input
          id="kb-edit-title"
          value={titleDraft}
          onChange={(e) => onTitleChange(e.target.value)}
          disabled={isPending}
        />
      </div>

      {isBinaryFormat(format) ? (
        <div className="space-y-1.5">
          <Label htmlFor="kb-edit-replacement-file">
            {t('knowledgeBase.detail.replaceBinaryFile', {
              format: formatLabels[format],
            })}
          </Label>
          <Input
            id="kb-edit-replacement-file"
            type="file"
            accept={format === KnowledgeDocumentFormat.PDF ? '.pdf' : '.docx'}
            onChange={onReplacementFileChange}
            disabled={isPending}
          />
          <p className="text-xs text-muted-foreground">
            {replacementFileName
              ? t('knowledgeBase.detail.selectedReplacement', {
                  fileName: replacementFileName,
                })
              : t('knowledgeBase.detail.replaceBinaryHint')}
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="kb-edit-content">{t('knowledgeBase.detail.documentContent')}</Label>
          <Textarea
            id="kb-edit-content"
            rows={10}
            value={contentDraft}
            onChange={(e) => onContentChange(e.target.value)}
            disabled={isPending}
            className="font-mono text-xs"
          />
        </div>
      )}

      <p className="text-xs text-muted-foreground">{t('knowledgeBase.detail.reprocessHint')}</p>

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={isPending}>
          <X className="size-3.5" />
          {t('common.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              {t('knowledgeBase.detail.savingAndReprocessing')}
            </>
          ) : (
            <>
              <Save className="size-3.5" />
              {t('knowledgeBase.detail.saveAndReprocess')}
            </>
          )}
        </Button>
      </div>
    </form>
  );
}

export function DocumentChunksList({ chunks }: { chunks?: KnowledgeChunkResponseDto[] }) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">
        {t('knowledgeBase.detail.indexedChunksTitle', {
          count: chunks?.length ?? 0,
        })}
      </h3>
      {!chunks || chunks.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t('knowledgeBase.detail.noChunks')}</p>
      ) : (
        <div className="space-y-2.5">
          {chunks.map((chunk) => (
            <div key={chunk.id} className="rounded-xl border bg-muted/25 p-3">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {t('knowledgeBase.detail.chunkHeader', {
                    index: chunk.chunkIndex + 1,
                  })}
                  {typeof chunk.metadata?.section === 'string'
                    ? ` — ${chunk.metadata.section}`
                    : ''}
                </span>
                <span>
                  {t('knowledgeBase.detail.chunkMeta', {
                    tokens: chunk.tokenCount,
                    chars: chunk.characterCount,
                  })}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                {chunk.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
