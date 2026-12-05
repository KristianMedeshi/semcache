import type {
  BenchmarkCacheSettingsSnapshotDto,
  BenchmarkDbStatsSnapshotDto,
  BenchmarkInvalidationTestResultDto,
  BenchmarkLatencyStatsDto,
  BenchmarkPrometheusSnapshotDto,
} from '@semcache/shared-dtos';
import type { CacheMode } from '@semcache/shared-types';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const benchmarkRunStatusEnum = pgEnum('benchmark_run_status', [
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

export const benchmarkModeStatusEnum = pgEnum('benchmark_mode_status', [
  'pending',
  'running',
  'completed',
  'failed',
  'cancelled',
]);

export const benchmarkCacheModeEnum = pgEnum('benchmark_cache_mode', [
  'disabled',
  'fixed',
  'adaptive',
]);

export const benchmarkRuns = pgTable(
  'benchmark_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: benchmarkRunStatusEnum('status').notNull().default('queued'),
    totalRequestsPerMode: integer('total_requests_per_mode').notNull(),
    concurrency: integer('concurrency').notNull().default(4),
    fixedThreshold: doublePrecision('fixed_threshold').notNull().default(0.9),
    cacheSettings: jsonb('cache_settings').$type<BenchmarkCacheSettingsSnapshotDto | null>(),
    model: varchar('model', { length: 120 }),
    modes: jsonb('modes').$type<CacheMode[]>().notNull(),
    currentMode: benchmarkCacheModeEnum('current_mode'),
    completedRequests: integer('completed_requests').notNull().default(0),
    totalPlannedRequests: integer('total_planned_requests').notNull(),
    clearCacheBeforeEachMode: boolean('clear_cache_before_each_mode').notNull().default(true),
    ensureKbIngested: boolean('ensure_kb_ingested').notNull().default(true),
    maxLlmRpm: integer('max_llm_rpm').notNull().default(900),
    runInvalidationTest: boolean('run_invalidation_test').notNull().default(false),
    invalidationResult: jsonb('invalidation_result').$type<BenchmarkInvalidationTestResultDto | null>(),
    triggeredBy: uuid('triggered_by'),
    grafanaUrl: text('grafana_url'),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('benchmark_runs_status_idx').on(table.status),
    index('benchmark_runs_created_at_idx').on(table.createdAt),
  ],
);

export const benchmarkModeResults = pgTable(
  'benchmark_mode_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => benchmarkRuns.id, { onDelete: 'cascade' }),
    mode: benchmarkCacheModeEnum('mode').notNull(),
    status: benchmarkModeStatusEnum('status').notNull().default('pending'),
    totalRequests: integer('total_requests').notNull(),
    completedRequests: integer('completed_requests').notNull().default(0),
    failedRequests: integer('failed_requests').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    rps: doublePrecision('rps').notNull().default(0),
    errorRate: doublePrecision('error_rate').notNull().default(0),
    latencyMs: jsonb('latency_ms')
      .$type<BenchmarkLatencyStatsDto>()
      .notNull()
      .default({ min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 }),
    cacheHitRate: doublePrecision('cache_hit_rate').notNull().default(0),
    cacheFalseHitRate: doublePrecision('cache_false_hit_rate').notNull().default(0),
    hardNegativeFalseHitRate: doublePrecision('hard_negative_false_hit_rate').notNull().default(0),
    paraphraseHitRate: doublePrecision('paraphrase_hit_rate').notNull().default(0),
    cacheSourceLinkageRate: doublePrecision('cache_source_linkage_rate').notNull().default(0),
    responseAccuracy: doublePrecision('response_accuracy').notNull().default(1),
    tokensConsumed: integer('tokens_consumed').notNull().default(0),
    tokensSaved: integer('tokens_saved').notNull().default(0),
    estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
    estimatedCostSavedUsd: doublePrecision('estimated_cost_saved_usd').notNull().default(0),
    prometheusMetrics: jsonb('prometheus_metrics').$type<BenchmarkPrometheusSnapshotDto | null>(),
    dbStats: jsonb('db_stats').$type<BenchmarkDbStatsSnapshotDto | null>(),
    grafanaUrl: text('grafana_url'),
    errorMessage: text('error_message'),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('benchmark_mode_results_run_id_idx').on(table.runId)],
);

export type BenchmarkRunRecord = typeof benchmarkRuns.$inferSelect;
export type NewBenchmarkRunRecord = typeof benchmarkRuns.$inferInsert;
export type BenchmarkModeResultRecord = typeof benchmarkModeResults.$inferSelect;
export type NewBenchmarkModeResultRecord = typeof benchmarkModeResults.$inferInsert;
