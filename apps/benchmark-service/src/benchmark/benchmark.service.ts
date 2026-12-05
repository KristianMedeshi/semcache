import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import {
  BENCHMARK_VALIDATION_LIMITS,
  type BenchmarkDatasetInfoDto,
  type BenchmarkRunDetailDto,
  type BenchmarkRunSummaryDto,
  type BenchmarkStreamEventDto,
  type DeleteAllBenchmarkRunsResponseDto,
  type DeleteBenchmarkRunResponseDto,
  SEMANTIC_CACHE_VALIDATION_LIMITS,
  type StartBenchmarkRunRequestDto,
} from '@semcache/shared-dtos';
import { BenchmarkRunStatus } from '@semcache/shared-types';
import { concat, from, Observable, of, switchMap } from 'rxjs';
import type { BenchmarkEnv } from '../config/benchmark.env';
import { BenchmarkGatewayHttpClient } from './benchmark-gateway-http.client';
import { BenchmarkRepository } from './benchmark.repository';
import { BenchmarkRunnerService } from './benchmark-runner.service';
import { DatasetLoaderService } from './dataset-loader.service';
import { PrometheusClientService } from './prometheus-client.service';

@Injectable()
export class BenchmarkService {
  constructor(
    private readonly repository: BenchmarkRepository,
    private readonly runner: BenchmarkRunnerService,
    private readonly datasetLoader: DatasetLoaderService,
    private readonly prometheusClient: PrometheusClientService,
    private readonly gatewayClient: BenchmarkGatewayHttpClient,
    private readonly config: ConfigService<BenchmarkEnv, true>,
  ) {}

  getDatasetInfo(): BenchmarkDatasetInfoDto {
    return this.datasetLoader.getDatasetInfo(this.prometheusClient.getGrafanaBaseUrl());
  }

  async startRun(
    dto: StartBenchmarkRunRequestDto,
    triggeredBy: string,
    authCookie?: string,
    requestOrigin?: string,
  ): Promise<BenchmarkRunDetailDto> {
    if (await this.repository.hasActiveRun()) {
      throw new ConflictException('A benchmark run is already in progress');
    }

    const concurrency = dto.concurrency ?? BENCHMARK_VALIDATION_LIMITS.DEFAULT_CONCURRENCY;
    const currentCacheSettings = await this.gatewayClient
      .getCacheSettings({ cookie: authCookie, origin: requestOrigin })
      .catch(() => null);
    const fixedThreshold =
      currentCacheSettings?.fixedThreshold ??
      SEMANTIC_CACHE_VALIDATION_LIMITS.DEFAULT_FIXED_THRESHOLD;
    const clearCacheBeforeEachMode = dto.clearCacheBeforeEachMode ?? true;
    const ensureKbIngested = dto.ensureKbIngested ?? true;
    const defaultMaxLlmRpm = this.config.get('BENCHMARK_MAX_LLM_RPM');
    const maxLlmRpm = Math.max(
      BENCHMARK_VALIDATION_LIMITS.MIN_LLM_RPM,
      Math.min(BENCHMARK_VALIDATION_LIMITS.MAX_LLM_RPM, dto.maxLlmRpm ?? defaultMaxLlmRpm),
    );
    const runInvalidationTest = dto.runInvalidationTest ?? false;
    const totalPlannedRequests = dto.totalRequests * dto.modes.length;

    const run = await this.repository.createRunWithModes({
      totalRequestsPerMode: dto.totalRequests,
      concurrency,
      fixedThreshold,
      model: dto.model?.trim() || null,
      modes: dto.modes,
      totalPlannedRequests,
      clearCacheBeforeEachMode,
      ensureKbIngested,
      maxLlmRpm,
      runInvalidationTest,
      triggeredBy,
    });

    this.runner.launch(run, authCookie, requestOrigin);
    return run;
  }

  async listRuns(): Promise<BenchmarkRunSummaryDto[]> {
    return this.repository.listRunSummaries();
  }

  async getRun(runId: string): Promise<BenchmarkRunDetailDto> {
    const run = await this.repository.findRunDetailById(runId);
    if (!run) {
      throw new NotFoundException(`Benchmark run ${runId} not found`);
    }
    return run;
  }

  streamRun(runId: string): Observable<BenchmarkStreamEventDto> {
    return from(this.getRun(runId)).pipe(
      switchMap((run) => {
        const isTerminal =
          run.status === BenchmarkRunStatus.COMPLETED ||
          run.status === BenchmarkRunStatus.FAILED ||
          run.status === BenchmarkRunStatus.CANCELLED;
        if (isTerminal) {
          return of<BenchmarkStreamEventDto>({ type: 'done', run });
        }
        return concat(
          of<BenchmarkStreamEventDto>({ type: 'snapshot', run }),
          this.runner.subscribeToRun(runId),
        );
      }),
    );
  }

  async cancelRun(runId: string): Promise<BenchmarkRunDetailDto> {
    const run = await this.getRun(runId);
    if (run.status !== BenchmarkRunStatus.QUEUED && run.status !== BenchmarkRunStatus.RUNNING) {
      throw new ConflictException(`Benchmark run ${runId} is already ${run.status}`);
    }

    const cancelledInMemory = this.runner.cancel(runId);
    if (!cancelledInMemory) {
      await this.repository.updateRun(runId, {
        status: BenchmarkRunStatus.CANCELLED,
        currentMode: null,
        finishedAt: new Date(),
      });
    }

    return this.getRun(runId);
  }

  async deleteRun(runId: string): Promise<DeleteBenchmarkRunResponseDto> {
    const run = await this.getRun(runId);
    if (run.status === BenchmarkRunStatus.QUEUED || run.status === BenchmarkRunStatus.RUNNING) {
      throw new ConflictException('Cannot delete an active benchmark run; cancel it first');
    }

    await this.repository.deleteRun(runId);
    return { id: runId, deleted: true };
  }

  async deleteAllRuns(): Promise<DeleteAllBenchmarkRunsResponseDto> {
    if (await this.repository.hasActiveRun()) {
      throw new ConflictException('Cannot reset benchmarks while a run is active; cancel it first');
    }

    const deletedCount = await this.repository.deleteAllRuns();
    return { deletedCount, deleted: true };
  }
}
