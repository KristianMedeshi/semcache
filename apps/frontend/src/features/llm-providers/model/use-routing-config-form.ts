import type { LlmProviderResponseDto, LlmRoutingConfigResponseDto } from '@semcache/shared-dtos';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useUpdateLlmRoutingConfigMutation } from '@/features/llm-providers/model/use-llm-providers';
import { runWithErrorToast } from '@/shared/lib/toast';

export interface RoutingSelectionState {
  activeProviderId: string;
  activeModelId: string;
  fallbackProviderId: string;
  fallbackModelId: string;
}

const EMPTY_SELECTION: RoutingSelectionState = {
  activeProviderId: '',
  activeModelId: '',
  fallbackProviderId: '',
  fallbackModelId: '',
};

function resolveRoutingSummary(
  providers: LlmProviderResponseDto[],
  providerId?: string | null,
  modelId?: string | null,
) {
  const provider = providers.find((p) => p.id === providerId);
  const model = provider?.models.find((m) => m.id === modelId);
  return provider && model ? { providerName: provider.name, modelName: model.displayName } : null;
}

function getEnabledModels(providers: LlmProviderResponseDto[], providerId: string) {
  return providers.find((p) => p.id === providerId)?.models.filter((m) => m.enabled) ?? [];
}

function validateRoutingSelection(
  selection: RoutingSelectionState,
  t: (
    key:
      | 'llmProviders.routing.selectActiveToast'
      | 'llmProviders.routing.selectFallbackModelToast'
      | 'llmProviders.routing.sameFallbackToast',
  ) => string,
): string | null {
  const { activeProviderId, activeModelId, fallbackProviderId, fallbackModelId } = selection;
  if (!activeProviderId || !activeModelId) {
    return t('llmProviders.routing.selectActiveToast');
  }
  if (fallbackProviderId && !fallbackModelId) {
    return t('llmProviders.routing.selectFallbackModelToast');
  }
  if (fallbackProviderId === activeProviderId && fallbackModelId === activeModelId) {
    return t('llmProviders.routing.sameFallbackToast');
  }
  return null;
}

export function useRoutingConfigForm(
  providers: LlmProviderResponseDto[],
  routingConfig?: LlmRoutingConfigResponseDto,
) {
  const { t } = useTranslation();
  const updateMutation = useUpdateLlmRoutingConfigMutation();
  const [selection, setSelection] = useState<RoutingSelectionState>(EMPTY_SELECTION);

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
    setSelection({
      activeProviderId: routingConfig.activeProviderId ?? '',
      activeModelId: routingConfig.activeModelId ?? '',
      fallbackProviderId: routingConfig.fallbackProviderId ?? '',
      fallbackModelId: routingConfig.fallbackModelId ?? '',
    });
  }, [routingConfig]);

  const activeModels = getEnabledModels(enabledProviders, selection.activeProviderId);
  const fallbackModels = getEnabledModels(enabledProviders, selection.fallbackProviderId).filter(
    (m) =>
      !(
        selection.fallbackProviderId === selection.activeProviderId &&
        m.id === selection.activeModelId
      ),
  );

  const activeSummary = resolveRoutingSummary(
    providers,
    routingConfig?.activeProviderId,
    routingConfig?.activeModelId,
  );
  const fallbackSummary = resolveRoutingSummary(
    providers,
    routingConfig?.fallbackProviderId,
    routingConfig?.fallbackModelId,
  );

  const handleActiveProviderChange = (nextProviderId: string) => {
    const firstModel = getEnabledModels(enabledProviders, nextProviderId)[0];
    setSelection((prev) => ({
      ...prev,
      activeProviderId: nextProviderId,
      activeModelId: firstModel?.id ?? '',
    }));
  };

  const handleFallbackProviderChange = (nextProviderId: string) => {
    if (!nextProviderId) {
      setSelection((prev) => ({ ...prev, fallbackProviderId: '', fallbackModelId: '' }));
      return;
    }
    const firstModel = getEnabledModels(enabledProviders, nextProviderId).find(
      (m) => !(nextProviderId === selection.activeProviderId && m.id === selection.activeModelId),
    );
    setSelection((prev) => ({
      ...prev,
      fallbackProviderId: nextProviderId,
      fallbackModelId: firstModel?.id ?? '',
    }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateRoutingSelection(selection, t);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    const { activeProviderId, activeModelId, fallbackProviderId, fallbackModelId } = selection;
    await runWithErrorToast(async () => {
      await updateMutation.mutateAsync({
        activeProviderId,
        activeModelId,
        fallbackProviderId: fallbackProviderId || null,
        fallbackModelId: fallbackProviderId && fallbackModelId ? fallbackModelId : null,
      });
      toast.success(t('llmProviders.routing.savedToast'));
    }, t('llmProviders.routing.saveErrorToast'));
  };

  return {
    selection,
    setSelection,
    enabledProviders,
    activeModels,
    fallbackModels,
    activeSummary,
    fallbackSummary,
    isSaving: updateMutation.isPending,
    handleActiveProviderChange,
    handleFallbackProviderChange,
    handleSubmit,
  };
}
