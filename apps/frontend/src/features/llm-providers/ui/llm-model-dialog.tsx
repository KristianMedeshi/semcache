import {
  LLM_PROVIDER_VALIDATION_LIMITS,
  type LlmModelResponseDto,
  type LlmProviderResponseDto,
} from '@semcache/shared-dtos';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  useCreateLlmModelMutation,
  useUpdateLlmModelMutation,
} from '@/features/llm-providers/model/use-llm-providers';
import { runWithErrorToast } from '@/shared/lib/toast';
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

export interface LlmModelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: LlmProviderResponseDto | null;
  model?: LlmModelResponseDto | null;
}

export function LlmModelDialog({ open, onOpenChange, provider, model }: LlmModelDialogProps) {
  const { t } = useTranslation();
  const createMutation = useCreateLlmModelMutation();
  const updateMutation = useUpdateLlmModelMutation();
  const isEditing = Boolean(model);

  const [modelId, setModelId] = useState('');
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }
    setModelId(model?.modelId ?? '');
    setDisplayName(model?.displayName ?? '');
  }, [open, model]);

  if (!provider) {
    return null;
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedModelId = modelId.trim();
    const trimmedDisplayName = displayName.trim();

    if (!trimmedModelId) {
      toast.error(t('llmProviders.modelDialog.modelIdRequiredToast'));
      return;
    }

    const dto = {
      modelId: trimmedModelId,
      displayName: trimmedDisplayName || trimmedModelId,
    };

    await runWithErrorToast(async () => {
      if (isEditing && model) {
        await updateMutation.mutateAsync({ providerId: provider.id, modelId: model.id, dto });
        toast.success(t('llmProviders.modelDialog.updatedToast', { model: trimmedModelId }));
      } else {
        await createMutation.mutateAsync({ providerId: provider.id, dto });
        toast.success(t('llmProviders.modelDialog.createdToast', { model: trimmedModelId }));
      }
      onOpenChange(false);
    }, t('llmProviders.modelDialog.saveErrorToast'));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? t('llmProviders.modelDialog.editTitle')
              : t('llmProviders.modelDialog.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('llmProviders.modelDialog.description', { provider: provider.name })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="llm-model-id">{t('llmProviders.modelDialog.modelIdLabel')}</Label>
            <Input
              id="llm-model-id"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
              placeholder={t('llmProviders.modelDialog.modelIdPlaceholder')}
              maxLength={LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="llm-model-display-name">
              {t('llmProviders.modelDialog.displayNameLabel')}
            </Label>
            <Input
              id="llm-model-display-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('llmProviders.modelDialog.displayNamePlaceholder')}
              maxLength={LLM_PROVIDER_VALIDATION_LIMITS.DISPLAY_NAME_MAX_LENGTH}
            />
          </div>

          <FormDialogFooter
            onCancel={() => onOpenChange(false)}
            isSubmitting={isSubmitting}
            submitLabel={
              isEditing
                ? t('llmProviders.modelDialog.editSubmit')
                : t('llmProviders.modelDialog.createSubmit')
            }
            submittingLabel={t('common.saving')}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
