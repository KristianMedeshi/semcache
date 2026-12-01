import type {
  LlmModelResponseDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
} from '@semcache/shared-dtos';
import type { LlmProviderType } from '@semcache/shared-types';
import type { LlmModelRecord, LlmRoutingConfigRecord } from '../db/schema';
import {
  DEFAULT_ROUTING_CONFIG_ID,
  type LlmProviderWithModels,
} from './llm-config.repository';

export function toModelResponseDto(record: LlmModelRecord): LlmModelResponseDto {
  return {
    id: record.id,
    providerId: record.providerId,
    modelId: record.modelId,
    displayName: record.displayName,
    enabled: record.enabled,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toProviderResponseDto(record: LlmProviderWithModels): LlmProviderResponseDto {
  return {
    id: record.id,
    name: record.name,
    type: record.type as LlmProviderType,
    baseUrl: record.baseUrl,
    enabled: record.enabled,
    timeoutMs: record.timeoutMs,
    hasApiKey: record.encryptedApiKey.length > 0,
    apiKeyUpdatedAt: record.apiKeyUpdatedAt ? record.apiKeyUpdatedAt.toISOString() : null,
    models: record.models.map(toModelResponseDto),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toRoutingConfigResponseDto(
  record: LlmRoutingConfigRecord | null,
): LlmRoutingConfigResponseDto {
  if (!record) {
    const nowIso = new Date().toISOString();
    return {
      id: DEFAULT_ROUTING_CONFIG_ID,
      activeProviderId: null,
      activeModelId: null,
      fallbackProviderId: null,
      fallbackModelId: null,
      updatedBy: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  return {
    id: record.id,
    activeProviderId: record.activeProviderId,
    activeModelId: record.activeModelId,
    fallbackProviderId: record.fallbackProviderId,
    fallbackModelId: record.fallbackModelId,
    updatedBy: record.updatedBy,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function normalizeBaseUrl(baseUrl?: string | null): string | null {
  if (baseUrl === undefined || baseUrl === null) {
    return null;
  }
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : null;
}

export function pickDefined<T extends object>(obj: T): Partial<T> {
  const result: Partial<T> = {};
  for (const [key, value] of Object.entries(obj) as Array<[keyof T, T[keyof T]]>) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}
