import { createServer, type Server } from 'node:http';
import {
  type CallHandler,
  type ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
  Optional,
} from '@nestjs/common';
import type { ServiceName } from '@semcache/shared-types';
import { type Observable, tap } from 'rxjs';
import { formatLabels, PrometheusRegistry } from './prometheus-registry';

export { instrumentPgPool, type PgPoolLike, type PgQueryableLike } from './pg.helpers';

const RPC_DURATION_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 15, 30];
const DB_DURATION_BUCKETS = [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const SERVICE_NAME_TOKEN = Symbol('SEMCACHE_METRICS_SERVICE_NAME');

function extractRpcPatternName(handler: unknown): string {
  if (typeof handler !== 'function') {
    return 'unknown';
  }
  const metadata: unknown = Reflect.getMetadata('microservices:pattern', handler);
  if (typeof metadata === 'string') {
    return metadata;
  }
  if (Array.isArray(metadata) && metadata.length > 0) {
    return String(metadata[0]);
  }
  if (metadata !== undefined && metadata !== null) {
    return JSON.stringify(metadata);
  }
  return 'unknown';
}

/**
 * Lightweight Prometheus metrics registry for internal NestJS TCP microservices.
 */
export class RpcMetricsRegistry {
  private readonly registry = new PrometheusRegistry();

  constructor(public readonly service: ServiceName | string) {
    this.registry.registerCounter(
      'semcache_rpc_requests_total',
      'Total TCP RPC requests handled by internal microservices',
    );
    this.registry.registerHistogram(
      'semcache_rpc_request_duration_seconds',
      'TCP RPC request duration in seconds',
      RPC_DURATION_BUCKETS,
    );
    this.registry.registerHistogram(
      'semcache_db_query_duration_seconds',
      'PostgreSQL query duration in seconds',
      DB_DURATION_BUCKETS,
    );
  }

  recordRpcRequest(pattern: string, status: 'ok' | 'error', durationSeconds: number): void {
    const service = String(this.service);
    this.registry.incCounter('semcache_rpc_requests_total', { service, pattern, status }, 1);
    this.registry.observeHistogram(
      'semcache_rpc_request_duration_seconds',
      { service, pattern },
      durationSeconds,
    );
  }

  recordDbQuery(operation: string, status: 'ok' | 'error', durationSeconds: number): void {
    const service = String(this.service);
    this.registry.observeHistogram(
      'semcache_db_query_duration_seconds',
      { service, operation, status },
      durationSeconds,
    );
  }

  renderPrometheusMetrics(): string {
    const service = String(this.service);
    return this.registry.renderMetrics({
      preambleLines: [
        '# HELP semcache_service_up Whether the SemCache microservice is running.',
        '# TYPE semcache_service_up gauge',
        `semcache_service_up${formatLabels({ service })} 1`,
      ],
      processLabels: { service },
    });
  }
}

const serviceRegistries = new Map<string, RpcMetricsRegistry>();

/**
 * Returns the singleton `RpcMetricsRegistry` for the given microservice.
 */
export function getOrCreateServiceMetricsRegistry(
  service: ServiceName | string,
): RpcMetricsRegistry {
  const key = String(service);
  let registry = serviceRegistries.get(key);
  if (!registry) {
    registry = new RpcMetricsRegistry(service);
    serviceRegistries.set(key, registry);
  }
  return registry;
}

/**
 * Global NestJS interceptor recording RPC call counts and latency histograms per pattern.
 */
@Injectable()
export class RpcMetricsInterceptor implements NestInterceptor {
  private readonly registry: RpcMetricsRegistry;

  constructor(@Optional() @Inject(SERVICE_NAME_TOKEN) service: string = 'unknown') {
    this.registry = getOrCreateServiceMetricsRegistry(service);
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'rpc') {
      return next.handle();
    }

    const pattern = extractRpcPatternName(context.getHandler());
    const startedAt = performance.now();
    let recorded = false;

    const record = (status: 'ok' | 'error') => {
      if (recorded) return;
      recorded = true;
      this.registry.recordRpcRequest(pattern, status, (performance.now() - startedAt) / 1000);
    };

    return next.handle().pipe(
      tap({
        next: () => record('ok'),
        complete: () => record('ok'),
        error: () => record('error'),
      }),
    );
  }
}

export { SERVICE_NAME_TOKEN };

/**
 * Starts a lightweight HTTP server exposing `/metrics` (Prometheus text exposition) and `/health`
 * for internal TCP microservices.
 */
export function startMetricsHttpServer(options: {
  service: ServiceName | string;
  host: string;
  port: number;
  registry?: RpcMetricsRegistry;
}): Promise<Server> {
  const registry = options.registry ?? getOrCreateServiceMetricsRegistry(options.service);
  const server = createServer((req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && urlPath === '/metrics') {
      const body = registry.renderPrometheusMetrics();
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
      res.end(body);
      return;
    }
    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          service: options.service,
          status: 'ok',
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ statusCode: 404, message: 'Not Found' }));
  });

  return new Promise<Server>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, options.host, () => {
      server.removeListener('error', reject);
      resolve(server);
    });
  });
}
