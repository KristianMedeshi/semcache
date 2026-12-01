import {
  BadRequestException,
  Injectable,
  Logger,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type {
  CacheInvalidationResponseDto,
  SemanticCacheEntryResponseDto,
  SemanticCacheLookupRequestDto,
  SemanticCacheLookupResponseDto,
  SemanticCacheSettingsResponseDto,
  SemanticCacheStatsResponseDto,
  SemanticCacheStoreRequestDto,
  UpdateSemanticCacheSettingsRequestDto,
} from '@semcache/shared-dtos';
import { CacheHitStatus, CacheMode, QueryCategory } from '@semcache/shared-types';
import type { SemanticCacheEnv } from '../config/semantic-cache.env';
import {
  aggregateCategoryStats,
  buildDefaultSettingsSeed,
  mergeSettingsUpdate,
  normalizeKnowledgeSources,
} from './semantic-cache.helpers';
import {
  SemanticCacheRepository,
  toSemanticCacheEntryResponseDto,
  toSemanticCacheSettingsResponseDto,
} from './semantic-cache.repository';
import { ThresholdCalculatorService } from './threshold-calculator.service';

@Injectable()
export class SemanticCacheService implements OnModuleInit {
  private readonly logger = new Logger(SemanticCacheService.name);

  constructor(
    private readonly repository: SemanticCacheRepository,
    private readonly thresholdCalculator: ThresholdCalculatorService,
    @Optional() private readonly config?: ConfigService<SemanticCacheEnv, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    const modeOverride = this.config?.get('CACHE_MODE');
    const fixedThresholdOverride = this.config?.get('FIXED_THRESHOLD');
    const databaseUrl = this.config?.get('DATABASE_URL') ?? '';
    if (
      (modeOverride === undefined && fixedThresholdOverride === undefined) ||
      databaseUrl.length === 0
    ) {
      return;
    }

    try {
      await this.updateSettings({
        ...(modeOverride !== undefined ? { mode: modeOverride } : {}),
        ...(fixedThresholdOverride !== undefined ? { fixedThreshold: fixedThresholdOverride } : {}),
      });
    } catch (error) {
      this.logger.warn(
        `Skipping CACHE_MODE/FIXED_THRESHOLD startup sync (migrations may not have run yet): ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
    }
  }

  async lookup(dto: SemanticCacheLookupRequestDto): Promise<SemanticCacheLookupResponseDto> {
    const settingsRecord = await this.repository.getOrCreateSettings(
      buildDefaultSettingsSeed(this.config),
    );
    const settings = toSemanticCacheSettingsResponseDto(settingsRecord);
    const effectiveMode = dto.mode ?? settings.mode;
    const category = dto.category ?? QueryCategory.GENERAL;

    if (effectiveMode === CacheMode.DISABLED) {
      return this.thresholdCalculator.evaluateLookup({
        mode: effectiveMode,
        category,
        settings,
        candidates: [],
      });
    }

    if (!dto.embedding) {
      throw new BadRequestException('Embedding vector is required when cache is enabled');
    }
    this.thresholdCalculator.validateEmbeddingVector(dto.embedding);

    const limit = effectiveMode === CacheMode.ADAPTIVE ? settings.densityKNeighbors : 1;
    const candidates = await this.repository.findNearestNeighbors({
      embedding: dto.embedding,
      category,
      limit,
    });

    const result = this.thresholdCalculator.evaluateLookup({
      mode: effectiveMode,
      category,
      settings,
      candidates,
      fixedThresholdOverride: dto.fixedThresholdOverride,
    });

    if (result.status === CacheHitStatus.HIT && result.entryId) {
      await this.repository.recordHit(result.entryId);
    }

    return result;
  }

  async store(dto: SemanticCacheStoreRequestDto): Promise<SemanticCacheEntryResponseDto> {
    const trimmedQuery = dto.query.trim();
    if (trimmedQuery.length === 0) {
      throw new BadRequestException('Query must not be empty');
    }

    this.thresholdCalculator.validateEmbeddingVector(dto.embedding);
    const normalizedSources = normalizeKnowledgeSources(
      dto.knowledgeSourceIds,
      dto.knowledgeSources,
    );

    const { entry, sources } = await this.repository.createEntry({
      query: trimmedQuery,
      response: dto.response,
      embedding: dto.embedding,
      category: dto.category ?? QueryCategory.GENERAL,
      model: dto.model?.trim() || undefined,
      metadata: dto.metadata ?? {},
      sources: normalizedSources,
    });

    return toSemanticCacheEntryResponseDto(entry, sources);
  }

  async invalidateBySources(documentIds: string[]): Promise<CacheInvalidationResponseDto> {
    const uniqueDocumentIds = [...new Set(documentIds)];
    const invalidatedCount = await this.repository.invalidateByDocumentIds(uniqueDocumentIds);

    return {
      invalidatedCount,
      scope: 'sources',
      documentIds: uniqueDocumentIds,
    };
  }

  async invalidateByCategory(category: QueryCategory): Promise<CacheInvalidationResponseDto> {
    const invalidatedCount = await this.repository.invalidateByCategory(category);

    return {
      invalidatedCount,
      scope: 'category',
      category,
    };
  }

  async invalidateUnlinked(): Promise<CacheInvalidationResponseDto> {
    const invalidatedCount = await this.repository.invalidateUnlinked();

    return {
      invalidatedCount,
      scope: 'unlinked',
    };
  }

  async clearAll(): Promise<CacheInvalidationResponseDto> {
    const invalidatedCount = await this.repository.clearAll();

    return {
      invalidatedCount,
      scope: 'all',
    };
  }

  async getSettings(): Promise<SemanticCacheSettingsResponseDto> {
    const record = await this.repository.getOrCreateSettings(buildDefaultSettingsSeed(this.config));
    return toSemanticCacheSettingsResponseDto(record);
  }

  async updateSettings(
    dto: UpdateSemanticCacheSettingsRequestDto,
    updatedBy?: string,
  ): Promise<SemanticCacheSettingsResponseDto> {
    const updatedRecord = await this.repository.updateSettings(
      buildDefaultSettingsSeed(this.config),
      (current) => mergeSettingsUpdate(current, dto, updatedBy),
    );

    return toSemanticCacheSettingsResponseDto(updatedRecord);
  }

  async getStats(): Promise<SemanticCacheStatsResponseDto> {
    const [settings, groupedStats] = await Promise.all([
      this.getSettings(),
      this.repository.getStats(),
    ]);

    const { byCategory, totalEntries, totalHits } = aggregateCategoryStats(groupedStats);

    return {
      mode: settings.mode,
      totalEntries,
      totalHits,
      byCategory,
    };
  }
}
