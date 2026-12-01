import type { LlmProviderResponseDto, LlmRoutingConfigResponseDto } from '@semcache/shared-dtos';
import { ArrowRight, CheckCircle2, Loader2, Route } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useUpdateLlmRoutingConfigMutation } from '@/features/llm-providers/model/use-llm-providers';
import { getAuthServerError } from '@/shared/api/api-client';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card } from '@/shared/ui/card';
import { CardContent } from '@/shared/ui/card-content';
import { CardDescription } from '@/shared/ui/card-description';
import { CardHeader } from '@/shared/ui/card-header';
import { CardTitle } from '@/shared/ui/card-title';
import { Label } from '@/shared/ui/label';

export interface LlmRoutingConfigCardProps {
  providers: LlmProviderResponseDto[];
  routingConfig?: LlmRoutingConfigResponseDto;
  isPending: boolean;
}

const selectClassName =
  'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export function LlmRoutingConfigCard({
  providers,
  routingConfig,
  isPending,
}: LlmRoutingConfigCardProps) {
  const { t } = useTranslation();
  const updateMutation = useUpdateLlmRoutingConfigMutation();

  const [activeProviderId, setActiveProviderId] = useState('');
  const [activeModelId, setActiveModelId] = useState('');
  const [fallbackProviderId, setFallbackProviderId] = useState('');
  const [fallbackModelId, setFallbackModelId] = useState('');

  const enabledProviders = useMemo(
    () =>
      providers.filter(
        (provider) =>
          provider.enabled && provider.hasApiKey && provider.models.some((m) => m.enabled),
      ),
    [providers],
  );

  useEffect(() => {
    if (!routingConfig) {
      return;
    }
    setActiveProviderId(routingConfig.activeProviderId ?? '');
    setActiveModelId(routingConfig.activeModelId ?? '');
    setFallbackProviderId(routingConfig.fallbackProviderId ?? '');
    setFallbackModelId(routingConfig.fallbackModelId ?? '');
  }, [routingConfig]);

  const selectedActiveProvider = enabledProviders.find((p) => p.id === activeProviderId);
  const activeModels = selectedActiveProvider?.models.filter((m) => m.enabled) ?? [];

  const selectedFallbackProvider = enabledProviders.find((p) => p.id === fallbackProviderId);
  const fallbackModels = (selectedFallbackProvider?.models.filter((m) => m.enabled) ?? []).filter(
    (m) => !(fallbackProviderId === activeProviderId && m.id === activeModelId),
  );

  const currentActiveProvider = providers.find((p) => p.id === routingConfig?.activeProviderId);
  const currentActiveModel = currentActiveProvider?.models.find(
    (m) => m.id === routingConfig?.activeModelId,
  );
  const currentFallbackProvider = providers.find((p) => p.id === routingConfig?.fallbackProviderId);
  const currentFallbackModel = currentFallbackProvider?.models.find(
    (m) => m.id === routingConfig?.fallbackModelId,
  );

  const handleActiveProviderChange = (nextProviderId: string) => {
    setActiveProviderId(nextProviderId);
    const provider = enabledProviders.find((p) => p.id === nextProviderId);
    const firstModel = provider?.models.find((m) => m.enabled);
    setActiveModelId(firstModel?.id ?? '');
  };

  const handleFallbackProviderChange = (nextProviderId: string) => {
    setFallbackProviderId(nextProviderId);
    if (!nextProviderId) {
      setFallbackModelId('');
      return;
    }
    const provider = enabledProviders.find((p) => p.id === nextProviderId);
    const firstModel = provider?.models.find(
      (m) => m.enabled && !(nextProviderId === activeProviderId && m.id === activeModelId),
    );
    setFallbackModelId(firstModel?.id ?? '');
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeProviderId || !activeModelId) {
      toast.error(t('llmProviders.routing.selectActiveToast'));
      return;
    }
    if (fallbackProviderId && !fallbackModelId) {
      toast.error(t('llmProviders.routing.selectFallbackModelToast'));
      return;
    }
    if (fallbackProviderId === activeProviderId && fallbackModelId === activeModelId) {
      toast.error(t('llmProviders.routing.sameFallbackToast'));
      return;
    }

    try {
      await updateMutation.mutateAsync({
        activeProviderId,
        activeModelId,
        fallbackProviderId: fallbackProviderId || null,
        fallbackModelId: fallbackProviderId && fallbackModelId ? fallbackModelId : null,
      });
      toast.success(t('llmProviders.routing.savedToast'));
    } catch (error) {
      toast.error(getAuthServerError(error as Error, t('llmProviders.routing.saveErrorToast')));
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Route className="size-4 text-primary" />
              {t('llmProviders.routing.title')}
            </CardTitle>
            <CardDescription>{t('llmProviders.routing.description')}</CardDescription>
          </div>
          {currentActiveProvider && currentActiveModel ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <CheckCircle2 className="size-3" />
                {t('llmProviders.routing.activeSummary', {
                  provider: currentActiveProvider.name,
                  model: currentActiveModel.displayName,
                })}
              </Badge>
              {currentFallbackProvider && currentFallbackModel ? (
                <Badge variant="secondary">
                  <ArrowRight className="size-3" />
                  {t('llmProviders.routing.fallbackSummary', {
                    provider: currentFallbackProvider.name,
                    model: currentFallbackModel.displayName,
                  })}
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="routing-active-provider">
                {t('llmProviders.routing.activeProvider')}
              </Label>
              <select
                id="routing-active-provider"
                className={selectClassName}
                value={activeProviderId}
                onChange={(e) => handleActiveProviderChange(e.target.value)}
                disabled={isPending || enabledProviders.length === 0}
              >
                <option value="">{t('llmProviders.routing.selectProvider')}</option>
                {enabledProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="routing-active-model">{t('llmProviders.routing.activeModel')}</Label>
              <select
                id="routing-active-model"
                className={selectClassName}
                value={activeModelId}
                onChange={(e) => setActiveModelId(e.target.value)}
                disabled={isPending || activeModels.length === 0}
              >
                <option value="">{t('llmProviders.routing.selectModel')}</option>
                {activeModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.displayName} ({model.modelId})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="routing-fallback-provider">
                {t('llmProviders.routing.fallbackProvider')}
              </Label>
              <select
                id="routing-fallback-provider"
                className={selectClassName}
                value={fallbackProviderId}
                onChange={(e) => handleFallbackProviderChange(e.target.value)}
                disabled={isPending || enabledProviders.length === 0}
              >
                <option value="">{t('llmProviders.routing.noFallback')}</option>
                {enabledProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="routing-fallback-model">
                {t('llmProviders.routing.fallbackModel')}
              </Label>
              <select
                id="routing-fallback-model"
                className={selectClassName}
                value={fallbackModelId}
                onChange={(e) => setFallbackModelId(e.target.value)}
                disabled={isPending || !fallbackProviderId || fallbackModels.length === 0}
              >
                <option value="">{t('llmProviders.routing.selectModel')}</option>
                {fallbackModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.displayName} ({model.modelId})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={
                isPending || updateMutation.isPending || !activeProviderId || !activeModelId
              }
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>{t('llmProviders.routing.saving')}</span>
                </>
              ) : (
                <span>{t('llmProviders.routing.save')}</span>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
