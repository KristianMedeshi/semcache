import { CacheMode } from '@semcache/shared-types';
import { PrometheusClientService } from './prometheus-client.service';

describe('PrometheusClientService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds Grafana URLs with >= 15s span and live refresh only when running', () => {
    const config = {
      get: (key: string) =>
        key === 'PROMETHEUS_URL' ? 'http://127.0.0.1:9090' : 'http://localhost:3100',
    };
    const service = new PrometheusClientService(config as never);

    const start = new Date(1_000_000);
    const end = new Date(1_010_000);
    expect(service.buildGrafanaUrl(start, end)).toBe(
      'http://localhost:3100/d/semcache-overview?from=995000&to=1015000',
    );
    expect(service.buildGrafanaUrl(start, null)).toMatch(
      /^http:\/\/localhost:3100\/d\/semcache-overview\?from=995000&to=\d+&refresh=5s$/,
    );
  });

  it('filters cache lookup queries by mode when collecting Prometheus snapshots', async () => {
    const urls: string[] = [];
    global.fetch = jest.fn(async (input: string | URL | Request) => {
      urls.push(String(input));
      return new Response(
        JSON.stringify({ status: 'success', data: { result: [{ value: [1, '42'] }] } }),
        { status: 200 },
      );
    }) as typeof fetch;

    const config = {
      get: (key: string) =>
        key === 'PROMETHEUS_URL' ? 'http://127.0.0.1:9090' : 'http://localhost:3100',
    };
    const service = new PrometheusClientService(config as never);
    const snapshot = await service.collectModeSnapshot(12, CacheMode.ADAPTIVE);

    expect(snapshot).toMatchObject({
      httpRequestsTotal: 42,
      cacheHitsTotal: 42,
      cacheMissesTotal: 42,
      cacheBypassesTotal: 42,
      llmTokensTotal: 42,
      gatewayP95LatencyMs: 42000,
    });
    expect(
      urls.some((u) => decodeURIComponent(u).includes('mode="adaptive",status="HIT"')),
    ).toBe(true);
  });
});
