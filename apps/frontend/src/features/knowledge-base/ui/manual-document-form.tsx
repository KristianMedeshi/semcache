import { KnowledgeDocumentFormat } from '@semcache/shared-types';
import { useTranslation } from 'react-i18next';
import { getFormatLabels } from '@/features/knowledge-base/model/knowledge-base-helpers';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';

export interface ManualDocumentFormProps {
  title: string;
  onTitleChange: (value: string) => void;
  fileName: string;
  onFileNameChange: (value: string) => void;
  format: KnowledgeDocumentFormat;
  onFormatChange: (value: KnowledgeDocumentFormat) => void;
  content: string;
  onContentChange: (value: string) => void;
}

export function ManualDocumentForm({
  title,
  onTitleChange,
  fileName,
  onFileNameChange,
  format,
  onFormatChange,
  content,
  onContentChange,
}: ManualDocumentFormProps) {
  const { t } = useTranslation();
  const formatLabels = getFormatLabels(t);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="kb-manual-title">{t('knowledgeBase.manualForm.documentTitle')}</Label>
          <Input
            id="kb-manual-title"
            placeholder={t('knowledgeBase.manualForm.titlePlaceholder')}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kb-manual-filename">
            {t('knowledgeBase.manualForm.referenceFilename')}
          </Label>
          <Input
            id="kb-manual-filename"
            placeholder={t('knowledgeBase.manualForm.filenamePlaceholder')}
            value={fileName}
            onChange={(e) => onFileNameChange(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="kb-manual-format">{t('knowledgeBase.manualForm.contentFormat')}</Label>
        <select
          id="kb-manual-format"
          value={format}
          onChange={(e) => onFormatChange(e.target.value as KnowledgeDocumentFormat)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {Object.values(KnowledgeDocumentFormat).map((fmt) => (
            <option key={fmt} value={fmt}>
              {formatLabels[fmt]}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="kb-manual-content">{t('knowledgeBase.manualForm.documentContent')}</Label>
        <Textarea
          id="kb-manual-content"
          rows={6}
          placeholder={t('knowledgeBase.manualForm.contentPlaceholder')}
          value={content}
          onChange={(e) => onContentChange(e.target.value)}
          required
        />
      </div>
    </div>
  );
}
