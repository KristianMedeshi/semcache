import type { LlmModelResponseDto, LlmProviderResponseDto } from '@semcache/shared-dtos';
import { Label } from '@/shared/ui/label';

const selectClassName =
  'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export interface RoutingTargetFieldPairProps {
  providerSelectId: string;
  modelSelectId: string;
  providerLabel: string;
  modelLabel: string;
  providerPlaceholder: string;
  modelPlaceholder: string;
  providerId: string;
  modelId: string;
  providers: LlmProviderResponseDto[];
  models: LlmModelResponseDto[];
  providerDisabled: boolean;
  modelDisabled: boolean;
  onProviderChange: (providerId: string) => void;
  onModelChange: (modelId: string) => void;
}

export function RoutingTargetFieldPair({
  providerSelectId,
  modelSelectId,
  providerLabel,
  modelLabel,
  providerPlaceholder,
  modelPlaceholder,
  providerId,
  modelId,
  providers,
  models,
  providerDisabled,
  modelDisabled,
  onProviderChange,
  onModelChange,
}: RoutingTargetFieldPairProps) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={providerSelectId}>{providerLabel}</Label>
        <select
          id={providerSelectId}
          className={selectClassName}
          value={providerId}
          onChange={(e) => onProviderChange(e.target.value)}
          disabled={providerDisabled}
        >
          <option value="">{providerPlaceholder}</option>
          {providers.map((provider) => (
            <option key={provider.id} value={provider.id}>
              {provider.name}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={modelSelectId}>{modelLabel}</Label>
        <select
          id={modelSelectId}
          className={selectClassName}
          value={modelId}
          onChange={(e) => onModelChange(e.target.value)}
          disabled={modelDisabled}
        >
          <option value="">{modelPlaceholder}</option>
          {models.map((model) => (
            <option key={model.id} value={model.id}>
              {model.displayName} ({model.modelId})
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
