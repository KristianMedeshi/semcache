import { Inject, Injectable } from '@nestjs/common';
import type {
  BenchmarkCacheSettingsSnapshotDto,
  BenchmarkDbStatsSnapshotDto,
  BenchmarkInvalidationTestResultDto,
  BenchmarkLatencyStatsDto,
  BenchmarkModeResultDto,
  BenchmarkPrometheusSnapshotDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
} from '@semcache/shared-dtos';
import { BenchmarkModeStatus, BenchmarkRunStatus, type CacheMode } from '@semcache/shared-types';
import { desc, eq, inArray } from 'drizzle-orm';
import { BENCHMARK_DRIZZLE, type BenchmarkDatabase } from '../db/database.module';
import {
  type BenchmarkModeResultRecord,
  type BenchmarkRunRecord,
  benchmarkModeResults,
  benchmarkRuns,
} from '../db/schema';
import { evaluateHypotheses } from './benchmark-stats.util';

export interface CreateBenchmarkRunInput {
  totalRequestsPerMode: number;
  concurrency: number;
  fixedThreshold: number;
  cacheSettings: BenchmarkCacheSettingsSnapshotDto | null;
  model: string | null;
  modes: CacheMode[];
  totalPlannedRequests: number;
  clearCacheBeforeEachMode: boolean;
  ensureKbIngested: boolean;
  maxLlmRpm: number;
  runInvalidationTest: boolean;
  triggeredBy: string | null;
}

export interface UpdateBenchmarkRunInput {
  status?: BenchmarkRunStatus;
  currentMode?: CacheMode | null;
  completedRequests?: number;
  invalidationResult?: BenchmarkInvalidationTestResultDto | null;
  grafanaUrl?: string | null;
  errorMessage?: string | null;
  startedAt?: Date | null;
  finishedAt?: Date | null;
}

export interface UpdateBenchmarkModeResultInput {
  status?: BenchmarkModeStatus;
  completedRequests?: number;
  failedRequests?: number;
  durationMs?: number;
  rps?: number;
  errorRate?: number;
  latencyMs?: BenchmarkLatencyStatsDto;
  cacheHitRate?: number;
  cacheFalseHitRate?: number;
  hardNegativeFalseHitRate?: number;
  paraphraseHitRate?: number;
  cacheSourceLinkageRate?: number;
  responseAccuracy?: number;
  tokensConsumed?: number;
  tokensSaved?: number;
  estimatedCostUsd?: number;
  estimatedCostSavedUsd?: number;
  prometheusMetrics?: BenchmarkPrometheusSnapshotDto | null;
  dbStats?: BenchmarkDbStatsSnapshotDto | null;
  grafanaUrl?: string | null;
  errorMessage?: string | null;
  startedAt?: Date | null;
  finishedAt?: Date | null;
}

@Injectable()
export class BenchmarkRepository {
  constructor(@Inject(BENCHMARK_DRIZZLE) private readonly db: BenchmarkDatabase) {}

  async hasActiveRun(): Promise<boolean> {
    const active = await this.db
      .select({ id: benchmarkRuns.id })
      .from(benchmarkRuns)
      .where(inArray(benchmarkRuns.status, [BenchmarkRunStatus.QUEUED, BenchmarkRunStatus.RUNNING]))
      .limit(1);
    return active.length > 0;
  }

  async createRunWithModes(input: CreateBenchmarkRunInput): Promise<BenchmarkRunDetailDto> {
    return this.db.transaction(async (tx) => {
      const [run] = await tx
        .insert(benchmarkRuns)
        .values({
          status: BenchmarkRunStatus.QUEUED,
          totalRequestsPerMode: input.totalRequestsPerMode,
          concurrency: input.concurrency,
          fixedThreshold: input.fixedThreshold,
          cacheSettings: input.cacheSettings,
          model: input.model,
          modes: input.modes,
          currentMode: null,
          completedRequests: 0,
          totalPlannedRequests: input.totalPlannedRequests,
          clearCacheBeforeEachMode: input.clearCacheBeforeEachMode,
          ensureKbIngested: input.ensureKbIngested,
          maxLlmRpm: input.maxLlmRpm,
          runInvalidationTest: input.runInvalidationTest,
          triggeredBy: input.triggeredBy,
        })
        .returning();

      const modeValues = input.modes.map((mode) => ({
        runId: run.id,
        mode,
        status: BenchmarkModeStatus.PENDING,
        totalRequests: input.totalRequestsPerMode,
      }));

      const modes = await tx.insert(benchmarkModeResults).values(modeValues).returning();
      return this.toDetailDto(run, modes);
    });
  }

  async findRunDetailById(runId: string): Promise<BenchmarkRunDetailDto | null> {
    const [run] = await this.db
      .select()
      .from(benchmarkRuns)
      .where(eq(benchmarkRuns.id, runId))
      .limit(1);

    if (!run) {
      return null;
    }

    const modes = await this.db
      .select()
      .from(benchmarkModeResults)
      .where(eq(benchmarkModeResults.runId, runId));

    const modeOrder = new Map(run.modes.map((m, idx) => [m, idx]));
    const sortedModes = [...modes].sort(
      (a, b) => (modeOrder.get(a.mode as CacheMode) ?? 0) - (modeOrder.get(b.mode as CacheMode) ?? 0),
    );

    return this.toDetailDto(run, sortedModes);
  }

  async listRunSummaries(limit = 25): Promise<BenchmarkRunSummaryDto[]> {
    const rows = await this.db
      .select()
      .from(benchmarkRuns)
      .orderBy(desc(benchmarkRuns.createdAt))
      .limit(limit);

    return rows.map((row) => this.toSummaryDto(row));
  }

  async updateRun(runId: string, input: UpdateBenchmarkRunInput): Promise<void> {
    await this.db
      .update(benchmarkRuns)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(benchmarkRuns.id, runId));
  }

  async updateModeResult(
    modeResultId: string,
    input: UpdateBenchmarkModeResultInput,
  ): Promise<void> {
    await this.db
      .update(benchmarkModeResults)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(benchmarkModeResults.id, modeResultId));
  }

  async deleteRun(runId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(benchmarkRuns)
      .where(eq(benchmarkRuns.id, runId))
      .returning({ id: benchmarkRuns.id });
    return deleted.length > 0;
  }

  async deleteAllRuns(): Promise<number> {
    const deleted = await this.db
      .delete(benchmarkRuns)
      .returning({ id: benchmarkRuns.id });
    return deleted.length;
  }

  async markInterruptedRunsFailed(): Promise<number> {
    const now = new Date();
    const updatedRuns = await this.db
      .update(benchmarkRuns)
      .set({
        status: BenchmarkRunStatus.FAILED,
        errorMessage: 'Benchmark run interrupted by service restart',
        finishedAt: now,
        updatedAt: now,
      })
      .where(inArray(benchmarkRuns.status, [BenchmarkRunStatus.QUEUED, BenchmarkRunStatus.RUNNING]))
      .returning({ id: benchmarkRuns.id });

    if (updatedRuns.length > 0) {
      const runIds = updatedRuns.map((r) => r.id);
      await this.db
        .update(benchmarkModeResults)
        .set({
          status: BenchmarkModeStatus.FAILED,
          errorMessage: 'Benchmark run interrupted by service restart',
          finishedAt: now,
          updatedAt: now,
        })
        .where(inArray(benchmarkModeResults.runId, runIds));
    }

    return updatedRuns.length;
  }

  protected toSummaryDto(record: BenchmarkRunRecord): BenchmarkRunSummaryDto {
    const totalPlanned = Math.max(1, record.totalPlannedRequests);
    const progressPercent = Math.min(
      100,
      Math.round((record.completedRequests / totalPlanned) * 100),
    );

    return {
      id: record.id,
      status: record.status as BenchmarkRunStatus,
      totalRequestsPerMode: record.totalRequestsPerMode,
      concurrency: record.concurrency,
      fixedThreshold: record.fixedThreshold,
      cacheSettings: record.cacheSettings ?? null,
      model: record.model,
      modes: record.modes,
      currentMode: (record.currentMode as CacheMode | null) ?? null,
      completedRequests: record.completedRequests,
      totalPlannedRequests: record.totalPlannedRequests,
      progressPercent,
      clearCacheBeforeEachMode: record.clearCacheBeforeEachMode,
      ensureKbIngested: record.ensureKbIngested,
      maxLlmRpm: record.maxLlmRpm,
      runInvalidationTest: record.runInvalidationTest,
      invalidationResult: record.invalidationResult ?? null,
      triggeredBy: record.triggeredBy,
      grafanaUrl: record.grafanaUrl,
      errorMessage: record.errorMessage,
      startedAt: record.startedAt ? record.startedAt.toISOString() : null,
      finishedAt: record.finishedAt ? record.finishedAt.toISOString() : null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  protected toModeDto(record: BenchmarkModeResultRecord): BenchmarkModeResultDto {
    return {
      id: record.id,
      runId: record.runId,
      mode: record.mode as CacheMode,
      status: record.status as BenchmarkModeStatus,
      totalRequests: record.totalRequests,
      completedRequests: record.completedRequests,
      failedRequests: record.failedRequests,
      durationMs: record.durationMs,
      rps: record.rps,
      errorRate: record.errorRate,
      latencyMs: record.latencyMs,
      cacheHitRate: record.cacheHitRate,
      cacheFalseHitRate: record.cacheFalseHitRate,
      hardNegativeFalseHitRate: record.hardNegativeFalseHitRate,
      paraphraseHitRate: record.paraphraseHitRate,
      cacheSourceLinkageRate: record.cacheSourceLinkageRate,
      responseAccuracy: record.responseAccuracy,
      tokensConsumed: record.tokensConsumed,
      tokensSaved: record.tokensSaved,
      estimatedCostUsd: record.estimatedCostUsd,
      estimatedCostSavedUsd: record.estimatedCostSavedUsd,
      prometheusMetrics: record.prometheusMetrics ?? null,
      dbStats: record.dbStats ?? null,
      grafanaUrl: record.grafanaUrl,
      errorMessage: record.errorMessage,
      startedAt: record.startedAt ? record.startedAt.toISOString() : null,
      finishedAt: record.finishedAt ? record.finishedAt.toISOString() : null,
    };
  }

  protected toDetailDto(
    run: BenchmarkRunRecord,
    modes: BenchmarkModeResultRecord[],
  ): BenchmarkRunDetailDto {
    const modeResults = modes.map((mode) => this.toModeDto(mode));
    return {
      ...this.toSummaryDto(run),
      modeResults,
      hypothesisValidation: evaluateHypotheses(modeResults),
    };
  }
}
