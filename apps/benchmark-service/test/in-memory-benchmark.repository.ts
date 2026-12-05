import { randomUUID } from 'node:crypto';
import type {
  BenchmarkModeResultDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
} from '@semcache/shared-dtos';
import { BenchmarkModeStatus, BenchmarkRunStatus, type CacheMode } from '@semcache/shared-types';
import { evaluateHypotheses } from '../src/benchmark/benchmark-stats.util';
import type {
  CreateBenchmarkRunInput,
  UpdateBenchmarkModeResultInput,
  UpdateBenchmarkRunInput,
} from '../src/benchmark/benchmark.repository';

export class InMemoryBenchmarkRepository {
  private readonly runs = new Map<string, BenchmarkRunDetailDto>();
  private readonly modeToRunId = new Map<string, string>();

  async hasActiveRun(): Promise<boolean> {
    for (const run of this.runs.values()) {
      if (
        run.status === BenchmarkRunStatus.QUEUED ||
        run.status === BenchmarkRunStatus.RUNNING
      ) {
        return true;
      }
    }
    return false;
  }

  async createRunWithModes(input: CreateBenchmarkRunInput): Promise<BenchmarkRunDetailDto> {
    const now = new Date().toISOString();
    const runId = randomUUID();
    const modeResults: BenchmarkModeResultDto[] = input.modes.map((mode) => {
      const modeId = randomUUID();
      this.modeToRunId.set(modeId, runId);
      return {
        id: modeId,
        runId,
        mode,
        status: BenchmarkModeStatus.PENDING,
        totalRequests: input.totalRequestsPerMode,
        completedRequests: 0,
        failedRequests: 0,
        durationMs: 0,
        rps: 0,
        errorRate: 0,
        latencyMs: { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 },
        cacheHitRate: 0,
        cacheFalseHitRate: 0,
        hardNegativeFalseHitRate: 0,
        paraphraseHitRate: 0,
        cacheSourceLinkageRate: 0,
        responseAccuracy: 1,
        tokensConsumed: 0,
        tokensSaved: 0,
        estimatedCostUsd: 0,
        estimatedCostSavedUsd: 0,
        prometheusMetrics: null,
        dbStats: null,
        grafanaUrl: null,
        errorMessage: null,
        startedAt: null,
        finishedAt: null,
      };
    });

    const detail: BenchmarkRunDetailDto = {
      id: runId,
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
      progressPercent: 0,
      clearCacheBeforeEachMode: input.clearCacheBeforeEachMode,
      ensureKbIngested: input.ensureKbIngested,
      maxLlmRpm: input.maxLlmRpm,
      runInvalidationTest: input.runInvalidationTest,
      invalidationResult: null,
      triggeredBy: input.triggeredBy,
      grafanaUrl: null,
      errorMessage: null,
      startedAt: null,
      finishedAt: null,
      createdAt: now,
      updatedAt: now,
      modeResults,
      hypothesisValidation: null,
    };
    this.runs.set(runId, detail);
    return structuredClone(detail);
  }

  async findRunDetailById(runId: string): Promise<BenchmarkRunDetailDto | null> {
    const run = this.runs.get(runId);
    if (!run) {
      return null;
    }
    const clone = structuredClone(run);
    clone.hypothesisValidation = evaluateHypotheses(clone.modeResults);
    return clone;
  }

  async listRunSummaries(): Promise<BenchmarkRunSummaryDto[]> {
    return [...this.runs.values()].map(
      ({ modeResults: _m, hypothesisValidation: _h, ...summary }) => structuredClone(summary),
    );
  }

  async updateRun(runId: string, input: UpdateBenchmarkRunInput): Promise<void> {
    const run = this.runs.get(runId);
    if (!run) return;
    if (input.status !== undefined) run.status = input.status;
    if (input.currentMode !== undefined) run.currentMode = input.currentMode as CacheMode | null;
    if (input.completedRequests !== undefined) {
      run.completedRequests = input.completedRequests;
      run.progressPercent = Math.min(
        100,
        Math.round((run.completedRequests / Math.max(1, run.totalPlannedRequests)) * 100),
      );
    }
    if (input.grafanaUrl !== undefined) run.grafanaUrl = input.grafanaUrl;
    if (input.invalidationResult !== undefined) run.invalidationResult = input.invalidationResult;
    if (input.errorMessage !== undefined) run.errorMessage = input.errorMessage;
    if (input.startedAt !== undefined) {
      run.startedAt = input.startedAt ? input.startedAt.toISOString() : null;
    }
    if (input.finishedAt !== undefined) {
      run.finishedAt = input.finishedAt ? input.finishedAt.toISOString() : null;
    }
    run.updatedAt = new Date().toISOString();
  }

  async updateModeResult(
    modeResultId: string,
    input: UpdateBenchmarkModeResultInput,
  ): Promise<void> {
    const runId = this.modeToRunId.get(modeResultId);
    if (!runId) return;
    const run = this.runs.get(runId);
    const mode = run?.modeResults.find((m) => m.id === modeResultId);
    if (!mode) return;

    Object.assign(mode, {
      ...input,
      ...(input.startedAt !== undefined
        ? { startedAt: input.startedAt ? input.startedAt.toISOString() : null }
        : {}),
      ...(input.finishedAt !== undefined
        ? { finishedAt: input.finishedAt ? input.finishedAt.toISOString() : null }
        : {}),
    });
  }

  async deleteRun(runId: string): Promise<boolean> {
    return this.runs.delete(runId);
  }

  async deleteAllRuns(): Promise<number> {
    const count = this.runs.size;
    this.runs.clear();
    this.modeToRunId.clear();
    return count;
  }

  async markInterruptedRunsFailed(): Promise<number> {
    return 0;
  }
}
