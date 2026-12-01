import type { LlmProviderResponseDto, LlmRoutingConfigResponseDto } from '@semcache/shared-dtos';
import { ArrowRight, CheckCircle2, Loader2, Route } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRoutingConfigForm } from '@/features/llm-providers/model/use-routing-config-form';
import { RoutingTargetFieldPair } from '@/features/llm-providers/ui/llm-routing-target-fields';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';

export interface LlmRoutingConfigCardProps {
  providers: LlmProviderResponseDto[];
  routingConfig?: LlmRoutingConfigResponseDto;
  isPending: boolean;
}

export function LlmRoutingConfigCard({
  providers,
  routingConfig,
  isPending,
}: LlmRoutingConfigCardProps) {
  const { t } = useTranslation();
  const {
    selection,
    setSelection,
    enabledProviders,
    activeModels,
    fallbackModels,
    activeSummary,
    fallbackSummary,
    isSaving,
    handleActiveProviderChange,
    handleFallbackProviderChange,
    handleSubmit,
  } = useRoutingConfigForm(providers, routingConfig);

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
          {activeSummary ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <CheckCircle2 className="size-3" />
                {t('llmProviders.routing.activeSummary', {
                  provider: activeSummary.providerName,
                  model: activeSummary.modelName,
                })}
              </Badge>
              {fallbackSummary ? (
                <Badge variant="secondary">
                  <ArrowRight className="size-3" />
                  {t('llmProviders.routing.fallbackSummary', {
                    provider: fallbackSummary.providerName,
                    model: fallbackSummary.modelName,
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
            <RoutingTargetFieldPair
              providerSelectId="routing-active-provider"
              modelSelectId="routing-active-model"
              providerLabel={t('llmProviders.routing.activeProvider')}
              modelLabel={t('llmProviders.routing.activeModel')}
              providerPlaceholder={t('llmProviders.routing.selectProvider')}
              modelPlaceholder={t('llmProviders.routing.selectModel')}
              providerId={selection.activeProviderId}
              modelId={selection.activeModelId}
              providers={enabledProviders}
              models={activeModels}
              providerDisabled={isPending || enabledProviders.length === 0}
              modelDisabled={isPending || activeModels.length === 0}
              onProviderChange={handleActiveProviderChange}
              onModelChange={(activeModelId) =>
                setSelection((prev) => ({ ...prev, activeModelId }))
              }
            />

            <RoutingTargetFieldPair
              providerSelectId="routing-fallback-provider"
              modelSelectId="routing-fallback-model"
              providerLabel={t('llmProviders.routing.fallbackProvider')}
              modelLabel={t('llmProviders.routing.fallbackModel')}
              providerPlaceholder={t('llmProviders.routing.noFallback')}
              modelPlaceholder={t('llmProviders.routing.selectModel')}
              providerId={selection.fallbackProviderId}
              modelId={selection.fallbackModelId}
              providers={enabledProviders}
              models={fallbackModels}
              providerDisabled={isPending || enabledProviders.length === 0}
              modelDisabled={
                isPending || !selection.fallbackProviderId || fallbackModels.length === 0
              }
              onProviderChange={handleFallbackProviderChange}
              onModelChange={(fallbackModelId) =>
                setSelection((prev) => ({ ...prev, fallbackModelId }))
              }
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={
                isPending || isSaving || !selection.activeProviderId || !selection.activeModelId
              }
            >
              {isSaving ? (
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
