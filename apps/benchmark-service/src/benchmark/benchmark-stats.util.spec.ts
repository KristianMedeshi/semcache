import { CacheHitStatus, ChatMessageRole, QueryCategory } from '@semcache/shared-types';
import {
  BASELINE_TOKENS_PER_REQ,
  type BenchmarkDatasetRecord,
  BenchmarkModeAccumulator,
  computeLatencyStats,
  computePercentile,
  evaluateHypotheses,
  selectDeterministicSubset,
} from './benchmark-stats.util';

const sampleDataset: BenchmarkDatasetRecord[] = [
  {
    id: 'b-1',
    query: 'What is my billing cycle?',
    category: QueryCategory.BILLING,
    intent: 'billing_cycle',
    type: 'base',
    expected_source_id: 'kb-billing-01',
  },
  {
    id: 'b-2',
    query: 'How do I reset my router?',
    category: QueryCategory.TECHNICAL_SUPPORT,
    intent: 'router_reset',
    type: 'base',
    expected_source_id: 'kb-tech-01',
  },
  {
    id: 'p-1',
    query: 'When does my monthly invoice period start?',
    category: QueryCategory.BILLING,
    intent: 'billing_cycle',
    type: 'paraphrase',
    expected_source_id: 'kb-billing-01',
  },
  {
    id: 'p-2',
    query: 'Steps to reboot my Wi-Fi router?',
    category: QueryCategory.TECHNICAL_SUPPORT,
    intent: 'router_reset',
    type: 'paraphrase',
    expected_source_id: 'kb-tech-01',
  },
  {
    id: 'hn-1',
    query: 'How do I cancel my mobile contract?',
    category: QueryCategory.ACCOUNT_MANAGEMENT,
    intent: 'contract_cancel',
    type: 'hard_negative',
    expected_source_id: 'kb-contract-01',
  },
];

describe('benchmark-stats.util', () => {
  it('computes interpolated percentiles and latency summary', () => {
    expect(computePercentile([], 50)).toBe(0);
    expect(computePercentile([42], 95)).toBe(42);
    expect(computeLatencyStats([100, 20, 40, 60, 80])).toEqual({
      min: 20,
      avg: 60,
      p50: 60,
      p95: 96,
      p99: 99.2,
      max: 100,
    });
  });

  it('selects deterministic subset ordering base queries before paraphrases and hard negatives', () => {
    const subset = selectDeterministicSubset(sampleDataset, 4);
    expect(subset).toHaveLength(4);
    expect(subset.slice(0, 2).map((r) => r.type)).toEqual(['base', 'base']);
    expect(subset[2].type).toBe('paraphrase');
    expect(subset[3].type).toBe('paraphrase');
  });

  it('accumulates cache hits, false hits, hard negatives, accuracy, and token savings', () => {
    const lookup = new Map(sampleDataset.map((item) => [item.query.trim(), item]));
    const accumulator = new BenchmarkModeAccumulator(lookup, {
      'doc-billing': 'kb-billing-01',
    });

    const baseDialog = {
      id: 'd-1',
      userId: 'u-1',
      title: 'Test',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    // 1. Base MISS (LLM call)
    accumulator.recordSuccess(sampleDataset[0], 200, {
      dialog: baseDialog,
      userMessage: {
        id: 'm-1',
        dialogId: 'd-1',
        role: ChatMessageRole.USER,
        content: sampleDataset[0].query,
        model: null,
        latencyMs: null,
        usage: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      assistantMessage: {
        id: 'm-2',
        dialogId: 'd-1',
        role: ChatMessageRole.ASSISTANT,
        content: 'Monthly cycle starts on the 1st.',
        model: 'test-model',
        latencyMs: 200,
        usage: { promptTokens: 300, completionTokens: 100, totalTokens: 400 },
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      cache: {
        status: CacheHitStatus.MISS,
        mode: 'adaptive' as never,
        cosineSimilarity: 0.2,
        adaptiveThreshold: 0.85,
        category: QueryCategory.BILLING,
      },
    });

    // 2. Paraphrase true HIT with matching source
    accumulator.recordSuccess(sampleDataset[2], 15, {
      dialog: baseDialog,
      userMessage: {
        id: 'm-3',
        dialogId: 'd-1',
        role: ChatMessageRole.USER,
        content: sampleDataset[2].query,
        model: null,
        latencyMs: null,
        usage: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      assistantMessage: {
        id: 'm-4',
        dialogId: 'd-1',
        role: ChatMessageRole.ASSISTANT,
        content: 'Monthly cycle starts on the 1st.',
        model: 'test-model',
        latencyMs: 15,
        usage: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      cache: {
        status: CacheHitStatus.HIT,
        mode: 'adaptive' as never,
        matchedQuery: sampleDataset[0].query,
        cosineSimilarity: 0.94,
        adaptiveThreshold: 0.85,
        category: QueryCategory.BILLING,
        knowledgeSourceIds: ['doc-billing'],
      },
    });

    // 3. Hard-negative false HIT
    accumulator.recordSuccess(sampleDataset[4], 18, {
      dialog: baseDialog,
      userMessage: {
        id: 'm-5',
        dialogId: 'd-1',
        role: ChatMessageRole.USER,
        content: sampleDataset[4].query,
        model: null,
        latencyMs: null,
        usage: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      assistantMessage: {
        id: 'm-6',
        dialogId: 'd-1',
        role: ChatMessageRole.ASSISTANT,
        content: 'Monthly cycle starts on the 1st.',
        model: 'test-model',
        latencyMs: 18,
        usage: null,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      cache: {
        status: CacheHitStatus.HIT,
        mode: 'adaptive' as never,
        matchedQuery: sampleDataset[0].query,
        cosineSimilarity: 0.86,
        adaptiveThreshold: 0.85,
        category: QueryCategory.ACCOUNT_MANAGEMENT,
        knowledgeSourceIds: ['doc-billing'],
      },
    });

    const summary = accumulator.finalize(1000);
    expect(summary.completedRequests).toBe(3);
    expect(summary.failedRequests).toBe(0);
    expect(summary.cacheHitRate).toBeCloseTo(2 / 3, 3);
    expect(summary.cacheFalseHitRate).toBe(0.5);
    expect(summary.hardNegativeFalseHitRate).toBe(1);
    expect(summary.paraphraseHitRate).toBe(1);
    expect(summary.cacheSourceLinkageRate).toBe(0.5);
    expect(summary.responseAccuracy).toBeCloseTo(2 / 3, 3);
    expect(summary.tokensConsumed).toBe(400);
    expect(summary.tokensSaved).toBe(800);
  });

  it('evaluates thesis hypotheses across completed mode results', () => {
    const baseMode = {
      id: 'm',
      runId: 'r',
      status: 'completed' as never,
      totalRequests: 100,
      completedRequests: 100,
      failedRequests: 0,
      durationMs: 1000,
      rps: 100,
      errorRate: 0,
      latencyMs: { min: 1, avg: 10, p50: 10, p95: 20, p99: 30, max: 40 },
      hardNegativeFalseHitRate: 0,
      paraphraseHitRate: 0.9,
      cacheSourceLinkageRate: 1,
      responseAccuracy: 0.98,
      tokensSaved: 0,
      estimatedCostSavedUsd: 0,
      prometheusMetrics: null,
      dbStats: null,
      grafanaUrl: null,
      errorMessage: null,
      startedAt: null,
      finishedAt: null,
    };

    const validation = evaluateHypotheses([
      {
        ...baseMode,
        mode: 'disabled' as never,
        cacheHitRate: 0,
        cacheFalseHitRate: 0,
        tokensConsumed: 100_000,
        estimatedCostUsd: 1.0,
      },
      {
        ...baseMode,
        mode: 'fixed' as never,
        cacheHitRate: 0.4,
        cacheFalseHitRate: 0.1,
        tokensConsumed: 60_000,
        estimatedCostUsd: 0.6,
      },
      {
        ...baseMode,
        mode: 'adaptive' as never,
        cacheHitRate: 0.55,
        cacheFalseHitRate: 0.03,
        tokensConsumed: 45_000,
        estimatedCostUsd: 0.45,
      },
    ]);

    expect(validation?.allPassed).toBe(true);
    expect(validation?.adaptiveHitRateGeFixed.passed).toBe(true);
    expect(validation?.falseHitRateReduced2x.passed).toBe(true);
    expect(validation?.costReduced40Percent.passed).toBe(true);
  });
});
