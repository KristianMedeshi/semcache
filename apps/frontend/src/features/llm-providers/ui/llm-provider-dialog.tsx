import { LLM_PROVIDER_VALIDATION_LIMITS, type LlmProviderResponseDto } from '@semcache/shared-dtos';
import { LlmProviderType } from '@semcache/shared-types';
import { Loader2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  useCreateLlmProviderMutation,
  useUpdateLlmProviderMutation,
} from '@/features/llm-providers/model/use-llm-providers';
import { getAuthServerError } from '@/shared/api/api-client';
import { Button } from '@/shared/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';

export interface LlmProviderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider?: LlmProviderResponseDto | null;
}

export function LlmProviderDialog({ open, onOpenChange, provider }: LlmProviderDialogProps) {
  const { t } = useTranslation();
  const createMutation = useCreateLlmProviderMutation();
  const updateMutation = useUpdateLlmProviderMutation();
  const isEditing = Boolean(provider);

  const [type, setType] = useState<LlmProviderType>(LlmProviderType.OPENROUTER);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [initialModelId, setInitialModelId] = useState('');
  const [timeoutMs, setTimeoutMs] = useState<number>(
    LLM_PROVIDER_VALIDATION_LIMITS.DEFAULT_TIMEOUT_MS,
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    if (provider) {
      setType(provider.type);
      setName(provider.name);
      setBaseUrl(provider.baseUrl ?? '');
      setApiKey('');
      setInitialModelId('');
      setTimeoutMs(provider.timeoutMs);
    } else {
      setType(LlmProviderType.OPENROUTER);
      setName('');
      setBaseUrl('');
      setApiKey('');
      setInitialModelId('');
      setTimeoutMs(LLM_PROVIDER_VALIDATION_LIMITS.DEFAULT_TIMEOUT_MS);
    }
  }, [open, provider]);

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedBaseUrl = baseUrl.trim();

    if (isEditing && provider) {
      if (!trimmedName) {
        toast.error(t('llmProviders.providerDialog.nameRequiredToast'));
        return;
      }
      try {
        await updateMutation.mutateAsync({
          providerId: provider.id,
          dto: {
            name: trimmedName,
            baseUrl: trimmedBaseUrl.length > 0 ? trimmedBaseUrl : null,
            timeoutMs,
          },
        });
        toast.success(t('llmProviders.providerDialog.updatedToast', { name: trimmedName }));
        onOpenChange(false);
      } catch (error) {
        toast.error(
          getAuthServerError(error as Error, t('llmProviders.providerDialog.saveErrorToast')),
        );
      }
      return;
    }

    const trimmedKey = apiKey.trim();
    const isLmStudio = type === LlmProviderType.LM_STUDIO;
    if (!trimmedName || (!isLmStudio && !trimmedKey)) {
      toast.error(t('llmProviders.providerDialog.nameAndKeyRequiredToast'));
      return;
    }

    const trimmedInitialModel = initialModelId.trim();
    try {
      await createMutation.mutateAsync({
        name: trimmedName,
        type,
        baseUrl: trimmedBaseUrl.length > 0 ? trimmedBaseUrl : null,
        ...(trimmedKey ? { apiKey: trimmedKey } : {}),
        timeoutMs,
        ...(trimmedInitialModel
          ? { models: [{ modelId: trimmedInitialModel, displayName: trimmedInitialModel }] }
          : {}),
      });
      toast.success(t('llmProviders.providerDialog.createdToast', { name: trimmedName }));
      onOpenChange(false);
    } catch (error) {
      toast.error(
        getAuthServerError(error as Error, t('llmProviders.providerDialog.saveErrorToast')),
      );
    }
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
                value={type}
                onChange={(e) => setType(e.target.value as LlmProviderType)}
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
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('llmProviders.providerDialog.namePlaceholder')}
              maxLength={LLM_PROVIDER_VALIDATION_LIMITS.NAME_MAX_LENGTH}
              required
            />
          </div>

          {!isEditing ? (
            <div className="space-y-1.5">
              <Label htmlFor="provider-api-key">
                {type === LlmProviderType.LM_STUDIO
                  ? t('llmProviders.providerDialog.apiKeyOptionalLabel')
                  : t('llmProviders.providerDialog.apiKeyLabel')}
              </Label>
              <Input
                id="provider-api-key"
                type="password"
                autoComplete="new-password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={t('llmProviders.providerDialog.apiKeyPlaceholder')}
                maxLength={LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MAX_LENGTH}
                required={type !== LlmProviderType.LM_STUDIO}
              />
            </div>
          ) : null}

          {!isEditing ? (
            <div className="space-y-1.5">
              <Label htmlFor="provider-initial-model">
                {t('llmProviders.providerDialog.initialModelLabel')}
              </Label>
              <Input
                id="provider-initial-model"
                value={initialModelId}
                onChange={(e) => setInitialModelId(e.target.value)}
                placeholder={
                  type === LlmProviderType.GEMINI
                    ? t('llmProviders.providerDialog.initialModelPlaceholderGemini')
                    : type === LlmProviderType.LM_STUDIO
                      ? t('llmProviders.providerDialog.initialModelPlaceholderLmStudio')
                      : t('llmProviders.providerDialog.initialModelPlaceholderOpenRouter')
                }
                maxLength={LLM_PROVIDER_VALIDATION_LIMITS.MODEL_ID_MAX_LENGTH}
              />
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="provider-base-url">
                {t('llmProviders.providerDialog.baseUrlLabel')}
              </Label>
              <Input
                id="provider-base-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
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
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('common.saving')}</span>
                </>
              ) : (
                <span>
                  {isEditing
                    ? t('llmProviders.providerDialog.editSubmit')
                    : t('llmProviders.providerDialog.createSubmit')}
                </span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
