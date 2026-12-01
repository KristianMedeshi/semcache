import { LLM_PROVIDER_VALIDATION_LIMITS, type LlmProviderResponseDto } from '@semcache/shared-dtos';
import { KeyRound, Loader2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useReplaceLlmProviderApiKeyMutation } from '@/features/llm-providers/model/use-llm-providers';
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

export interface LlmApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  provider: LlmProviderResponseDto | null;
}

export function LlmApiKeyDialog({ open, onOpenChange, provider }: LlmApiKeyDialogProps) {
  const { t } = useTranslation();
  const replaceMutation = useReplaceLlmProviderApiKeyMutation();
  const [apiKey, setApiKey] = useState('');

  useEffect(() => {
    if (open) {
      setApiKey('');
    }
  }, [open]);

  if (!provider) {
    return null;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = apiKey.trim();
    if (!trimmed) {
      toast.error(t('llmProviders.apiKeyDialog.keyRequiredToast'));
      return;
    }

    try {
      await replaceMutation.mutateAsync({
        providerId: provider.id,
        dto: { apiKey: trimmed },
      });
      toast.success(t('llmProviders.apiKeyDialog.replacedToast', { name: provider.name }));
      onOpenChange(false);
    } catch (error) {
      toast.error(
        getAuthServerError(error as Error, t('llmProviders.apiKeyDialog.replaceErrorToast')),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4 text-primary" />
            {t('llmProviders.apiKeyDialog.title')}
          </DialogTitle>
          <DialogDescription>
            {t('llmProviders.apiKeyDialog.description', { name: provider.name })}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="replace-api-key">{t('llmProviders.apiKeyDialog.apiKeyLabel')}</Label>
            <Input
              id="replace-api-key"
              type="password"
              autoComplete="new-password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('llmProviders.apiKeyDialog.apiKeyPlaceholder')}
              maxLength={LLM_PROVIDER_VALIDATION_LIMITS.API_KEY_MAX_LENGTH}
              required
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={replaceMutation.isPending}>
              {replaceMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('llmProviders.apiKeyDialog.replacing')}</span>
                </>
              ) : (
                <span>{t('llmProviders.apiKeyDialog.submit')}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
