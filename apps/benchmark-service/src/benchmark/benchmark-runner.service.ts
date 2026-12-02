import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type {
  BenchmarkDbStatsSnapshotDto,
  BenchmarkModeResultDto,
  BenchmarkRunDetailDto,
  SemanticCacheSettingsResponseDto,
} from '@semcache/shared-dtos';
import {
  BenchmarkModeStatus,
  BenchmarkRunStatus,
  CacheMode,
  KnowledgeDocumentFormat,
  KnowledgeDocumentStatus,
} from '@semcache/shared-types';
import {
  BenchmarkGatewayHttpClient,
  type GatewayRequestAuth,
} from './benchmark-gateway-http.client';
import { BenchmarkRepository } from './benchmark.repository';
import {
  BenchmarkModeAccumulator,
  type BenchmarkDatasetRecord,
  selectDeterministicSubset,
} from './benchmark-stats.util';
import { DatasetLoaderService } from './dataset-loader.service';
import { PrometheusClientService } from './prometheus-client.service';

@Injectable()
export class BenchmarkRunnerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BenchmarkRunnerService.name);
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly activePromises = new Map<string, Promise<void>>();

  constructor(
    private readonly repository: BenchmarkRepository,
    private readonly datasetLoader: DatasetLoaderService,
    private readonly gatewayClient: BenchmarkGatewayHttpClient,
    private readonly prometheusClient: PrometheusClientService,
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
  }

  launch(run: BenchmarkRunDetailDto, authCookie?: string, requestOrigin?: string): void {
    const controller = new AbortController();
    this.activeControllers.set(run.id, controller);

    const promise = this.executeRun(run, { cookie: authCookie, origin: requestOrigin }, controller.signal)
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

      let cumulativeCompleted = 0;

      for (const modeResult of run.modeResults) {
        if (signal.aborted) {
          await this.repository.updateModeResult(modeResult.id, {
            status: BenchmarkModeStatus.CANCELLED,
            finishedAt: new Date(),
          });
          continue;
        }

        const completedForMode = await this.executeSingleMode(
          run,
          modeResult,
          workload,
          queryLookup,
          docIdToSourceId,
          cumulativeCompleted,
          auth,
          signal,
        );
        cumulativeCompleted += completedForMode;
      }

      const runFinishedAt = new Date();
      const finalStatus = signal.aborted
        ? BenchmarkRunStatus.CANCELLED
        : BenchmarkRunStatus.COMPLETED;

      await this.repository.updateRun(run.id, {
        status: finalStatus,
        currentMode: null,
        completedRequests: cumulativeCompleted,
        finishedAt: runFinishedAt,
        grafanaUrl: this.prometheusClient.buildGrafanaUrl(runStartedAt, runFinishedAt),
      });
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
    auth: GatewayRequestAuth,
    signal: AbortSignal,
  ): Promise<number> {
    const modeStartedAt = new Date();
    const modeStartPerf = performance.now();

    await this.repository.updateRun(run.id, {
      currentMode: modeResult.mode,
    });
    await this.repository.updateModeResult(modeResult.id, {
      status: BenchmarkModeStatus.RUNNING,
      startedAt: modeStartedAt,
    });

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

      const accumulator = new BenchmarkModeAccumulator(queryLookup, docIdToSourceId);
      const flushInterval = workload.length <= 20 ? 1 : 5;
      let cursor = 0;

      const workerCount = Math.max(1, Math.min(run.concurrency, workload.length));
      const workers = Array.from({ length: workerCount }, async (_, vuIndex) => {
        if (signal.aborted) {
          return;
        }
        const dialog = await this.gatewayClient.createDialog(
          `[Benchmark] ${modeResult.mode} VU ${vuIndex + 1}`,
          auth,
        );

        while (!signal.aborted) {
          const itemIndex = cursor;
          cursor += 1;
          if (itemIndex >= workload.length) {
            break;
          }
          const item = workload[itemIndex];
          const reqStart = performance.now();
          try {
            const response = await this.gatewayClient.sendDialogMessage(
              dialog.id,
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
            accumulator.recordSuccess(item, performance.now() - reqStart, response);
          } catch (reqError) {
            if (signal.aborted) {
              break;
            }
            this.logger.warn(
              `Benchmark request failed (${modeResult.mode}, ${item.id}): ${
                reqError instanceof Error ? reqError.message : String(reqError)
              }`,
            );
            accumulator.recordFailure(performance.now() - reqStart);
          }

          const completedNow = accumulator.getCompletedCount();
          if (completedNow % flushInterval === 0 || completedNow === workload.length) {
            await this.repository.updateModeResult(modeResult.id, {
              completedRequests: completedNow,
              failedRequests: accumulator.getFailedCount(),
            });
            await this.repository.updateRun(run.id, {
              completedRequests: baseCompletedOffset + completedNow,
            });
          }
        }
      });

      await Promise.all(workers);

      const modeFinishedAt = new Date();
      const durationMs = performance.now() - modeStartPerf;
      const metrics = accumulator.finalize(durationMs);

      const [prometheusMetrics, dbStats] = await Promise.all([
        this.prometheusClient.collectModeSnapshot(metrics.durationMs / 1000),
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

      return metrics.completedRequests;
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

  private async ensureKnowledgeBaseIngested(auth: GatewayRequestAuth): Promise<void> {
    const kbDocs = this.datasetLoader.parseTelecomKbDocuments();
    if (kbDocs.length === 0) {
      return;
    }

    const existingDocs = await this.gatewayClient.listKnowledgeDocuments(auth);
    const readySourceIds = new Set<string>();
    for (const doc of existingDocs) {
      const sid = doc.metadata?.source_id;
      if (
        typeof sid === 'string' &&
        doc.status === KnowledgeDocumentStatus.READY &&
        doc.chunkCount > 0
      ) {
        readySourceIds.add(sid);
      }
    }

    for (const doc of kbDocs) {
      if (readySourceIds.has(doc.sourceId)) {
        continue;
      }
      await this.gatewayClient.uploadKnowledgeDocument(
        {
          title: doc.title,
          fileName: doc.fileName,
          format: KnowledgeDocumentFormat.MARKDOWN,
          category: doc.category,
          content: doc.content,
          metadata: {
            source_id: doc.sourceId,
            loadtest: true,
          },
        },
        auth,
      );
    }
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
