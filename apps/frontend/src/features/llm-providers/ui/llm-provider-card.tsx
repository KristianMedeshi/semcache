import type {
  LlmModelResponseDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  TestLlmProviderResponseDto,
} from '@semcache/shared-dtos';
import {
  Activity,
  CheckCircle2,
  Cpu,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Power,
  ShieldCheck,
  ShieldOff,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  useDeleteLlmModelMutation,
  useDeleteLlmProviderMutation,
  useTestLlmProviderMutation,
  useUpdateLlmModelMutation,
  useUpdateLlmProviderMutation,
} from '@/features/llm-providers/model/use-llm-providers';
import { getAuthServerError } from '@/shared/api/api-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { CardDescription } from '@/shared/ui/card-description';
import { CardHeader } from '@/shared/ui/card-header';
import { CardTitle } from '@/shared/ui/card-title';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/dialog';
import { Separator } from '@/shared/ui/separator';

export interface LlmProviderCardProps {
  provider: LlmProviderResponseDto;
  routingConfig?: LlmRoutingConfigResponseDto;
  onEditProvider: (provider: LlmProviderResponseDto) => void;
  onReplaceApiKey: (provider: LlmProviderResponseDto) => void;
  onAddModel: (provider: LlmProviderResponseDto) => void;
  onEditModel: (provider: LlmProviderResponseDto, model: LlmModelResponseDto) => void;
}

export function LlmProviderCard({
  provider,
  routingConfig,
  onEditProvider,
  onReplaceApiKey,
  onAddModel,
  onEditModel,
}: LlmProviderCardProps) {
  const { t } = useTranslation();
  const updateProviderMutation = useUpdateLlmProviderMutation();
  const deleteProviderMutation = useDeleteLlmProviderMutation();
  const testProviderMutation = useTestLlmProviderMutation();
  const updateModelMutation = useUpdateLlmModelMutation();
  const deleteModelMutation = useDeleteLlmModelMutation();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [lastTestResult, setLastTestResult] = useState<TestLlmProviderResponseDto | null>(null);

  const isActiveProvider = routingConfig?.activeProviderId === provider.id;
  const isFallbackProvider = routingConfig?.fallbackProviderId === provider.id;

  const handleTestConnectivity = async () => {
    try {
      const result = await testProviderMutation.mutateAsync({ providerId: provider.id });
      setLastTestResult(result);
      if (result.ok) {
        toast.success(
          t('llmProviders.card.testSuccessToast', {
            provider: provider.name,
            model: result.modelId,
            latency: result.latencyMs,
          }),
        );
      } else {
        toast.error(
          t('llmProviders.card.testFailureToast', {
            provider: provider.name,
            message: result.message,
          }),
        );
      }
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.card.testErrorToast')));
    }
  };

  const handleToggleProvider = async () => {
    const nextEnabled = !provider.enabled;
    try {
      await updateProviderMutation.mutateAsync({
        providerId: provider.id,
        dto: { enabled: nextEnabled },
      });
      toast.success(
        t('llmProviders.card.toggledToast', {
          name: provider.name,
          state: nextEnabled
            ? t('llmProviders.card.enabled').toLowerCase()
            : t('llmProviders.card.disabled').toLowerCase(),
        }),
      );
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.card.toggleErrorToast')));
    }
  };

  const handleDeleteProvider = async () => {
    try {
      await deleteProviderMutation.mutateAsync(provider.id);
      toast.success(t('llmProviders.card.deletedToast', { name: provider.name }));
      setConfirmDeleteOpen(false);
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.card.deleteErrorToast')));
    }
  };

  const handleToggleModel = async (model: LlmModelResponseDto) => {
    const nextEnabled = !model.enabled;
    try {
      await updateModelMutation.mutateAsync({
        providerId: provider.id,
        modelId: model.id,
        dto: { enabled: nextEnabled },
      });
      toast.success(
        t('llmProviders.card.modelToggledToast', {
          model: model.modelId,
          state: nextEnabled
            ? t('llmProviders.card.enabled').toLowerCase()
            : t('llmProviders.card.disabled').toLowerCase(),
        }),
      );
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.card.modelToggleErrorToast')));
    }
  };

  const handleDeleteModel = async (model: LlmModelResponseDto) => {
    try {
      await deleteModelMutation.mutateAsync({
        providerId: provider.id,
        modelId: model.id,
      });
      toast.success(t('llmProviders.card.modelDeletedToast', { model: model.modelId }));
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.card.modelDeleteErrorToast')));
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{provider.name}</CardTitle>
                <Badge variant="outline">{t(`llmProviders.providerTypes.${provider.type}`)}</Badge>
                <Badge variant={provider.enabled ? 'success' : 'secondary'}>
                  {provider.enabled
                    ? t('llmProviders.card.enabled')
                    : t('llmProviders.card.disabled')}
                </Badge>
                {isActiveProvider ? (
                  <Badge variant="teal">{t('llmProviders.card.activeBadge')}</Badge>
                ) : null}
                {isFallbackProvider ? (
                  <Badge variant="secondary">{t('llmProviders.card.fallbackBadge')}</Badge>
                ) : null}
              </div>
              <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                <span className="inline-flex items-center gap-1">
                  {provider.hasApiKey ? (
                    <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldOff className="size-3.5 text-destructive" />
                  )}
                  {provider.hasApiKey
                    ? t('llmProviders.card.credentialStored')
                    : t('llmProviders.card.credentialMissing')}
                </span>
                {provider.apiKeyUpdatedAt ? (
                  <span>
                    {t('llmProviders.card.apiKeyUpdatedAt', {
                      date: new Date(provider.apiKeyUpdatedAt).toLocaleDateString(),
                    })}
                  </span>
                ) : null}
                <span>
                  {t('llmProviders.card.baseUrlLabel')}:{' '}
                  {provider.baseUrl || t('llmProviders.card.defaultBaseUrl')}
                </span>
                <span>
                  {t('llmProviders.card.timeoutLabel')}:{' '}
                  {t('llmProviders.card.timeoutMsValue', { ms: provider.timeoutMs })}
                </span>
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleTestConnectivity}
                disabled={testProviderMutation.isPending || !provider.hasApiKey}
              >
                {testProviderMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Activity className="size-3.5 text-primary" />
                )}
                <span>
                  {testProviderMutation.isPending
                    ? t('llmProviders.card.testing')
                    : t('llmProviders.card.testConnection')}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onReplaceApiKey(provider)}
              >
                <KeyRound className="size-3.5" />
                <span>{t('llmProviders.card.replaceApiKey')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEditProvider(provider)}
              >
                <Pencil className="size-3.5" />
                <span>{t('llmProviders.card.editProvider')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleProvider}
                disabled={
                  updateProviderMutation.isPending || (isActiveProvider && provider.enabled)
                }
              >
                <Power className="size-3.5" />
                <span>
                  {provider.enabled
                    ? t('llmProviders.card.disableProvider')
                    : t('llmProviders.card.enableProvider')}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={isActiveProvider}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                <span>{t('llmProviders.card.removeProvider')}</span>
              </Button>
            </div>
          </div>

          {lastTestResult ? (
            <div
              className={`mt-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                lastTestResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-destructive/30 bg-destructive/10 text-destructive'
              }`}
            >
              {lastTestResult.ok ? (
                <CheckCircle2 className="size-4 shrink-0" />
              ) : (
                <XCircle className="size-4 shrink-0" />
              )}
              <span>
                {lastTestResult.modelId} • {lastTestResult.latencyMs} ms — {lastTestResult.message}
              </span>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-3">
          <Separator />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Cpu className="size-4 text-primary" />
              <span>{t('llmProviders.card.modelsTitle', { count: provider.models.length })}</span>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => onAddModel(provider)}>
              <Plus className="size-3.5" />
              <span>{t('llmProviders.card.addModel')}</span>
            </Button>
          </div>

          {provider.models.length === 0 ? (
            <p className="text-xs text-muted-foreground">{t('llmProviders.card.noModels')}</p>
          ) : (
            <div className="divide-y rounded-lg border">
              {provider.models.map((model) => {
                const isActiveModel = routingConfig?.activeModelId === model.id;
                const isFallbackModel = routingConfig?.fallbackModelId === model.id;
                return (
                  <div
                    key={model.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium">{model.displayName}</span>
                        <Badge variant={model.enabled ? 'success' : 'secondary'}>
                          {model.enabled
                            ? t('llmProviders.card.enabled')
                            : t('llmProviders.card.disabled')}
                        </Badge>
                        {isActiveModel ? (
                          <Badge variant="teal">{t('llmProviders.card.activeBadge')}</Badge>
                        ) : null}
                        {isFallbackModel ? (
                          <Badge variant="secondary">{t('llmProviders.card.fallbackBadge')}</Badge>
                        ) : null}
                      </div>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {model.modelId}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onEditModel(provider, model)}
                      >
                        {t('llmProviders.card.editModel')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleModel(model)}
                        disabled={updateModelMutation.isPending || (isActiveModel && model.enabled)}
                      >
                        {model.enabled
                          ? t('llmProviders.card.disableProvider')
                          : t('llmProviders.card.enableProvider')}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteModel(model)}
                        disabled={deleteModelMutation.isPending || isActiveModel}
                        className="text-destructive hover:text-destructive"
                      >
                        {t('llmProviders.card.removeModel')}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t('llmProviders.card.confirmDeleteTitle', { name: provider.name })}
            </DialogTitle>
            <DialogDescription>{t('llmProviders.card.confirmDeleteDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmDeleteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleDeleteProvider}
              disabled={deleteProviderMutation.isPending}
            >
              {deleteProviderMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('common.deleting')}</span>
                </>
              ) : (
                <span>{t('llmProviders.card.removeProvider')}</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
