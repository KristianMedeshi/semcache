import { createValidatedConfigService } from '@semcache/shared-config';
import { benchmarkEnvSchema } from '../config/benchmark.env';
import { Logger } from '@nestjs/common';
import {
  BenchmarkModeStatus,
  BenchmarkRunStatus,
  CacheHitStatus,
  CacheMode,
  ChatMessageRole,
  QueryCategory,
} from '@semcache/shared-types';
import { BenchmarkRunnerService } from './benchmark-runner.service';
import type { BenchmarkDatasetRecord } from './benchmark-stats.util';

describe('BenchmarkRunnerService', () => {
  it('executes selected modes, updates progress, collects snapshots, and restores cache settings', async () => {
    const dataset: BenchmarkDatasetRecord[] = [
      {
        id: 'q-1',
        query: 'How much is Fiber 1Gbps?',
        category: QueryCategory.PRODUCT_INQUIRY,
        intent: 'tariff_price',
        type: 'base',
        expected_source_id: 'kb-tariff-01',
      },
      {
        id: 'q-2',
        query: 'What does Fiber 1Gbps cost?',
        category: QueryCategory.PRODUCT_INQUIRY,
        intent: 'tariff_price',
        type: 'paraphrase',
        expected_source_id: 'kb-tariff-01',
      },
    ];

    const repository = {
      markInterruptedRunsFailed: jest.fn().mockResolvedValue(0),
      findRunDetailById: jest.fn().mockResolvedValue(null),
      updateRun: jest.fn().mockResolvedValue(undefined),
      updateModeResult: jest.fn().mockResolvedValue(undefined),
    };

    const datasetLoader = {
      getDataset: jest.fn().mockReturnValue(dataset),
      getQueryLookupMap: jest.fn().mockReturnValue(new Map(dataset.map((d) => [d.query, d]))),
    };

    const gatewayClient = {
      getCacheSettings: jest.fn().mockResolvedValue({
        id: 'default',
        mode: CacheMode.ADAPTIVE,
        fixedThreshold: 0.9,
      }),
      updateCacheSettings: jest.fn().mockResolvedValue({}),
      clearCache: jest.fn().mockResolvedValue({ invalidatedCount: 0, scope: 'all' }),
      listKnowledgeDocuments: jest.fn().mockResolvedValue([]),
      createDialog: jest.fn().mockResolvedValue({ id: 'dialog-1' }),
      sendDialogMessage: jest.fn().mockImplementation(async (_dialogId, dto) => ({
        dialog: { id: 'dialog-1', userId: 'u-1', title: 'Bench', createdAt: '', updatedAt: '' },
        userMessage: {
          id: 'u-msg',
          dialogId: 'dialog-1',
          role: ChatMessageRole.USER,
          content: dto.content,
          model: null,
          latencyMs: null,
          usage: null,
          createdAt: '',
        },
        assistantMessage: {
          id: 'a-msg',
          dialogId: 'dialog-1',
          role: ChatMessageRole.ASSISTANT,
          content: '€49/month',
          model: 'mock-model',
          latencyMs: 12,
          usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
          createdAt: '',
        },
        cache: {
          status: dto.cacheMode === CacheMode.DISABLED ? CacheHitStatus.BYPASS : CacheHitStatus.HIT,
          mode: dto.cacheMode,
          matchedQuery: dataset[0].query,
          cosineSimilarity: 0.96,
          adaptiveThreshold: 0.85,
          category: QueryCategory.PRODUCT_INQUIRY,
        },
      })),
      getCacheStats: jest.fn().mockResolvedValue({
        mode: CacheMode.ADAPTIVE,
        totalEntries: 1,
        totalHits: 1,
        byCategory: [],
      }),
      getDialogStats: jest.fn().mockResolvedValue({
        totalDialogs: 2,
        totalMessages: 8,
      }),
    };

    const prometheusClient = {
      buildGrafanaUrl: jest.fn().mockReturnValue('http://localhost:3100/d/semcache-overview'),
      collectModeSnapshot: jest.fn().mockResolvedValue({
        httpRequestsTotal: 2,
        cacheHitsTotal: 1,
        cacheMissesTotal: 0,
        cacheBypassesTotal: 1,
        llmTokensTotal: 70,
        gatewayP95LatencyMs: 25,
        collectedAt: '2026-01-01T00:00:00.000Z',
      }),
    };

    const runner = new BenchmarkRunnerService(
      repository as never,
      datasetLoader as never,
      gatewayClient as never,
      prometheusClient as never,
      createValidatedConfigService(benchmarkEnvSchema, { loadEnvFiles: false }),
    );

    const run = {
      id: 'run-1',
      status: BenchmarkRunStatus.QUEUED,
      totalRequestsPerMode: 2,
      concurrency: 1,
      fixedThreshold: 0.9,
      cacheSettings: null,
      model: null,
      modes: [CacheMode.DISABLED, CacheMode.ADAPTIVE],
      currentMode: null,
      completedRequests: 0,
      totalPlannedRequests: 4,
      progressPercent: 0,
      clearCacheBeforeEachMode: true,
      ensureKbIngested: false,
      maxLlmRpm: 900,
      runInvalidationTest: false,
      invalidationResult: null,
      triggeredBy: 'admin-1',
      grafanaUrl: null,
      errorMessage: null,
      startedAt: null,
      finishedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      hypothesisValidation: null,
      modeResults: [
        {
          id: 'mode-1',
          runId: 'run-1',
          mode: CacheMode.DISABLED,
          status: BenchmarkModeStatus.PENDING,
          totalRequests: 2,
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
        },
        {
          id: 'mode-2',
          runId: 'run-1',
          mode: CacheMode.ADAPTIVE,
          status: BenchmarkModeStatus.PENDING,
          totalRequests: 2,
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
        },
      ],
    };

    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    runner.launch(run, 'semcache_sid=abc', 'http://localhost:5173');
    await runner.waitForRun('run-1');

    expect(logSpy).toHaveBeenCalledTimes(4);
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('"event":"benchmark.query.response"'),
    );
    logSpy.mockRestore();

    expect(gatewayClient.clearCache).toHaveBeenCalledTimes(2);
    expect(gatewayClient.sendDialogMessage).toHaveBeenCalledTimes(4);
    expect(repository.updateModeResult).toHaveBeenCalledWith(
      'mode-2',
      expect.objectContaining({
        status: BenchmarkModeStatus.COMPLETED,
        completedRequests: 2,
        cacheHitRate: 1,
      }),
    );
    expect(repository.updateRun).toHaveBeenCalledWith(
      'run-1',
      expect.objectContaining({
        status: BenchmarkRunStatus.COMPLETED,
        completedRequests: 4,
      }),
    );
    // Original settings restored in finally
    expect(gatewayClient.updateCacheSettings).toHaveBeenLastCalledWith(
      { mode: CacheMode.ADAPTIVE },
      expect.any(Object),
    );
  });

  it('executes live KB invalidation verification probe when runInvalidationTest is true', async () => {
    const repository = {
      markInterruptedRunsFailed: jest.fn().mockResolvedValue(0),
      findRunDetailById: jest.fn().mockResolvedValue(null),
      updateRun: jest.fn().mockResolvedValue(undefined),
      updateModeResult: jest.fn().mockResolvedValue(undefined),
    };
    const datasetLoader = {
      getDataset: jest.fn().mockReturnValue([]),
      getQueryLookupMap: jest.fn().mockReturnValue(new Map()),
    };
    const gatewayClient = {
      getCacheSettings: jest.fn().mockResolvedValue({
        id: 'default',
        mode: CacheMode.ADAPTIVE,
        fixedThreshold: 0.9,
      }),
      updateCacheSettings: jest.fn().mockResolvedValue({}),
      listKnowledgeDocuments: jest.fn().mockResolvedValue([]),
      uploadKnowledgeDocument: jest.fn().mockResolvedValue({ id: 'probe-doc-1' }),
      createDialog: jest.fn().mockResolvedValue({ id: 'probe-dialog-1' }),
      sendDialogMessage: jest
        .fn()
        .mockResolvedValueOnce({ cache: { status: CacheHitStatus.MISS } })
        .mockResolvedValueOnce({ cache: { status: CacheHitStatus.HIT } })
        .mockResolvedValueOnce({ cache: { status: CacheHitStatus.MISS } }),
      reprocessKnowledgeDocument: jest.fn().mockResolvedValue({ id: 'probe-doc-1' }),
      deleteKnowledgeDocument: jest.fn().mockResolvedValue({ id: 'probe-doc-1', deleted: true }),
    };
    const prometheusClient = {
      buildGrafanaUrl: jest.fn().mockReturnValue('http://localhost:3100/d/semcache-overview'),
    };

    const runner = new BenchmarkRunnerService(
      repository as never,
      datasetLoader as never,
      gatewayClient as never,
      prometheusClient as never,
      createValidatedConfigService(benchmarkEnvSchema, { loadEnvFiles: false }),
    );

    const run = {
      id: 'run-probe-1',
      status: BenchmarkRunStatus.QUEUED,
      totalRequestsPerMode: 0,
      concurrency: 1,
      fixedThreshold: 0.9,
      cacheSettings: null,
      model: null,
      modes: [],
      currentMode: null,
      completedRequests: 0,
      totalPlannedRequests: 0,
      progressPercent: 0,
      clearCacheBeforeEachMode: false,
      ensureKbIngested: false,
      maxLlmRpm: 900,
      runInvalidationTest: true,
      invalidationResult: null,
      triggeredBy: 'admin-1',
      grafanaUrl: null,
      errorMessage: null,
      startedAt: null,
      finishedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      modeResults: [],
      hypothesisValidation: null,
    };

    runner.launch(run, 'semcache_sid=abc', 'http://localhost:5173');
    await runner.waitForRun('run-probe-1');

    expect(gatewayClient.uploadKnowledgeDocument).toHaveBeenCalledTimes(1);
    expect(gatewayClient.reprocessKnowledgeDocument).toHaveBeenCalledWith(
      'probe-doc-1',
      expect.objectContaining({ content: expect.stringContaining('PROBE-V2-') }),
      expect.any(Object),
    );
    expect(gatewayClient.deleteKnowledgeDocument).toHaveBeenCalledWith(
      'probe-doc-1',
      expect.any(Object),
    );
    expect(repository.updateRun).toHaveBeenCalledWith(
      'run-probe-1',
      expect.objectContaining({
        status: BenchmarkRunStatus.COMPLETED,
        invalidationResult: expect.objectContaining({
          passed: true,
          invalidated: true,
          initialStatus: CacheHitStatus.MISS,
          warmHitStatus: CacheHitStatus.HIT,
          postUpdateStatus: CacheHitStatus.MISS,
        }),
      }),
    );
  });
});
