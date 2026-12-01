import { LLM_PROVIDER_VALIDATION_LIMITS, type LlmProviderResponseDto } from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  useCreateLlmProviderMutation,
  useUpdateLlmProviderMutation,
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

export interface LlmProviderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider?: LlmProviderResponseDto | null;
}

interface ProviderFormState {
  type: LlmProviderType;
  name: string;
  baseUrl: string;
  apiKey: string;
  initialModelId: string;
  timeoutMs: number;
}

function getInitialProviderForm(provider?: LlmProviderResponseDto | null): ProviderFormState {
  return {
    type: provider?.type ?? LlmProviderType.OPENROUTER,
    name: provider?.name ?? '',
    baseUrl: provider?.baseUrl ?? '',
    apiKey: '',
    initialModelId: '',
    timeoutMs: provider?.timeoutMs ?? LLM_PROVIDER_VALIDATION_LIMITS.DEFAULT_TIMEOUT_MS,
  };
}

const INITIAL_MODEL_PLACEHOLDERS = {
  [LlmProviderType.GEMINI]: 'llmProviders.providerDialog.initialModelPlaceholderGemini',
  [LlmProviderType.LM_STUDIO]: 'llmProviders.providerDialog.initialModelPlaceholderLmStudio',
  [LlmProviderType.OPENROUTER]: 'llmProviders.providerDialog.initialModelPlaceholderOpenRouter',
} as const;

export function LlmProviderDialog({ open, onOpenChange, provider }: LlmProviderDialogProps) {
  const { t } = useTranslation();
  const createMutation = useCreateLlmProviderMutation();
  const updateMutation = useUpdateLlmProviderMutation();
  const isEditing = Boolean(provider);

  const [form, setForm] = useState<ProviderFormState>(() => getInitialProviderForm(provider));

  useEffect(() => {
    if (open) {
      setForm(getInitialProviderForm(provider));
    }
  }, [open, provider]);

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = form.name.trim();
    const trimmedBaseUrl = form.baseUrl.trim();
    const normalizedBaseUrl = trimmedBaseUrl.length > 0 ? trimmedBaseUrl : null;

    if (isEditing && provider) {
      if (!trimmedName) {
        toast.error(t('llmProviders.providerDialog.nameRequiredToast'));
        return;
      }
      await runWithErrorToast(async () => {
        await updateMutation.mutateAsync({
          providerId: provider.id,
          dto: { name: trimmedName, baseUrl: normalizedBaseUrl, timeoutMs: form.timeoutMs },
        });
        toast.success(t('llmProviders.providerDialog.updatedToast', { name: trimmedName }));
        onOpenChange(false);
      }, t('llmProviders.providerDialog.saveErrorToast'));
      return;
    }

    const trimmedKey = form.apiKey.trim();
    const isLmStudio = form.type === LlmProviderType.LM_STUDIO;
    if (!trimmedName || (!isLmStudio && !trimmedKey)) {
      toast.error(t('llmProviders.providerDialog.nameAndKeyRequiredToast'));
      return;
    }

    const trimmedInitialModel = form.initialModelId.trim();
    await runWithErrorToast(async () => {
      await createMutation.mutateAsync({
        name: trimmedName,
        type: form.type,
        baseUrl: normalizedBaseUrl,
        ...(trimmedKey ? { apiKey: trimmedKey } : {}),
        timeoutMs: form.timeoutMs,
        ...(trimmedInitialModel
          ? { models: [{ modelId: trimmedInitialModel, displayName: trimmedInitialModel }] }
          : {}),
      });
      toast.success(t('llmProviders.providerDialog.createdToast', { name: trimmedName }));
      onOpenChange(false);
    }, t('llmProviders.providerDialog.saveErrorToast'));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? t('llmProviders.providerDialog.editTitle')
              : t('llmProviders.providerDialog.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? t('llmProviders.providerDialog.editDescription')
              : t('llmProviders.providerDialog.createDescription')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isEditing ? (
            <div className="space-y-1.5">
              <Label htmlFor="provider-type">{t('llmProviders.providerDialog.typeLabel')}</Label>
              <select
                id="provider-type"
                value={form.type}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, type: e.target.value as LlmProviderType }))
                }
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value={LlmProviderType.OPENROUTER}>
                  {t('llmProviders.providerTypes.openrouter')}
                </option>
                <option value={LlmProviderType.GEMINI}>
                  {t('llmProviders.providerTypes.gemini')}
                </option>
                <option value={LlmProviderType.LM_STUDIO}>
                  {t('llmProviders.providerTypes.lmstudio')}
                </option>
              </select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="provider-name">{t('llmProviders.providerDialog.nameLabel')}</Label>
            <Input
              id="provider-name"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder={t('llmProviders.providerDialog.namePlaceholder')}
              maxLength={LLM_PROVIDER_VALIDATION_LIMITS.NAME_MAX_LENGTH}
              required
            />
          </div>

          {!isEditing ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="provider-api-key">
                  {form.type === LlmProviderType.LM_STUDIO
                    ? t('llmProviders.providerDialog.apiKeyOptionalLabel')
                    : t('llmProviders.providerDialog.apiKeyLabel')}
                </Label>
                <Input
                  id="provider-api-key"
                  type="password"
                  autoComplete="new-password"
                  value={form.apiKey}
                  onChange={(e) => setForm((prev) => ({ ...prev, apiKey: e.target.value }))}
                  placeholder={t('llmProviders.providerDialog.apiKeyPlaceholder')}
                  maxLength={LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MAX_LENGTH}
                  required={form.type !== LlmProviderType.LM_STUDIO}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="provider-initial-model">
                  {t('llmProviders.providerDialog.initialModelLabel')}
                </Label>
                <Input
                  id="provider-initial-model"
                  value={form.initialModelId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, initialModelId: e.target.value }))
                  }
                  placeholder={t(INITIAL_MODEL_PLACEHOLDERS[form.type])}
                  maxLength={LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH}
                />
              </div>
            </>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provider-base-url">
                {t('llmProviders.providerDialog.baseUrlLabel')}
              </Label>
              <Input
                id="provider-base-url"
                value={form.baseUrl}
                onChange={(e) => setForm((prev) => ({ ...prev, baseUrl: e.target.value }))}
                placeholder={t('llmProviders.providerDialog.baseUrlPlaceholder')}
                maxLength={LLM_PROVIDER_VALIDATION_LIMITS.BASE_URL_MAX_LENGTH}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provider-timeout">
                {t('llmProviders.providerDialog.timeoutLabel')}
              </Label>
              <Input
                id="provider-timeout"
                type="number"
                min={LLM_PROVIDER_VALIDATION_LIMITS.MIN_TIMEOUT_MS}
                max={LLM_PROVIDER_VALIDATION_LIMITS.MAX_TIMEOUT_MS}
                value={form.timeoutMs}
                onChange={(e) => setForm((prev) => ({ ...prev, timeoutMs: Number(e.target.value) }))}
                required
              />
            </div>
          </div>

          <FormDialogFooter
            onCancel={() => onOpenChange(false)}
            isSubmitting={isSubmitting}
            submitLabel={
              isEditing
                ? t('llmProviders.providerDialog.editSubmit')
                : t('llmProviders.providerDialog.createSubmit')
            }
            submittingLabel={t('common.saving')}
          />
        </form>
      </DialogContent>
    </Dialog>
  );
}
