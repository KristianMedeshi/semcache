import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@semcache/shared-config';
import {
  type CacheKnowledgeSourceReferenceDto,
  DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS,
  SEMANTIC_CACHE_VALIDATION_LIMITS,
  type SemanticCacheCategoryStatsDto,
  type SemanticCacheCategoryWeightsDto,
  type UpdateSemanticCacheSettingsRequestDto,
} from '@semcache/shared-dtos';
import { CacheMode, QueryCategory } from '@semcache/shared-types';
import type { SemanticCacheEnv } from '../config/semantic-cache.env';
import type { SemanticCacheSettingsRecord } from '../db/schema';
import type { DefaultSettingsSeed } from './semantic-cache.repository';

export function buildDefaultSettingsSeed(
  config?: ConfigService<SemanticCacheEnv, true>,
): DefaultSettingsSeed {
  return {
    mode:
      config?.get('CACHE_MODE') ??
      config?.get('SEMANTIC_CACHE_DEFAULT_MODE') ??
      CacheMode.ADAPTIVE,
    fixedThreshold:
      config?.get('FIXED_THRESHOLD') ??
      config?.get('SEMANTIC_CACHE_FIXED_THRESHOLD') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_FIXED_THRESHOLD,
    adaptiveBaseThreshold:
      config?.get('SEMANTIC_CACHE_ADAPTIVE_BASE_THRESHOLD') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_BASE_THRESHOLD,
    minAdaptiveThreshold:
      config?.get('SEMANTIC_CACHE_MIN_ADAPTIVE_THRESHOLD') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_MIN_ADAPTIVE_THRESHOLD,
    maxAdaptiveThreshold:
      config?.get('SEMANTIC_CACHE_MAX_ADAPTIVE_THRESHOLD') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_MAX_ADAPTIVE_THRESHOLD,
    densityWeight:
      config?.get('SEMANTIC_CACHE_DENSITY_WEIGHT') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_DENSITY_WEIGHT,
    densityKNeighbors:
      config?.get('SEMANTIC_CACHE_DENSITY_K_NEIGHBORS') ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_DENSITY_K_NEIGHBORS,
    categoryWeights: { ...DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS },
  };
}

export function mergeSettingsUpdate(
  current: SemanticCacheSettingsRecord,
  dto: UpdateSemanticCacheSettingsRequestDto,
  updatedBy?: string,
): DefaultSettingsSeed & { updatedBy: string | null } {
  const nextMin = dto.minAdaptiveThreshold ?? current.minAdaptiveThreshold;
  const nextMax = dto.maxAdaptiveThreshold ?? current.maxAdaptiveThreshold;
  if (nextMin > nextMax) {
    throw new BadRequestException(
      'minAdaptiveThreshold must be less than or equal to maxAdaptiveThreshold',
    );
  }

  const categoryWeightsPatch = Object.fromEntries(
    Object.entries(dto.categoryWeights ?? {}).filter(([, value]) => value !== undefined),
  ) as Partial<SemanticCacheCategoryWeightsDto>;

  const mergedCategoryWeights: SemanticCacheCategoryWeightsDto = {
    ...DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS,
    ...current.categoryWeights,
    ...categoryWeightsPatch,
  };

  return {
    mode: (dto.mode ?? current.mode) as CacheMode,
    fixedThreshold: dto.fixedThreshold ?? current.fixedThreshold,
    adaptiveBaseThreshold: dto.adaptiveBaseThreshold ?? current.adaptiveBaseThreshold,
    minAdaptiveThreshold: nextMin,
    maxAdaptiveThreshold: nextMax,
    densityWeight: dto.densityWeight ?? current.densityWeight,
    densityKNeighbors: dto.densityKNeighbors ?? current.densityKNeighbors,
    categoryWeights: mergedCategoryWeights,
    updatedBy: updatedBy ?? current.updatedBy ?? null,
  };
}

export function normalizeKnowledgeSources(
  sourceIds?: string[],
  sourceRefs?: CacheKnowledgeSourceReferenceDto[],
): CacheKnowledgeSourceReferenceDto[] {
  const byKey = new Map<string, CacheKnowledgeSourceReferenceDto>();

  for (const ref of sourceRefs ?? []) {
    const key = `${ref.documentId}:${ref.chunkId ?? ''}`;
    byKey.set(key, {
      documentId: ref.documentId,
      ...(ref.documentTitle !== undefined ? { documentTitle: ref.documentTitle } : {}),
      ...(ref.chunkId !== undefined ? { chunkId: ref.chunkId } : {}),
      ...(ref.chunkIndex !== undefined ? { chunkIndex: ref.chunkIndex } : {}),
    });
  }

  const representedDocIds = new Set([...byKey.values()].map((ref) => ref.documentId));
  for (const documentId of sourceIds ?? []) {
    if (!representedDocIds.has(documentId)) {
      representedDocIds.add(documentId);
      byKey.set(`${documentId}:`, { documentId });
    }
  }

  return [...byKey.values()];
}

export function aggregateCategoryStats(
  groupedStats: SemanticCacheCategoryStatsDto[],
): {
  byCategory: SemanticCacheCategoryStatsDto[];
  totalEntries: number;
  totalHits: number;
} {
  const byCategoryMap = new Map(groupedStats.map((item) => [item.category, item]));
  const byCategory: SemanticCacheCategoryStatsDto[] = Object.values(QueryCategory).map(
    (category) =>
      byCategoryMap.get(category) ?? {
        category,
        entryCount: 0,
        totalHits: 0,
      },
  );

  const totalEntries = byCategory.reduce((sum, item) => sum + item.entryCount, 0);
  const totalHits = byCategory.reduce((sum, item) => sum + item.totalHits, 0);

  return { byCategory, totalEntries, totalHits };
}
