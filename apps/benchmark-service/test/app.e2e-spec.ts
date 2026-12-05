import { type INestMicroservice } from '@nestjs/common';
import type { ClientProxy } from '@nestjs/microservices';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  createE2eSignedHeaders,
  createTcpMicroserviceTestClient,
  expectRpcErrorStatus,
} from '@semcache/shared-config/testing';
import type {
  BenchmarkDatasetInfoDto,
  BenchmarkRunDetailDto,
  BenchmarkRunSummaryDto,
  BenchmarkStreamEventDto,
} from '@semcache/shared-dtos';
import {
  BenchmarkRunStatus,
  CacheHitStatus,
  CacheMode,
  ChatMessageRole,
  QueryCategory,
  SERVICE_TCP_PATTERNS,
  ServiceName,
  UserRole,
} from '@semcache/shared-types';
import { firstValueFrom, toArray } from 'rxjs';
import { AppModule } from '../src/app.module';
import { BenchmarkGatewayHttpClient } from '../src/benchmark/benchmark-gateway-http.client';
import { BenchmarkRepository } from '../src/benchmark/benchmark.repository';
import { PrometheusClientService } from '../src/benchmark/prometheus-client.service';
import { BENCHMARK_PG_POOL } from '../src/db/database.module';
import { InMemoryBenchmarkRepository } from './in-memory-benchmark.repository';

describe('Benchmark Service (TCP e2e)', () => {
  let app: INestMicroservice;
  let client: ClientProxy;
  const originalEnv = { ...process.env };
  const secret = 'test-internal-service-secret-32-chars';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.INTERNAL_SERVICE_SECRET = secret;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(BenchmarkRepository)
      .useClass(InMemoryBenchmarkRepository)
      .overrideProvider(BENCHMARK_PG_POOL)
      .useValue({ end: jest.fn().mockResolvedValue(undefined) })
      .overrideProvider(BenchmarkGatewayHttpClient)
      .useValue({
        getCacheSettings: jest.fn().mockResolvedValue({
          id: 'default',
          mode: CacheMode.ADAPTIVE,
          fixedThreshold: 0.9,
          adaptiveBaseThreshold: 0.78,
          minAdaptiveThreshold: 0.72,
          maxAdaptiveThreshold: 0.92,
          densityWeight: 0.06,
          densityKNeighbors: 5,
          categoryWeights: {
            billing: 0.03,
            account_management: 0.02,
            technical_support: 0,
            product_inquiry: -0.02,
            general: -0.03,
          },
        }),
        updateCacheSettings: jest.fn().mockResolvedValue({}),
        clearCache: jest.fn().mockResolvedValue({ invalidatedCount: 0, scope: 'all' }),
        listKnowledgeDocuments: jest.fn().mockResolvedValue([]),
        createDialog: jest.fn().mockResolvedValue({ id: 'dialog-e2e' }),
        sendDialogMessage: jest.fn().mockResolvedValue({
          dialog: { id: 'dialog-e2e', userId: 'u-1', title: 'Bench', createdAt: '', updatedAt: '' },
          userMessage: {
            id: 'u-msg',
            dialogId: 'dialog-e2e',
            role: ChatMessageRole.USER,
            content: 'q',
            model: null,
            latencyMs: null,
            usage: null,
            createdAt: '',
          },
          assistantMessage: {
            id: 'a-msg',
            dialogId: 'dialog-e2e',
            role: ChatMessageRole.ASSISTANT,
            content: 'answer',
            model: 'mock',
            latencyMs: 10,
            usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
            createdAt: '',
          },
          cache: {
            status: CacheHitStatus.MISS,
            mode: CacheMode.ADAPTIVE,
            cosineSimilarity: 0.2,
            adaptiveThreshold: 0.85,
            category: QueryCategory.GENERAL,
          },
        }),
        getCacheStats: jest.fn().mockResolvedValue({
          mode: CacheMode.ADAPTIVE,
          totalEntries: 1,
          totalHits: 0,
          byCategory: [],
        }),
        getDialogStats: jest.fn().mockResolvedValue({ totalDialogs: 1, totalMessages: 4 }),
      })
      .overrideProvider(PrometheusClientService)
      .useValue({
        getGrafanaBaseUrl: () => 'http://localhost:3100',
        buildGrafanaUrl: () => 'http://localhost:3100/d/semcache-overview',
        collectModeSnapshot: jest.fn().mockResolvedValue(null),
      })
      .compile();

    ({ app, client } = await createTcpMicroserviceTestClient(moduleFixture));
  });

  afterAll(async () => {
    await client.close();
    await app.close();
    process.env = { ...originalEnv };
  });

  function createHeaders(role: UserRole) {
    return createE2eSignedHeaders(role, 'sess-bench-e2e', secret);
  }

  it('app.health returns ServiceName.BENCHMARK_SERVICE status', async () => {
    const health = await firstValueFrom(client.send(SERVICE_TCP_PATTERNS.APP_HEALTH, {}));
    expect(health).toEqual({
      service: ServiceName.BENCHMARK_SERVICE,
      status: 'ok',
      timestamp: expect.any(String),
    });
  });

  it('enforces admin-only RBAC on benchmark endpoints', async () => {
    await expectRpcErrorStatus(
      client,
      SERVICE_TCP_PATTERNS.BENCHMARKS_LIST,
      { headers: {} },
      401,
    );
    await expectRpcErrorStatus(
      client,
      SERVICE_TCP_PATTERNS.BENCHMARKS_START,
      {
        headers: createHeaders(UserRole.CUSTOMER),
        body: { totalRequests: 20, modes: [CacheMode.ADAPTIVE] },
      },
      403,
    );
  });

  it('returns dataset info, starts a background run, polls to completion, lists, and deletes', async () => {
    const adminHeaders = createHeaders(UserRole.ADMIN);

    const datasetInfo = await firstValueFrom(
      client.send<BenchmarkDatasetInfoDto>(SERVICE_TCP_PATTERNS.BENCHMARKS_DATASET_INFO, {
        headers: adminHeaders,
      }),
    );
    expect(datasetInfo.totalQueries).toBeGreaterThan(0);

    const started = await firstValueFrom(
      client.send<BenchmarkRunDetailDto>(SERVICE_TCP_PATTERNS.BENCHMARKS_START, {
        headers: adminHeaders,
        body: {
          totalRequests: 20,
          modes: [CacheMode.DISABLED, CacheMode.ADAPTIVE],
          concurrency: 1,
          ensureKbIngested: false,
        },
      }),
    );
    expect(started.id).toBeDefined();
    expect(started.modes).toEqual([CacheMode.DISABLED, CacheMode.ADAPTIVE]);
    expect(started.clearCacheBeforeEachMode).toBe(true);
    expect(started.maxLlmRpm).toBe(900);
    expect(started.runInvalidationTest).toBe(false);
    expect(started.cacheSettings).toEqual({
      mode: CacheMode.ADAPTIVE,
      fixedThreshold: 0.9,
      adaptiveBaseThreshold: 0.78,
      minAdaptiveThreshold: 0.72,
      maxAdaptiveThreshold: 0.92,
      densityWeight: 0.06,
      densityKNeighbors: 5,
      categoryWeights: {
        billing: 0.03,
        account_management: 0.02,
        technical_support: 0,
        product_inquiry: -0.02,
        general: -0.03,
      },
    });

    let polled = started;
    for (let attempt = 0; attempt < 80; attempt += 1) {
      polled = await firstValueFrom(
        client.send<BenchmarkRunDetailDto>(SERVICE_TCP_PATTERNS.BENCHMARKS_GET, {
          headers: adminHeaders,
          runId: started.id,
        }),
      );
      if (polled.status === BenchmarkRunStatus.COMPLETED) {
        break;
      }
      await new Promise((r) => setTimeout(r, 50));
    }

    expect(polled.status).toBe(BenchmarkRunStatus.COMPLETED);
    expect(polled.progressPercent).toBe(100);
    expect(polled.modeResults).toHaveLength(2);

    const streamEvents = await firstValueFrom(
      client
        .send<BenchmarkStreamEventDto>(SERVICE_TCP_PATTERNS.BENCHMARKS_STREAM, {
          headers: adminHeaders,
          runId: started.id,
        })
        .pipe(toArray()),
    );
    expect(streamEvents.at(-1)).toMatchObject({
      type: 'done',
      run: { id: started.id, status: BenchmarkRunStatus.COMPLETED },
    });

    const list = await firstValueFrom(
      client.send<BenchmarkRunSummaryDto[]>(SERVICE_TCP_PATTERNS.BENCHMARKS_LIST, {
        headers: adminHeaders,
      }),
    );
    expect(list.some((r) => r.id === started.id)).toBe(true);

    const deleted = await firstValueFrom(
      client.send<{ id: string; deleted: true }>(SERVICE_TCP_PATTERNS.BENCHMARKS_DELETE, {
        headers: adminHeaders,
        runId: started.id,
      }),
    );
    expect(deleted).toEqual({ id: started.id, deleted: true });
  });
});
