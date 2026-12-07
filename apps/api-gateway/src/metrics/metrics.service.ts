import { Injectable } from '@nestjs/common';
import { PrometheusRegistry } from '@semcache/shared-config';

const HTTP_DURATION_BUCKETS = [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30, 60];
const CACHE_DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30];

@Injectable()
export class MetricsService {
  private readonly registry = new PrometheusRegistry();

  constructor() {
    this.registry.registerCounter(
      'semcache_http_requests_total',
      'Total HTTP requests handled by api-gateway',
    );
    this.registry.registerHistogram(
      'semcache_http_request_duration_seconds',
      'HTTP request duration in seconds',
      HTTP_DURATION_BUCKETS,
    );
    this.registry.registerCounter(
      'semcache_cache_lookups_total',
      'Total semantic cache lookup outcomes',
    );
    this.registry.registerHistogram(
      'semcache_cache_lookup_duration_seconds',
      'Dialog turn duration split by cache status',
      CACHE_DURATION_BUCKETS,
    );
    this.registry.registerCounter('semcache_llm_tokens_total', 'LLM tokens consumed by type');
    this.registry.registerCounter(
      'semcache_kb_invalidations_total',
      'Knowledge base cache invalidations',
    );
  }

  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const labels = {
      method: method.toUpperCase(),
      route,
      status_code: String(statusCode),
    };
    this.registry.incCounter('semcache_http_requests_total', labels, 1);
    this.registry.observeHistogram(
      'semcache_http_request_duration_seconds',
      { route },
      durationSeconds,
    );
  }

  recordCacheTurn(input: {
    status: string;
    mode: string;
    category: string;
    durationSeconds: number;
    usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null;
  }): void {
    this.registry.incCounter(
      'semcache_cache_lookups_total',
      {
        status: input.status,
        mode: input.mode,
        category: input.category,
      },
      1,
    );
    this.registry.observeHistogram(
      'semcache_cache_lookup_duration_seconds',
      { status: input.status, mode: input.mode },
      input.durationSeconds,
    );

    if (!input.usage) {
      return;
    }

    const tokenEntries = [
      ['prompt', input.usage.promptTokens],
      ['completion', input.usage.completionTokens],
      ['total', input.usage.totalTokens],
    ] as const;

    for (const [type, amount] of tokenEntries) {
      if (typeof amount === 'number' && amount > 0) {
        this.registry.incCounter('semcache_llm_tokens_total', { type, mode: input.mode }, amount);
      }
    }
  }

  recordKbInvalidation(scope: string): void {
    this.registry.incCounter('semcache_kb_invalidations_total', { scope }, 1);
  }

  renderPrometheusMetrics(): string {
    return this.registry.renderMetrics();
  }
}
