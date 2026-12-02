import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type { BenchmarkPrometheusSnapshotDto } from '@semcache/shared-dtos';
import type { BenchmarkEnv } from '../config/benchmark.env';

interface PrometheusQueryResponse {
  status?: string;
  data?: {
    result?: Array<{
      value?: [number, string];
    }>;
  };
}

@Injectable()
export class PrometheusClientService {
  private readonly logger = new Logger(PrometheusClientService.name);
  private readonly prometheusUrl: string;
  private readonly grafanaUrl: string;

  constructor(config: ConfigService<BenchmarkEnv, true>) {
    this.prometheusUrl = (config.get('PROMETHEUS_URL') ?? '').trim().replace(/\/+$/, '');
    this.grafanaUrl = (config.get('GRAFANA_URL') ?? '').trim().replace(/\/+$/, '');
  }

  getGrafanaBaseUrl(): string | null {
    return this.grafanaUrl.length > 0 ? this.grafanaUrl : null;
  }

  buildGrafanaUrl(startedAt: Date | null, finishedAt?: Date | null): string | null {
    if (!this.grafanaUrl || !startedAt) {
      return null;
    }
    const fromMs = Math.max(0, startedAt.getTime() - 5_000);
    const toMs = (finishedAt ?? new Date()).getTime() + 5_000;
    return `${this.grafanaUrl}/d/semcache-overview?from=${fromMs}&to=${toMs}`;
  }

  async collectModeSnapshot(durationSeconds: number): Promise<BenchmarkPrometheusSnapshotDto | null> {
    if (!this.prometheusUrl) {
      return null;
    }

    const windowSec = Math.max(15, Math.ceil(durationSeconds) + 10);
    const windowExpr = `${windowSec}s`;

    try {
      const [httpRequestsTotal, cacheHitsTotal, cacheMissesTotal, cacheBypassesTotal, llmTokensTotal, gatewayP95Sec] =
        await Promise.all([
          this.queryScalar(`sum(increase(semcache_http_requests_total[${windowExpr}]))`),
          this.queryScalar(
            `sum(increase(semcache_cache_lookups_total{status="HIT"}[${windowExpr}]))`,
          ),
          this.queryScalar(
            `sum(increase(semcache_cache_lookups_total{status="MISS"}[${windowExpr}]))`,
          ),
          this.queryScalar(
            `sum(increase(semcache_cache_lookups_total{status="BYPASS"}[${windowExpr}]))`,
          ),
          this.queryScalar(`sum(increase(semcache_llm_tokens_total{type="total"}[${windowExpr}]))`),
          this.queryScalar(
            `histogram_quantile(0.95, sum(rate(semcache_http_request_duration_seconds_bucket[${windowExpr}])) by (le))`,
          ),
        ]);

      return {
        httpRequestsTotal: this.roundNullable(httpRequestsTotal, 0),
        cacheHitsTotal: this.roundNullable(cacheHitsTotal, 0),
        cacheMissesTotal: this.roundNullable(cacheMissesTotal, 0),
        cacheBypassesTotal: this.roundNullable(cacheBypassesTotal, 0),
        llmTokensTotal: this.roundNullable(llmTokensTotal, 0),
        gatewayP95LatencyMs: gatewayP95Sec !== null ? Math.round(gatewayP95Sec * 1000 * 100) / 100 : null,
        collectedAt: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.warn(
        `Prometheus snapshot failed (continuing without server metrics): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    }
  }

  private async queryScalar(promQl: string): Promise<number | null> {
    const url = `${this.prometheusUrl}/api/v1/query?query=${encodeURIComponent(promQl)}`;
    const response = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as PrometheusQueryResponse;
    const rawValue = payload.data?.result?.[0]?.value?.[1];
    if (rawValue === undefined) {
      return null;
    }
    const parsed = Number.parseFloat(rawValue);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private roundNullable(value: number | null, decimals: number): number | null {
    if (value === null) {
      return null;
    }
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
  }
}
