import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@semcache/shared-config';
import {
  type CacheKnowledgeSourceReferenceDto,
  DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS,
  type SemanticCacheCategoryStatsDto,
  type SemanticCacheCategoryWeightsDto,
  type UpdateSemanticCacheSettingsRequestDto,
} from '@semcache/shared-dtos';
import { CacheMode, QueryCategory } from '@semcache/shared-types';
import { type SemanticCacheEnv, semanticCacheEnvSchema } from '../config/semantic-cache.env';
import type { SemanticCacheSettingsRecord } from '../db/schema';
import type { DefaultSettingsSeed, SemanticCacheSettingsUpdate } from './semantic-cache.repository';

const SCHEMA_DEFAULTS = semanticCacheEnvSchema.parse({ NODE_ENV: 'test' });

export function buildDefaultSettingsSeed(
  config?: ConfigService<SemanticCacheEnv, true>,
): DefaultSettingsSeed {
  // Defaults live in the zod schema; without a ConfigService use the schema's defaults.
  const get = <K extends keyof SemanticCacheEnv>(key: K): SemanticCacheEnv[K] =>
    config ? config.get(key) : SCHEMA_DEFAULTS[key];

  return {
    mode: get('CACHE_MODE') ?? get('SEMANTIC_CACHE_DEFAULT_MODE'),
    fixedThreshold: get('FIXED_THRESHOLD') ?? get('SEMANTIC_CACHE_FIXED_THRESHOLD'),
    adaptiveBaseThreshold: get('SEMANTIC_CACHE_ADAPTIVE_BASE_THRESHOLD'),
    minAdaptiveThreshold: get('SEMANTIC_CACHE_MIN_ADAPTIVE_THRESHOLD'),
    maxAdaptiveThreshold: get('SEMANTIC_CACHE_MAX_ADAPTIVE_THRESHOLD'),
    densityWeight: get('SEMANTIC_CACHE_DENSITY_WEIGHT'),
    densityKNeighbors: get('SEMANTIC_CACHE_DENSITY_K_NEIGHBORS'),
    categoryWeights: { ...DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS },
  };
}

export function mergeSettingsUpdate(
  current: SemanticCacheSettingsRecord,
  dto: UpdateSemanticCacheSettingsRequestDto,
  updatedBy?: string,
): SemanticCacheSettingsUpdate {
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

export function aggregateCategoryStats(groupedStats: SemanticCacheCategoryStatsDto[]): {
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
