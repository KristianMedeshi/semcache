import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type {
  BenchmarkDbStatsSnapshotDto,
  BenchmarkInvalidationTestResultDto,
  BenchmarkModeResultDto,
  BenchmarkRunDetailDto,
  BenchmarkStreamEventDto,
  SemanticCacheSettingsResponseDto,
  SendMessageResponseDto,
} from '@semcache/shared-dtos';
import {
  BenchmarkModeStatus,
  BenchmarkRunStatus,
  CacheHitStatus,
  CacheMode,
  QueryCategory,
} from '@semcache/shared-types';
import { type Observable, Subject } from 'rxjs';
import type { BenchmarkEnv } from '../config/benchmark.env';
import {
  BenchmarkGatewayHttpClient,
  GatewayHttpError,
  type GatewayRequestAuth,
} from './benchmark-gateway-http.client';
import { BenchmarkRepository } from './benchmark.repository';
import {
  BenchmarkModeAccumulator,
  type BenchmarkDatasetRecord,
  selectDeterministicSubset,
} from './benchmark-stats.util';
import { DatasetLoaderService } from './dataset-loader.service';
import { LlmRpmLimiter, abortableSleep } from './llm-rate-limiter.util';
import { PrometheusClientService } from './prometheus-client.service';

const MAX_429_RETRIES = 3;
const RETRY_429_BACKOFFS_MS = [2_000, 5_000, 10_000] as const;

function findWorkspaceRoot(startDir: string): string | null {
  let currentDir = resolve(startDir);
  while (true) {
    if (existsSync(join(currentDir, 'pnpm-workspace.yaml'))) {
      return currentDir;
    }
    const parent = dirname(currentDir);
    if (parent === currentDir) {
      return null;
    }
    currentDir = parent;
  }
}

function isRateLimitError(error: unknown): boolean {
  if (error instanceof GatewayHttpError && error.statusCode === 429) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /\b429\b|rate limit/i.test(message);
}

function formatExportTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

@Injectable()
export class BenchmarkRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BenchmarkRunnerService.name);
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly activePromises = new Map<string, Promise<void>>();
  private readonly runStreams = new Map<string, Subject<BenchmarkStreamEventDto>>();

  constructor(
    private readonly repository: BenchmarkRepository,
    private readonly datasetLoader: DatasetLoaderService,
    private readonly gatewayClient: BenchmarkGatewayHttpClient,
    private readonly prometheusClient: PrometheusClientService,
    private readonly config: ConfigService<BenchmarkEnv, true>,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      const recovered = await this.repository.markInterruptedRunsFailed();
      if (recovered > 0) {
        this.logger.warn(`Marked ${recovered} interrupted benchmark run(s) as failed on startup`);
      }
    } catch (error) {
      this.logger.warn(
        `Unable to check interrupted benchmark runs on startup: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  onModuleDestroy(): void {
    for (const controller of this.activeControllers.values()) {
      controller.abort();
    }
    for (const subject of this.runStreams.values()) {
      subject.complete();
    }
    this.runStreams.clear();
  }

  subscribeToRun(runId: string): Observable<BenchmarkStreamEventDto> {
    return this.getOrCreateStream(runId).asObservable();
  }

  private getOrCreateStream(runId: string): Subject<BenchmarkStreamEventDto> {
    let subject = this.runStreams.get(runId);
    if (!subject) {
      subject = new Subject<BenchmarkStreamEventDto>();
      this.runStreams.set(runId, subject);
    }
    return subject;
  }

  private async emitRunSnapshot(runId: string, terminal = false): Promise<void> {
    const subject = this.runStreams.get(runId);
    if (!subject && !terminal) {
      return;
    }
    const detail = await this.repository.findRunDetailById(runId).catch(() => null);
    if (detail) {
      const target = subject ?? this.getOrCreateStream(runId);
      target.next({ type: terminal ? 'done' : 'snapshot', run: detail });
    }
    if (terminal && subject) {
      subject.complete();
      this.runStreams.delete(runId);
    }
  }

  launch(run: BenchmarkRunDetailDto, authCookie?: string, requestOrigin?: string): void {
    const controller = new AbortController();
    this.activeControllers.set(run.id, controller);

    const promise = this.executeRun(
      run,
      { cookie: authCookie, origin: requestOrigin },
      controller.signal,
    )
      .catch((error: unknown) => {
        this.logger.error(
          `Unexpected benchmark runner error for ${run.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      })
      .finally(() => {
        this.activeControllers.delete(run.id);
        this.activePromises.delete(run.id);
      });

    this.activePromises.set(run.id, promise);
  }

  cancel(runId: string): boolean {
    const controller = this.activeControllers.get(runId);
    if (!controller) {
      return false;
    }
    controller.abort();
    return true;
  }

  async waitForRun(runId: string): Promise<void> {
    const promise = this.activePromises.get(runId);
    if (promise) {
      await promise;
    }
  }

  private async executeRun(
    run: BenchmarkRunDetailDto,
    auth: GatewayRequestAuth,
    signal: AbortSignal,
  ): Promise<void> {
    const runStartedAt = new Date();
    await this.repository.updateRun(run.id, {
      status: BenchmarkRunStatus.RUNNING,
      startedAt: runStartedAt,
    });
    await this.emitRunSnapshot(run.id);

    let originalSettings: SemanticCacheSettingsResponseDto | null = null;
    try {
      originalSettings = await this.gatewayClient.getCacheSettings(auth).catch(() => null);

      if (run.ensureKbIngested && !signal.aborted) {
        await this.ensureKnowledgeBaseIngested(auth);
      }

      const docIdToSourceId = await this.buildDocSourceMap(auth);
      const dataset = this.datasetLoader.getDataset();
      const queryLookup = this.datasetLoader.getQueryLookupMap();
      const workload = selectDeterministicSubset(dataset, run.totalRequestsPerMode);
      const limiter = new LlmRpmLimiter(run.maxLlmRpm);

      let cumulativeCompleted = 0;
      let baselineTokens: { prompt: number; completion: number } | null = null;

      for (const modeResult of run.modeResults) {
        if (signal.aborted) {
          await this.repository.updateModeResult(modeResult.id, {
            status: BenchmarkModeStatus.CANCELLED,
            finishedAt: new Date(),
          });
          continue;
        }

        const modeOutcome = await this.executeSingleMode(
          run,
          modeResult,
          workload,
          queryLookup,
          docIdToSourceId,
          cumulativeCompleted,
          limiter,
          baselineTokens,
          auth,
          signal,
        );
        cumulativeCompleted += modeOutcome.completedRequests;
        if (modeResult.mode === CacheMode.DISABLED && modeOutcome.averageLlmTokens) {
          baselineTokens = modeOutcome.averageLlmTokens;
        }
      }

      let invalidationResult: BenchmarkInvalidationTestResultDto | null = null;
      if (run.runInvalidationTest && !signal.aborted) {
        invalidationResult = await this.executeInvalidationVerification(
          run.id,
          run.model,
          auth,
          signal,
        );
      }

      const runFinishedAt = new Date();
      const finalStatus = signal.aborted
        ? BenchmarkRunStatus.CANCELLED
        : BenchmarkRunStatus.COMPLETED;

      await this.repository.updateRun(run.id, {
        status: finalStatus,
        currentMode: null,
        completedRequests: cumulativeCompleted,
        ...(invalidationResult ? { invalidationResult } : {}),
        finishedAt: runFinishedAt,
        grafanaUrl: this.prometheusClient.buildGrafanaUrl(runStartedAt, runFinishedAt),
      });
      await this.emitRunSnapshot(run.id, true);
      await this.exportRunResultFile(run.id, runFinishedAt);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Benchmark run ${run.id} failed: ${message}`);
      const runFinishedAt = new Date();
      await this.repository.updateRun(run.id, {
        status: signal.aborted ? BenchmarkRunStatus.CANCELLED : BenchmarkRunStatus.FAILED,
        currentMode: null,
        errorMessage: message,
        finishedAt: runFinishedAt,
        grafanaUrl: this.prometheusClient.buildGrafanaUrl(runStartedAt, runFinishedAt),
      });
      await this.emitRunSnapshot(run.id, true);
    } finally {
      if (originalSettings) {
        await this.gatewayClient
          .updateCacheSettings(
            {
              mode: originalSettings.mode,
              fixedThreshold: originalSettings.fixedThreshold,
            },
            auth,
          )
          .catch((restoreErr: unknown) => {
            this.logger.warn(
              `Failed to restore original cache settings after run ${run.id}: ${
                restoreErr instanceof Error ? restoreErr.message : String(restoreErr)
              }`,
            );
          });
      }
    }
  }

  private async executeSingleMode(
    run: BenchmarkRunDetailDto,
    modeResult: BenchmarkModeResultDto,
    workload: readonly BenchmarkDatasetRecord[],
    queryLookup: ReadonlyMap<string, BenchmarkDatasetRecord>,
    docIdToSourceId: Readonly<Record<string, string>>,
    baseCompletedOffset: number,
    limiter: LlmRpmLimiter,
    baselineTokens: { prompt: number; completion: number } | null,
    auth: GatewayRequestAuth,
    signal: AbortSignal,
  ): Promise<{
    completedRequests: number;
    averageLlmTokens: { prompt: number; completion: number } | null;
  }> {
    const modeStartedAt = new Date();
    const modeStartPerf = performance.now();

    await this.repository.updateRun(run.id, {
      currentMode: modeResult.mode,
    });
    await this.repository.updateModeResult(modeResult.id, {
      status: BenchmarkModeStatus.RUNNING,
      startedAt: modeStartedAt,
    });
    await this.emitRunSnapshot(run.id);

    try {
      await this.gatewayClient.updateCacheSettings(
        {
          mode: modeResult.mode,
          fixedThreshold: run.fixedThreshold,
        },
        auth,
      );

      if (run.clearCacheBeforeEachMode) {
        await this.gatewayClient.clearCache(auth);
      }

      const accumulator = new BenchmarkModeAccumulator(
        queryLookup,
        docIdToSourceId,
        baselineTokens,
      );
      const flushInterval = workload.length <= 20 ? 1 : workload.length <= 200 ? 5 : 20;
      const warmupItems = workload.filter((r) => r.type === 'base');
      const evalItems = workload.filter((r) => r.type !== 'base');

      const workerCount = Math.max(1, Math.min(run.concurrency, workload.length));
      const workerDialogs = await Promise.all(
        Array.from({ length: workerCount }, (_, vuIndex) =>
          signal.aborted
            ? Promise.resolve(null)
            : this.gatewayClient.createDialog(
                `[Benchmark] ${modeResult.mode} VU ${vuIndex + 1}`,
                auth,
              ),
        ),
      );

      let flushInFlight: Promise<void> = Promise.resolve();
      const scheduleFlush = (completedNow: number, force = false) => {
        if (!force && completedNow % flushInterval !== 0 && completedNow !== workload.length) {
          return;
        }
        flushInFlight = flushInFlight
          .then(async () => {
            await this.repository.updateModeResult(modeResult.id, {
              completedRequests: completedNow,
              failedRequests: accumulator.getFailedCount(),
            });
            await this.repository.updateRun(run.id, {
              completedRequests: baseCompletedOffset + completedNow,
            });
            await this.emitRunSnapshot(run.id);
          })
          .catch(() => undefined);
      };

      const runPhase = async (items: readonly BenchmarkDatasetRecord[]) => {
        if (items.length === 0 || signal.aborted) {
          return;
        }
        let cursor = 0;
        const workers = Array.from({ length: workerCount }, async (_, vuIndex) => {
          const dialog = workerDialogs[vuIndex];
          if (!dialog || signal.aborted) {
            return;
          }

          while (!signal.aborted) {
            const itemIndex = cursor;
            cursor += 1;
            if (itemIndex >= items.length) {
              break;
            }
            const item = items[itemIndex] as BenchmarkDatasetRecord;
            await this.executeBenchmarkItem(
              run,
              modeResult,
              dialog.id,
              vuIndex,
              item,
              limiter,
              accumulator,
              auth,
              signal,
            );
            scheduleFlush(accumulator.getCompletedCount());
          }
        });
        await Promise.all(workers);
      };

      // Phase 1: complete all base queries before evaluating paraphrases/hard-negatives
      await runPhase(warmupItems);
      // Phase 2: evaluate semantic paraphrases & hard negatives against the warmed cache
      await runPhase(evalItems);
      await flushInFlight;

      const modeFinishedAt = new Date();
      const durationMs = performance.now() - modeStartPerf;
      const metrics = accumulator.finalize(durationMs);

      const [prometheusMetrics, dbStats] = await Promise.all([
        this.prometheusClient.collectModeSnapshot(
          metrics.durationMs / 1000,
          modeResult.mode,
          signal,
        ),
        this.collectDbStatsSnapshot(auth),
      ]);

      await this.repository.updateModeResult(modeResult.id, {
        status: signal.aborted ? BenchmarkModeStatus.CANCELLED : BenchmarkModeStatus.COMPLETED,
        ...metrics,
        prometheusMetrics,
        dbStats,
        grafanaUrl: this.prometheusClient.buildGrafanaUrl(modeStartedAt, modeFinishedAt),
        finishedAt: modeFinishedAt,
      });
      await this.emitRunSnapshot(run.id);

      return {
        completedRequests: metrics.completedRequests,
        averageLlmTokens: accumulator.getAverageLlmTokens(),
      };
    } catch (error) {
      const modeFinishedAt = new Date();
      const message = error instanceof Error ? error.message : String(error);
      await this.repository.updateModeResult(modeResult.id, {
        status: signal.aborted ? BenchmarkModeStatus.CANCELLED : BenchmarkModeStatus.FAILED,
        errorMessage: message,
        grafanaUrl: this.prometheusClient.buildGrafanaUrl(modeStartedAt, modeFinishedAt),
        finishedAt: modeFinishedAt,
      });
      throw error;
    }
  }

  private async executeBenchmarkItem(
    run: BenchmarkRunDetailDto,
    modeResult: BenchmarkModeResultDto,
    dialogId: string,
    vuIndex: number,
    item: BenchmarkDatasetRecord,
    limiter: LlmRpmLimiter,
    accumulator: BenchmarkModeAccumulator,
    auth: GatewayRequestAuth,
    signal: AbortSignal,
  ): Promise<void> {
    for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt += 1) {
      if (signal.aborted) {
        return;
      }

      const slot = await limiter.acquire(signal);
      const reqStart = performance.now();
      try {
        const response: SendMessageResponseDto = await this.gatewayClient.sendDialogMessage(
          dialogId,
          {
            content: item.query,
            category: item.category,
            cacheMode: modeResult.mode,
            parentMessageId: null,
            ...(modeResult.mode === CacheMode.FIXED
              ? { fixedThresholdOverride: run.fixedThreshold }
              : {}),
            ...(run.model ? { model: run.model } : {}),
          },
          auth,
          signal,
        );
        const durationMs = performance.now() - reqStart;
        if (response.cache?.status === CacheHitStatus.HIT) {
          limiter.refund(slot);
        }

        accumulator.recordSuccess(item, durationMs, response);
        this.logger.log(
          JSON.stringify({
            event: 'benchmark.query.response',
            runId: run.id,
            mode: modeResult.mode,
            vu: vuIndex + 1,
            queryId: item.id,
            queryType: item.type,
            category: item.category,
            cacheStatus: response.cache?.status ?? null,
            cosineSimilarity: response.cache?.cosineSimilarity ?? null,
            adaptiveThreshold: response.cache?.adaptiveThreshold ?? null,
            model: response.assistantMessage?.model ?? null,
            latencyMs: Math.round(durationMs),
            promptTokens: response.assistantMessage?.usage?.promptTokens ?? 0,
            completionTokens: response.assistantMessage?.usage?.completionTokens ?? 0,
            totalTokens: response.assistantMessage?.usage?.totalTokens ?? 0,
            responseLength: response.assistantMessage?.content?.length ?? 0,
          }),
        );
        return;
      } catch (reqError) {
        if (signal.aborted) {
          return;
        }
        if (isRateLimitError(reqError) && attempt < MAX_429_RETRIES) {
          const baseBackoff = RETRY_429_BACKOFFS_MS[attempt] ?? 10_000;
          const jitter = Math.floor(Math.random() * 750);
          const waitMs = baseBackoff + jitter;
          limiter.pauseFor(waitMs);
          this.logger.warn(
            `Benchmark 429 rate-limit (${modeResult.mode}, ${item.id}), retrying attempt ${attempt + 1}/${MAX_429_RETRIES} after ${waitMs}ms`,
          );
          await abortableSleep(waitMs, signal).catch(() => undefined);
          continue;
        }
        this.logger.warn(
          `Benchmark request failed (${modeResult.mode}, ${item.id}): ${
            reqError instanceof Error ? reqError.message : String(reqError)
          }`,
        );
        accumulator.recordFailure(performance.now() - reqStart);
        return;
      }
    }
  }

  private async executeInvalidationVerification(
    runId: string,
    model: string | null,
    auth: GatewayRequestAuth,
    signal: AbortSignal,
  ): Promise<BenchmarkInvalidationTestResultDto> {
    const startedAt = performance.now();
    const shortId = runId.slice(0, 8);
    const probeTitle = `[Benchmark Invalidation Probe ${shortId}]`;
    const probeQuery = `What is the verification code in ${probeTitle}?`;
    let documentId: string | null = null;
    let initialStatus: CacheHitStatus | null = null;
    let warmHitStatus: CacheHitStatus | null = null;
    let postUpdateStatus: CacheHitStatus | null = null;

    try {
      const uploaded = await this.gatewayClient.uploadKnowledgeDocument(
        {
          title: probeTitle,
          category: QueryCategory.PRODUCT_INQUIRY,
          content: `${probeTitle}: Current verification code is PROBE-V1-${shortId}.`,
          metadata: { source_id: `kb-probe-${shortId}`, benchmarkProbe: true },
        },
        auth,
      );
      documentId = uploaded.id;

      await this.gatewayClient.updateCacheSettings({ mode: CacheMode.ADAPTIVE }, auth);
      const dialog = await this.gatewayClient.createDialog(
        `[Benchmark] Invalidation Probe ${shortId}`,
        auth,
      );

      const first = await this.gatewayClient.sendDialogMessage(
        dialog.id,
        {
          content: probeQuery,
          category: QueryCategory.PRODUCT_INQUIRY,
          cacheMode: CacheMode.ADAPTIVE,
          parentMessageId: null,
          ...(model ? { model } : {}),
        },
        auth,
        signal,
      );
      initialStatus = first.cache?.status ?? null;

      const second = await this.gatewayClient.sendDialogMessage(
        dialog.id,
        {
          content: probeQuery,
          category: QueryCategory.PRODUCT_INQUIRY,
          cacheMode: CacheMode.ADAPTIVE,
          parentMessageId: null,
          ...(model ? { model } : {}),
        },
        auth,
        signal,
      );
      warmHitStatus = second.cache?.status ?? null;

      await this.gatewayClient.reprocessKnowledgeDocument(
        documentId,
        {
          content: `${probeTitle}: Updated verification code is PROBE-V2-${shortId}.`,
        },
        auth,
      );

      const third = await this.gatewayClient.sendDialogMessage(
        dialog.id,
        {
          content: probeQuery,
          category: QueryCategory.PRODUCT_INQUIRY,
          cacheMode: CacheMode.ADAPTIVE,
          parentMessageId: null,
          ...(model ? { model } : {}),
        },
        auth,
        signal,
      );
      postUpdateStatus = third.cache?.status ?? null;

      const invalidated =
        initialStatus === CacheHitStatus.MISS &&
        warmHitStatus === CacheHitStatus.HIT &&
        postUpdateStatus === CacheHitStatus.MISS;

      return {
        passed: invalidated,
        documentId,
        initialStatus,
        warmHitStatus,
        postUpdateStatus,
        invalidated,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        errorMessage: invalidated
          ? null
          : `Expected MISS -> HIT -> MISS, got ${initialStatus} -> ${warmHitStatus} -> ${postUpdateStatus}`,
      };
    } catch (error) {
      return {
        passed: false,
        documentId,
        initialStatus,
        warmHitStatus,
        postUpdateStatus,
        invalidated: false,
        durationMs: Math.max(1, Math.round(performance.now() - startedAt)),
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    } finally {
      if (documentId) {
        await this.gatewayClient.deleteKnowledgeDocument(documentId, auth).catch(() => undefined);
      }
    }
  }

  private async exportRunResultFile(runId: string, finishedAt: Date): Promise<void> {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    try {
      const detail = await this.repository.findRunDetailById(runId);
      if (!detail) {
        return;
      }
      const configuredDir = this.config.get('BENCHMARK_RESULTS_DIR')?.trim();
      const workspaceRoot = findWorkspaceRoot(process.cwd());
      const resultsDir =
        configuredDir ||
        (workspaceRoot ? join(workspaceRoot, 'results') : resolve(process.cwd(), 'results'));
      mkdirSync(resultsDir, { recursive: true });
      const fileName = `benchmark-${formatExportTimestamp(finishedAt)}-${runId.slice(0, 8)}.json`;
      writeFileSync(join(resultsDir, fileName), JSON.stringify(detail, null, 2), 'utf8');
      this.logger.log(`Exported benchmark results to ${join(resultsDir, fileName)}`);
    } catch (error) {
      this.logger.warn(
        `Failed to export benchmark result file for ${runId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async ensureKnowledgeBaseIngested(auth: GatewayRequestAuth): Promise<void> {
    const result = await this.gatewayClient.seedTelecomKnowledgeBase(auth);
    this.logger.log(
      `Telecom KB seed verified: ${result.ingestedCount} ingested, ${result.skippedCount} skipped (total ${result.totalDocuments})`,
    );
  }

  private async buildDocSourceMap(auth: GatewayRequestAuth): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    try {
      const docs = await this.gatewayClient.listKnowledgeDocuments(auth);
      for (const doc of docs) {
        const sid = doc.metadata?.source_id;
        if (typeof sid === 'string') {
          map[doc.id] = sid;
        }
      }
    } catch {
      return map;
    }
    return map;
  }

  private async collectDbStatsSnapshot(
    auth: GatewayRequestAuth,
  ): Promise<BenchmarkDbStatsSnapshotDto | null> {
    try {
      const [cacheStats, dialogStats] = await Promise.all([
        this.gatewayClient.getCacheStats(auth),
        this.gatewayClient.getDialogStats(auth).catch(() => null),
      ]);
      return {
        cacheEntries: cacheStats.totalEntries,
        cacheTotalHits: cacheStats.totalHits,
        totalDialogs: dialogStats?.totalDialogs ?? null,
        totalMessages: dialogStats?.totalMessages ?? null,
      };
    } catch {
      return null;
    }
  }
}
