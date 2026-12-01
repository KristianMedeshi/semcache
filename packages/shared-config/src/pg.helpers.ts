import type { ServiceName } from '@semcache/shared-types';
import { getOrCreateServiceMetricsRegistry, type RpcMetricsRegistry } from './metrics.helpers';

export interface PgQueryableLike {
  query: (...args: never[]) => unknown;
}

export interface PgPoolLike extends PgQueryableLike {
  connect?: (...args: never[]) => unknown;
}

const instrumentedClients = new WeakSet<object>();
const MAX_CAUSE_DEPTH = 5;

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    'then' in value &&
    typeof (value as PromiseLike<unknown>).then === 'function'
  );
}

function extractSqlOperation(firstArg: unknown): string {
  const rawSql =
    typeof firstArg === 'string'
      ? firstArg
      : typeof firstArg === 'object' &&
          firstArg !== null &&
          'text' in firstArg &&
          typeof (firstArg as { text?: unknown }).text === 'string'
        ? (firstArg as { text: string }).text
        : '';

  const trimmed = rawSql.trimStart().toUpperCase();
  if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH')) return 'SELECT';
  if (trimmed.startsWith('INSERT')) return 'INSERT';
  if (trimmed.startsWith('UPDATE')) return 'UPDATE';
  if (trimmed.startsWith('DELETE')) return 'DELETE';
  return 'OTHER';
}

function wrapQueryTarget<TTarget extends PgQueryableLike>(
  target: TTarget,
  registry: RpcMetricsRegistry,
): void {
  const originalQuery = target.query as (...args: unknown[]) => unknown;

  target.query = ((...args: unknown[]): unknown => {
    const operation = extractSqlOperation(args[0]);
    const startedAt = performance.now();
    let recorded = false;

    const record = (status: 'ok' | 'error') => {
      if (recorded) return;
      recorded = true;
      registry.recordDbQuery(operation, status, (performance.now() - startedAt) / 1000);
    };

    const lastArg = args.at(-1);
    if (typeof lastArg === 'function') {
      const callback = lastArg as (...cbArgs: unknown[]) => void;
      const wrappedArgs = [...args];
      wrappedArgs[wrappedArgs.length - 1] = (...cbArgs: unknown[]) => {
        record(cbArgs[0] ? 'error' : 'ok');
        callback(...cbArgs);
      };
      try {
        return originalQuery.apply(target, wrappedArgs);
      } catch (error) {
        record('error');
        throw error;
      }
    }

    try {
      const result = originalQuery.apply(target, args);
      if (isPromiseLike(result)) {
        return result.then(
          (value) => {
            record('ok');
            return value;
          },
          (error: unknown) => {
            record('error');
            throw error;
          },
        );
      }
      record('ok');
      return result;
    } catch (error) {
      record('error');
      throw error;
    }
  }) as TTarget['query'];
}

/**
 * Wraps a `pg` `Pool` (and checked-out clients) to record `semcache_db_query_duration_seconds`
 * histograms into the service's Prometheus metrics registry.
 */
export function instrumentPgPool<TPool extends PgPoolLike>(
  pool: TPool,
  service: ServiceName | string,
): TPool {
  const registry = getOrCreateServiceMetricsRegistry(service);
  wrapQueryTarget(pool, registry);

  if (typeof pool.connect === 'function') {
    const originalConnect = pool.connect as (...args: unknown[]) => unknown;
    pool.connect = ((...args: unknown[]): unknown => {
      const result = originalConnect.apply(pool, args);
      if (args.length === 0 && isPromiseLike(result)) {
        return result.then((client) => {
          if (
            client !== null &&
            typeof client === 'object' &&
            'query' in client &&
            typeof (client as { query?: unknown }).query === 'function' &&
            !instrumentedClients.has(client)
          ) {
            instrumentedClients.add(client);
            wrapQueryTarget(client as PgQueryableLike, registry);
          }
          return client;
        });
      }
      return result;
    }) as TPool['connect'];
  }

  return pool;
}

/**
 * Walks an error and its `cause` chain to detect PostgreSQL unique-constraint violations (`23505`).
 */
export function isPgUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < MAX_CAUSE_DEPTH && current !== null && current !== undefined;
    depth += 1
  ) {
    if (typeof current !== 'object') {
      return false;
    }
    if ((current as { code?: unknown }).code === '23505') {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
