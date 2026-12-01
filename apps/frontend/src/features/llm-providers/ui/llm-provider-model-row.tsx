import type { LlmModelResponseDto } from '@semcache/shared-dtos';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';

export interface LlmProviderModelRowProps {
  model: LlmModelResponseDto;
  isActiveModel: boolean;
  isFallbackModel: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

export function LlmProviderModelRow({
  model,
  isActiveModel,
  isFallbackModel,
  isUpdating,
  isDeleting,
  onEdit,
  onToggle,
  onDelete,
}: LlmProviderModelRowProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium">{model.displayName}</span>
          <Badge variant={model.enabled ? 'success' : 'secondary'}>
            {model.enabled ? t('llmProviders.card.enabled') : t('llmProviders.card.disabled')}
          </Badge>
          {isActiveModel ? (
            <Badge variant="teal">{t('llmProviders.card.activeBadge')}</Badge>
          ) : null}
          {isFallbackModel ? (
            <Badge variant="secondary">{t('llmProviders.card.fallbackBadge')}</Badge>
          ) : null}
        </div>
        <p className="truncate font-mono text-xs text-muted-foreground">{model.modelId}</p>
      </div>

      <div className="flex items-center gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={onEdit}>
          {t('llmProviders.card.editModel')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onToggle}
          disabled={isUpdating || (isActiveModel && model.enabled)}
        >
          {model.enabled
            ? t('llmProviders.card.disableProvider')
            : t('llmProviders.card.enableProvider')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDelete}
          disabled={isDeleting || isActiveModel}
          className="text-destructive hover:text-destructive"
        >
          {t('llmProviders.card.removeModel')}
        </Button>
      </div>
    </div>
  );
}
