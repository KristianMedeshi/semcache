import type {
  BenchmarkHypothesisCheckDto,
  BenchmarkHypothesisValidationDto,
  BenchmarkLatencyStatsDto,
  BenchmarkModeResultDto,
  SendMessageResponseDto,
} from '@semcache/shared-dtos';
import {
  BenchmarkModeStatus,
  CacheHitStatus,
  CacheMode,
  type QueryCategory,
} from '@semcache/shared-types';

export type BenchmarkQueryType = 'base' | 'paraphrase' | 'hard_negative';

export interface BenchmarkDatasetRecord {
  id: string;
  query: string;
  category: QueryCategory;
  intent: string;
  type: BenchmarkQueryType;
  expected_source_id: string;
}

export const BASELINE_TOKENS_PER_REQ = 480;
export const COST_PER_1M_PROMPT_TOKENS = 0.15;
export const COST_PER_1M_COMPLETION_TOKENS = 0.6;
export const PROMPT_TOKEN_SHARE = 0.65;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Computes a linear-interpolated percentile from a pre-sorted ascending array of numbers.
 */
export function computePercentile(sorted: readonly number[], percentile: number): number {
  if (sorted.length === 0) {
    return 0;
  }
  if (sorted.length === 1) {
    return sorted[0];
  }
  const index = (percentile / 100) * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) {
    return sorted[lower];
  }
  const weight = index - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

/**
 * Computes min, avg, p50, p95, p99, and max latency metrics in milliseconds.
 */
export function computeLatencyStats(latenciesMs: readonly number[]): BenchmarkLatencyStatsDto {
  if (latenciesMs.length === 0) {
    return { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }

  const sorted = [...latenciesMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);

  return {
    min: roundTo(sorted[0], 2),
    avg: roundTo(sum / sorted.length, 2),
    p50: roundTo(computePercentile(sorted, 50), 2),
    p95: roundTo(computePercentile(sorted, 95), 2),
    p99: roundTo(computePercentile(sorted, 99), 2),
    max: roundTo(sorted[sorted.length - 1], 2),
  };
}

/**
 * Estimates USD inference cost based on prompt and completion token counts.
 */
export function computeCostUsd(promptTokens: number, completionTokens: number): number {
  return (
    (promptTokens / 1_000_000) * COST_PER_1M_PROMPT_TOKENS +
    (completionTokens / 1_000_000) * COST_PER_1M_COMPLETION_TOKENS
  );
}

function tokenizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 2),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of a) {
    if (b.has(token)) {
      intersection += 1;
    }
  }
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Selects a deterministic workload subset preserving the dataset distribution
 * (~50% base, ~40% paraphrase, ~10% hard_negative) with base queries ordered first
 * so cache warm-up precedes paraphrase and hard-negative evaluation.
 *
 * When `limit < records.length`, paraphrases are prioritized to match the selected base
 * intents and slot tokens so sub-2000 runs still measure meaningful semantic cache hits.
 */
export function selectDeterministicSubset(
  records: readonly BenchmarkDatasetRecord[],
  limit: number,
): BenchmarkDatasetRecord[] {
  if (limit >= records.length) {
    return [...records];
  }

  const baseCount = Math.max(1, Math.round(limit * 0.5));
  const paraCount = Math.round(limit * 0.4);
  const hnCount = Math.max(0, limit - baseCount - paraCount);

  const bases = records.filter((r) => r.type === 'base').slice(0, baseCount);
  const selectedBaseIntents = new Set(bases.map((r) => r.intent));
  const selectedBaseCategories = new Set(bases.map((r) => r.category));

  const baseTokensByIntent = new Map<string, Set<string>[]>();
  for (const base of bases) {
    const list = baseTokensByIntent.get(base.intent) ?? [];
    list.push(tokenizeWords(base.query));
    baseTokensByIntent.set(base.intent, list);
  }

  const allParas = records.filter((r) => r.type === 'paraphrase');
  const scoredParas = allParas.map((para, originalIndex) => {
    const intentMatched = selectedBaseIntents.has(para.intent);
    let maxOverlap = 0;
    if (intentMatched) {
      const paraTokens = tokenizeWords(para.query);
      for (const baseTokens of baseTokensByIntent.get(para.intent) ?? []) {
        const score = jaccardSimilarity(paraTokens, baseTokens);
        if (score > maxOverlap) {
          maxOverlap = score;
        }
      }
    }
    return { para, intentMatched, maxOverlap, originalIndex };
  });

  scoredParas.sort((a, b) => {
    if (a.intentMatched !== b.intentMatched) {
      return a.intentMatched ? -1 : 1;
    }
    if (a.maxOverlap !== b.maxOverlap) {
      return b.maxOverlap - a.maxOverlap;
    }
    return a.originalIndex - b.originalIndex;
  });
  const paras = scoredParas.slice(0, paraCount).map((entry) => entry.para);

  const allHns = records.filter((r) => r.type === 'hard_negative');
  const hns = [
    ...allHns.filter((r) => selectedBaseCategories.has(r.category)),
    ...allHns.filter((r) => !selectedBaseCategories.has(r.category)),
  ].slice(0, hnCount);

  const selected = [...bases, ...paras, ...hns];
  if (selected.length < limit) {
    const usedIds = new Set(selected.map((r) => r.id));
    for (const record of records) {
      if (selected.length >= limit) {
        break;
      }
      if (!usedIds.has(record.id)) {
        selected.push(record);
        usedIds.add(record.id);
      }
    }
  }
  return selected;
}

export interface AccumulatedModeMetrics {
  completedRequests: number;
  failedRequests: number;
  durationMs: number;
  rps: number;
  errorRate: number;
  latencyMs: BenchmarkLatencyStatsDto;
  cacheHitRate: number;
  cacheFalseHitRate: number;
  hardNegativeFalseHitRate: number;
  paraphraseHitRate: number;
  cacheSourceLinkageRate: number;
  responseAccuracy: number;
  tokensConsumed: number;
  tokensSaved: number;
  estimatedCostUsd: number;
  estimatedCostSavedUsd: number;
}

/**
 * Collects per-request outcomes for a single cache mode and computes aggregated statistics.
 */
export class BenchmarkModeAccumulator {
  private readonly latenciesMs: number[] = [];
  private completedRequests = 0;
  private failedRequests = 0;
  private cacheHits = 0;
  private cacheFalseHits = 0;
  private paraphraseCount = 0;
  private paraphraseHits = 0;
  private hardNegativeCount = 0;
  private hardNegativeFalseHits = 0;
  private sourceLinkageEvaluations = 0;
  private sourceLinkageMatches = 0;
  private accurateResponses = 0;
  private tokensConsumed = 0;
  private promptTokensConsumed = 0;
  private completionTokensConsumed = 0;
  private llmCallsWithTokens = 0;
  private estimatedCostUsd = 0;

  constructor(
    private readonly queryLookup: ReadonlyMap<string, BenchmarkDatasetRecord>,
    private readonly docIdToSourceId: Readonly<Record<string, string>>,
    private readonly baselineTokens?: { prompt: number; completion: number } | null,
  ) {}

  recordSuccess(
    item: BenchmarkDatasetRecord,
    durationMs: number,
    response: SendMessageResponseDto,
  ): void {
    this.completedRequests += 1;
    this.latenciesMs.push(durationMs);

    const hasContent = Boolean(response.assistantMessage?.content);
    if (!hasContent) {
      this.failedRequests += 1;
      return;
    }

    if (item.type === 'paraphrase') {
      this.paraphraseCount += 1;
    } else if (item.type === 'hard_negative') {
      this.hardNegativeCount += 1;
    }

    const cache = response.cache;
    const isHit = cache?.status === CacheHitStatus.HIT;
    const usage = response.assistantMessage?.usage;
    const promptTokens = Number(usage?.promptTokens ?? 0);
    const completionTokens = Number(usage?.completionTokens ?? 0);
    const totalTokens = Number(usage?.totalTokens ?? promptTokens + completionTokens);

    if (isHit) {
      this.cacheHits += 1;
      const matched = cache.matchedQuery
        ? this.queryLookup.get(cache.matchedQuery.trim())
        : undefined;
      const isFalseHit = Boolean(
        item.type === 'hard_negative' || (matched && matched.intent !== item.intent),
      );
      if (isFalseHit) {
        this.cacheFalseHits += 1;
      } else {
        this.accurateResponses += 1;
      }
      if (item.type === 'hard_negative') {
        this.hardNegativeFalseHits += 1;
      }
      if (item.type === 'paraphrase') {
        this.paraphraseHits += 1;
      }

      if (Object.keys(this.docIdToSourceId).length > 0) {
        this.sourceLinkageEvaluations += 1;
        const linkedDocIds = Array.isArray(cache.knowledgeSourceIds)
          ? cache.knowledgeSourceIds
          : [];
        const linkedSourceIds = linkedDocIds
          .map((id) => this.docIdToSourceId[id])
          .filter((sid): sid is string => Boolean(sid));
        if (linkedSourceIds.includes(item.expected_source_id)) {
          this.sourceLinkageMatches += 1;
        }
      }
    } else {
      this.accurateResponses += 1;
      if (totalTokens > 0) {
        this.llmCallsWithTokens += 1;
        this.promptTokensConsumed += promptTokens;
        this.completionTokensConsumed += completionTokens;
        this.tokensConsumed += totalTokens;
        this.estimatedCostUsd += computeCostUsd(promptTokens, completionTokens);
      }
    }
  }

  getAverageLlmTokens(): { prompt: number; completion: number } | null {
    if (this.llmCallsWithTokens === 0) {
      return null;
    }
    return {
      prompt: Math.round(this.promptTokensConsumed / this.llmCallsWithTokens),
      completion: Math.round(this.completionTokensConsumed / this.llmCallsWithTokens),
    };
  }

  recordFailure(durationMs: number): void {
    this.completedRequests += 1;
    this.failedRequests += 1;
    this.latenciesMs.push(durationMs);
  }

  getCompletedCount(): number {
    return this.completedRequests;
  }

  getFailedCount(): number {
    return this.failedRequests;
  }

  finalize(durationMs: number): AccumulatedModeMetrics {
    const safeDurationMs = Math.max(1, Math.round(durationMs));
    const durationSec = safeDurationMs / 1000;
    const total = this.completedRequests;
    const valid = Math.max(0, total - this.failedRequests);

    const defaultPrompt = Math.round(BASELINE_TOKENS_PER_REQ * PROMPT_TOKEN_SHARE);
    const defaultCompletion = BASELINE_TOKENS_PER_REQ - defaultPrompt;
    const observedAvg = this.getAverageLlmTokens();
    const avgPrompt = this.baselineTokens?.prompt ?? observedAvg?.prompt ?? defaultPrompt;
    const avgCompletion =
      this.baselineTokens?.completion ?? observedAvg?.completion ?? defaultCompletion;
    const tokensSaved = Math.round(this.cacheHits * (avgPrompt + avgCompletion));
    const estimatedCostSavedUsd = this.cacheHits * computeCostUsd(avgPrompt, avgCompletion);

    return {
      completedRequests: total,
      failedRequests: this.failedRequests,
      durationMs: safeDurationMs,
      rps: total > 0 ? roundTo(total / durationSec, 3) : 0,
      errorRate: total > 0 ? roundTo(this.failedRequests / total, 4) : 0,
      latencyMs: computeLatencyStats(this.latenciesMs),
      cacheHitRate: valid > 0 ? roundTo(this.cacheHits / valid, 4) : 0,
      cacheFalseHitRate: this.cacheHits > 0 ? roundTo(this.cacheFalseHits / this.cacheHits, 4) : 0,
      hardNegativeFalseHitRate:
        this.hardNegativeCount > 0
          ? roundTo(this.hardNegativeFalseHits / this.hardNegativeCount, 4)
          : 0,
      paraphraseHitRate:
        this.paraphraseCount > 0 ? roundTo(this.paraphraseHits / this.paraphraseCount, 4) : 0,
      cacheSourceLinkageRate:
        this.sourceLinkageEvaluations > 0
          ? roundTo(this.sourceLinkageMatches / this.sourceLinkageEvaluations, 4)
          : 0,
      responseAccuracy: total > 0 ? roundTo(this.accurateResponses / total, 4) : 1,
      tokensConsumed: this.tokensConsumed,
      tokensSaved,
      estimatedCostUsd: roundTo(this.estimatedCostUsd, 6),
      estimatedCostSavedUsd: roundTo(estimatedCostSavedUsd, 6),
    };
  }
}

/**
 * Evaluates the three thesis hypotheses against completed comparative mode results.
 */
export function evaluateHypotheses(
  modeResults: readonly BenchmarkModeResultDto[],
): BenchmarkHypothesisValidationDto | null {
  const completed = modeResults.filter((m) => m.status === BenchmarkModeStatus.COMPLETED);
  if (completed.length === 0) {
    return null;
  }

  const byMode = new Map<CacheMode, BenchmarkModeResultDto>(completed.map((m) => [m.mode, m]));
  const disabled = byMode.get(CacheMode.DISABLED);
  const fixed = byMode.get(CacheMode.FIXED);
  const adaptive = byMode.get(CacheMode.ADAPTIVE);

  let adaptiveHitRateGeFixed: BenchmarkHypothesisCheckDto;
  if (fixed && adaptive) {
    const passed = adaptive.cacheHitRate >= fixed.cacheHitRate;
    adaptiveHitRateGeFixed = {
      passed,
      actual: adaptive.cacheHitRate,
      target: fixed.cacheHitRate,
      summary: `Adaptive ${(adaptive.cacheHitRate * 100).toFixed(1)}% vs Fixed ${(fixed.cacheHitRate * 100).toFixed(1)}%`,
    };
  } else {
    adaptiveHitRateGeFixed = {
      passed: null,
      actual: adaptive?.cacheHitRate ?? null,
      target: fixed?.cacheHitRate ?? null,
      summary: 'Requires completed fixed and adaptive modes',
    };
  }

  let falseHitRateReduced2x: BenchmarkHypothesisCheckDto;
  if (fixed && adaptive) {
    if (fixed.cacheFalseHitRate === 0 && adaptive.cacheFalseHitRate === 0) {
      falseHitRateReduced2x = {
        passed: true,
        actual: 0,
        target: 0,
        summary: '0.0% false-hit rate in both adaptive and fixed modes',
      };
    } else {
      const target = roundTo(fixed.cacheFalseHitRate / 2, 4);
      const passed = adaptive.cacheFalseHitRate <= target;
      falseHitRateReduced2x = {
        passed,
        actual: adaptive.cacheFalseHitRate,
        target,
        summary: `Adaptive ${(adaptive.cacheFalseHitRate * 100).toFixed(2)}% vs target <= ${(target * 100).toFixed(2)}% (Fixed ${(fixed.cacheFalseHitRate * 100).toFixed(2)}%)`,
      };
    }
  } else {
    falseHitRateReduced2x = {
      passed: null,
      actual: adaptive?.cacheFalseHitRate ?? null,
      target: fixed ? roundTo(fixed.cacheFalseHitRate / 2, 4) : null,
      summary: 'Requires completed fixed and adaptive modes',
    };
  }

  let costReduced40Percent: BenchmarkHypothesisCheckDto;
  if (adaptive && disabled) {
    const reduction =
      disabled.estimatedCostUsd > 0
        ? (disabled.estimatedCostUsd - adaptive.estimatedCostUsd) / disabled.estimatedCostUsd
        : disabled.tokensConsumed > 0
          ? (disabled.tokensConsumed - adaptive.tokensConsumed) / disabled.tokensConsumed
          : 0;
    const roundedReduction = roundTo(reduction, 4);
    costReduced40Percent = {
      passed: roundedReduction >= 0.4,
      actual: roundedReduction,
      target: 0.4,
      summary: `${(roundedReduction * 100).toFixed(1)}% LLM cost reduction vs no-cache (target >= 40.0%)`,
    };
  } else if (adaptive) {
    const denom = adaptive.tokensConsumed + adaptive.tokensSaved;
    const reduction = denom > 0 ? roundTo(adaptive.tokensSaved / denom, 4) : 0;
    costReduced40Percent = {
      passed: reduction >= 0.4,
      actual: reduction,
      target: 0.4,
      summary: `${(reduction * 100).toFixed(1)}% estimated token/cost savings (target >= 40.0%)`,
    };
  } else {
    costReduced40Percent = {
      passed: null,
      actual: null,
      target: 0.4,
      summary: 'Requires completed adaptive mode',
    };
  }

  const checks = [adaptiveHitRateGeFixed, falseHitRateReduced2x, costReduced40Percent];
  const evaluated = checks.filter((c) => c.passed !== null);
  const allPassed =
    evaluated.length === checks.length
      ? evaluated.every((c) => c.passed === true)
      : evaluated.some((c) => c.passed === false)
        ? false
        : null;

  return {
    adaptiveHitRateGeFixed,
    falseHitRateReduced2x,
    costReduced40Percent,
    allPassed,
  };
}
