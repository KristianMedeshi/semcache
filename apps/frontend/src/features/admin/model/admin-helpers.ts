import {
  DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS,
  SEMANTIC_CACHE_VALIDATION_LIMITS,
  type SemanticCacheCategoryWeightsDto,
} from '@semcache/shared-dtos';
import { CacheMode, QueryCategory } from '@semcache/shared-types';
import type { TFunction } from 'i18next';
import { getCategoryLabels } from '@/features/knowledge-base/model/knowledge-base-helpers';

function buildCacheModeRecord(
  t: TFunction,
  group: 'labels' | 'shortLabels' | 'descriptions',
): Record<CacheMode, string> {
  return {
    [CacheMode.DISABLED]: t(`admin.cacheModes.${group}.disabled`),
    [CacheMode.FIXED]: t(`admin.cacheModes.${group}.fixed`),
    [CacheMode.ADAPTIVE]: t(`admin.cacheModes.${group}.adaptive`),
  };
}

export function getCacheModeLabels(t: TFunction): Record<CacheMode, string> {
  return buildCacheModeRecord(t, 'labels');
}

export function getCacheModeShortLabels(t: TFunction): Record<CacheMode, string> {
  return buildCacheModeRecord(t, 'shortLabels');
}

export function getCacheModeDescriptions(t: TFunction): Record<CacheMode, string> {
  return buildCacheModeRecord(t, 'descriptions');
}

export interface CacheSettingsFormValues {
  fixedThreshold: number;
  adaptiveBaseThreshold: number;
  minAdaptiveThreshold: number;
  maxAdaptiveThreshold: number;
  densityWeight: number;
  densityKNeighbors: number;
  categoryWeights: SemanticCacheCategoryWeightsDto;
}

export function getDefaultCacheSettingsFormValues(): CacheSettingsFormValues {
  return {
    fixedThreshold: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_FIXED_THRESHOLD,
    adaptiveBaseThreshold: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_BASE_THRESHOLD,
    minAdaptiveThreshold: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_MIN_ADAPTIVE_THRESHOLD,
    maxAdaptiveThreshold: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_MAX_ADAPTIVE_THRESHOLD,
    densityWeight: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_DENSITY_WEIGHT,
    densityKNeighbors: SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_DENSITY_K_NEIGHBORS,
    categoryWeights: { ...DEFAULT_SEMANTIC_CACHE_CATEGORY_WEIGHTS },
  };
}

export function formatLatencyMs(
  value: number | null,
  unit = 'ms',
  locale?: string,
): string {
  if (value === null) {
    return '—';
  }
  return `${value.toLocaleString(locale)} ${unit}`;
}

export function formatPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function validateCacheSettingsForm(
  values: CacheSettingsFormValues,
  t: TFunction,
): string | null {
  const {
    MIN_THRESHOLD,
    MAX_THRESHOLD,
    MIN_DENSITY_WEIGHT,
    MAX_DENSITY_WEIGHT,
    MIN_DENSITY_K_NEIGHBORS,
    MAX_DENSITY_K_NEIGHBORS,
    MIN_CATEGORY_WEIGHT,
    MAX_CATEGORY_WEIGHT,
  } = SEMANTIC_CACHE_VALIDATION_LIMITS;

  const thresholdChecks: Array<
    [number, 'fixedRange' | 'adaptiveBaseRange' | 'minAdaptiveRange' | 'maxAdaptiveRange']
  > = [
    [values.fixedThreshold, 'fixedRange'],
    [values.adaptiveBaseThreshold, 'adaptiveBaseRange'],
    [values.minAdaptiveThreshold, 'minAdaptiveRange'],
    [values.maxAdaptiveThreshold, 'maxAdaptiveRange'],
  ];

  for (const [val, key] of thresholdChecks) {
    if (!inRange(val, MIN_THRESHOLD, MAX_THRESHOLD)) {
      return t(`admin.cacheSettings.validation.${key}`, { min: MIN_THRESHOLD, max: MAX_THRESHOLD });
    }
  }

  if (values.minAdaptiveThreshold > values.maxAdaptiveThreshold) {
    return t('admin.cacheSettings.validation.minGreaterThanMax');
  }
  if (!inRange(values.densityWeight, MIN_DENSITY_WEIGHT, MAX_DENSITY_WEIGHT)) {
    return t('admin.cacheSettings.validation.densityWeightRange', {
      min: MIN_DENSITY_WEIGHT,
      max: MAX_DENSITY_WEIGHT,
    });
  }
  if (
    !Number.isInteger(values.densityKNeighbors) ||
    !inRange(values.densityKNeighbors, MIN_DENSITY_K_NEIGHBORS, MAX_DENSITY_K_NEIGHBORS)
  ) {
    return t('admin.cacheSettings.validation.densityKRange', {
      min: MIN_DENSITY_K_NEIGHBORS,
      max: MAX_DENSITY_K_NEIGHBORS,
    });
  }

  const categoryLabels = getCategoryLabels(t);
  for (const category of Object.values(QueryCategory)) {
    if (!inRange(values.categoryWeights[category], MIN_CATEGORY_WEIGHT, MAX_CATEGORY_WEIGHT)) {
      return t('admin.cacheSettings.validation.categoryWeightRange', {
        category: categoryLabels[category],
        min: MIN_CATEGORY_WEIGHT,
        max: MAX_CATEGORY_WEIGHT,
      });
    }
  }

  return null;
}
