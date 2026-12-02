import { Controller, type INestApplication, type INestMicroservice, Module } from '@nestjs/common';
import { MessagePattern, Payload, RpcException } from '@nestjs/microservices';
import { Test, type TestingModule } from '@nestjs/testing';
import { startMockTcpMicroservice } from '@semcache/shared-config/testing';
import type {
  AuthTcpRequestDto,
  BenchmarkTcpRequestDto,
  DialogMessageStreamEventDto,
  DialogTcpRequestDto,
  KnowledgeBaseTcpRequestDto,
  LlmAdminTcpRequestDto,
  SemanticCacheTcpRequestDto,
} from '@semcache/shared-dtos';
import {
  CacheMode,
  ChatMessageRole,
  LlmProviderType,
  QueryCategory,
  SERVICE_TCP_PATTERNS,
  ServiceName,
  UserRole,
} from '@semcache/shared-types';
import { type Observable, of } from 'rxjs';
import request from 'supertest';
import type { App } from 'supertest/types';
import { configureGatewayApp } from '../src/app.bootstrap';
import { AppModule } from '../src/app.module';

const capturedAuthRequests: Array<{ pattern: string; payload: AuthTcpRequestDto<unknown> }> = [];
const capturedDialogRequests: Array<{ pattern: string; payload: DialogTcpRequestDto<unknown> }> =
  [];
const capturedKbRequests: Array<{
  pattern: string;
  payload: KnowledgeBaseTcpRequestDto<unknown>;
}> = [];
const capturedCacheRequests: Array<{
  pattern: string;
  payload: SemanticCacheTcpRequestDto<unknown>;
}> = [];
const capturedLlmRequests: Array<{
  pattern: string;
  payload: LlmAdminTcpRequestDto<unknown>;
}> = [];
const capturedBenchmarkRequests: Array<{
  pattern: string;
  payload: BenchmarkTcpRequestDto<unknown>;
}> = [];

@Controller()
class MockAuthController {
  @MessagePattern(SERVICE_TCP_PATTERNS.AUTH_LOGIN)
  login(@Payload() payload: AuthTcpRequestDto<unknown>) {
    capturedAuthRequests.push({ pattern: SERVICE_TCP_PATTERNS.AUTH_LOGIN, payload });
    return {
      data: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'alice@example.com',
        role: UserRole.CUSTOMER,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      setCookie: 'semcache_sid=opaque-test-token; HttpOnly; Path=/; SameSite=Lax',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.AUTH_ME)
  me(@Payload() payload: AuthTcpRequestDto<unknown>) {
    capturedAuthRequests.push({ pattern: SERVICE_TCP_PATTERNS.AUTH_ME, payload });
    const cookieHeader = Array.isArray(payload.headers?.cookie)
      ? payload.headers?.cookie[0]
      : payload.headers?.cookie;
    if (!cookieHeader) {
      throw new RpcException({ statusCode: 401, message: 'Unauthorized' });
    }
    const isAdmin = cookieHeader.includes('admin-test-token');
    return {
      id: isAdmin ? '99999999-9999-4999-8999-999999999999' : '11111111-1111-4111-8111-111111111111',
      email: isAdmin ? 'admin@example.com' : 'alice@example.com',
      role: isAdmin ? UserRole.ADMIN : UserRole.CUSTOMER,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.ADMIN_USERS_LIST)
  listUsers(@Payload() payload: AuthTcpRequestDto<unknown>) {
    capturedAuthRequests.push({ pattern: SERVICE_TCP_PATTERNS.ADMIN_USERS_LIST, payload });
    throw new RpcException({ statusCode: 403, message: 'Forbidden resource' });
  }
}

@Module({
  controllers: [MockAuthController],
})
class MockAuthModule {}

@Controller()
class MockDialogController {
  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_LIST)
  listDialogs(@Payload() payload: DialogTcpRequestDto<unknown>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_LIST, payload });
    return { ok: true, pattern: SERVICE_TCP_PATTERNS.DIALOGS_LIST };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_UPDATE)
  updateDialog(@Payload() payload: DialogTcpRequestDto<{ title: string }>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_UPDATE, payload });
    return {
      id: payload.dialogId,
      userId: '11111111-1111-4111-8111-111111111111',
      title: payload.body?.title ?? 'Renamed',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:01:00.000Z',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_DELETE)
  deleteDialog(@Payload() payload: DialogTcpRequestDto<unknown>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_DELETE, payload });
    return { id: payload.dialogId, deleted: true };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_DELETE_ALL)
  deleteAllDialogs(@Payload() payload: DialogTcpRequestDto<unknown>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_DELETE_ALL, payload });
    return { deletedCount: 2, deleted: true };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_STATS_GET)
  getDialogStats(@Payload() payload: DialogTcpRequestDto<unknown>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_STATS_GET, payload });
    return {
      totalDialogs: 5,
      activeUsersCount: 2,
      totalMessages: 14,
      userMessages: 7,
      assistantMessages: 7,
      cachedAssistantMessages: 4,
      llmAssistantMessages: 3,
      cacheHitRate: 0.5714,
      averageLatencyMs: 180,
      averageCachedLatencyMs: 12,
      averageLlmLatencyMs: 404,
      totalTokens: 1250,
      promptTokens: 850,
      completionTokens: 400,
      recentDialogs: [],
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT)
  editMessage(@Payload() payload: DialogTcpRequestDto<{ content: string }>) {
    capturedDialogRequests.push({ pattern: SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT, payload });
    const dialogId = payload.dialogId ?? '11111111-1111-4111-8111-111111111111';
    return {
      dialog: {
        id: dialogId,
        userId: '11111111-1111-4111-8111-111111111111',
        title: 'Edited',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:01:00.000Z',
      },
      userMessage: {
        id: 'm-edited-1',
        dialogId,
        parentMessageId: null,
        role: ChatMessageRole.USER,
        content: payload.body?.content ?? 'Edited',
        model: null,
        latencyMs: null,
        usage: null,
        createdAt: '2026-01-01T00:01:00.000Z',
      },
      assistantMessage: {
        id: 'm-edited-2',
        dialogId,
        parentMessageId: 'm-edited-1',
        role: ChatMessageRole.ASSISTANT,
        content: 'Updated answer',
        model: 'openrouter/free',
        latencyMs: 50,
        usage: null,
        createdAt: '2026-01-01T00:01:01.000Z',
      },
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT_STREAM)
  streamEditMessage(
    @Payload() payload: DialogTcpRequestDto<{ content: string }>,
  ): Observable<DialogMessageStreamEventDto> {
    capturedDialogRequests.push({
      pattern: SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT_STREAM,
      payload,
    });
    return this.streamMessages(payload);
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_STREAM)
  streamMessages(
    @Payload() payload: DialogTcpRequestDto<unknown>,
  ): Observable<DialogMessageStreamEventDto> {
    capturedDialogRequests.push({
      pattern: SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_STREAM,
      payload,
    });
    const dialogId = payload.dialogId ?? '11111111-1111-4111-8111-111111111111';
    const userMessage = {
      id: 'm-1',
      dialogId,
      role: ChatMessageRole.USER,
      content: 'Hello',
      model: null,
      latencyMs: null,
      usage: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const assistantMessage = {
      id: 'm-2',
      dialogId,
      role: ChatMessageRole.ASSISTANT,
      content: 'Streamed reply',
      model: 'openrouter/free',
      latencyMs: 50,
      usage: null,
      createdAt: '2026-01-01T00:00:01.000Z',
    };
    return of<DialogMessageStreamEventDto[]>(
      { type: 'user_message', userMessage },
      { type: 'delta', delta: 'Streamed ' },
      { type: 'delta', delta: 'reply' },
      {
        type: 'done',
        dialog: {
          id: dialogId,
          userId: '11111111-1111-4111-8111-111111111111',
          title: 'Hello',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:01.000Z',
        },
        userMessage,
        assistantMessage,
      },
    );
  }
}

@Module({
  controllers: [MockDialogController],
})
class MockDialogModule {}

@Controller()
class MockKbController {
  @MessagePattern(SERVICE_TCP_PATTERNS.KB_DOCUMENTS_LIST)
  listDocuments(@Payload() payload: KnowledgeBaseTcpRequestDto<unknown>) {
    capturedKbRequests.push({ pattern: SERVICE_TCP_PATTERNS.KB_DOCUMENTS_LIST, payload });
    return [{ id: 'doc-1', title: 'Roaming Policy', status: 'ready' }];
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.KB_CONTEXT_RETRIEVE)
  retrieveContext(@Payload() payload: KnowledgeBaseTcpRequestDto<{ query: string }>) {
    capturedKbRequests.push({ pattern: SERVICE_TCP_PATTERNS.KB_CONTEXT_RETRIEVE, payload });
    return {
      query: payload.body?.query ?? '',
      hasRelevantContext: true,
      formattedContext: '[Source 1: Roaming Policy]\n25 GB EU roaming included.',
      results: [],
      sources: [],
    };
  }
}

@Module({
  controllers: [MockKbController],
})
class MockKbModule {}

@Controller()
class MockSemanticCacheController {
  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_SETTINGS_GET)
  getSettings(@Payload() payload: SemanticCacheTcpRequestDto<unknown>) {
    capturedCacheRequests.push({ pattern: SERVICE_TCP_PATTERNS.CACHE_SETTINGS_GET, payload });
    return { id: 'default', mode: CacheMode.ADAPTIVE, fixedThreshold: 0.9 };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_SETTINGS_UPDATE)
  updateSettings(@Payload() payload: SemanticCacheTcpRequestDto<{ mode?: CacheMode }>) {
    capturedCacheRequests.push({ pattern: SERVICE_TCP_PATTERNS.CACHE_SETTINGS_UPDATE, payload });
    return { id: 'default', mode: payload.body?.mode ?? CacheMode.FIXED, fixedThreshold: 0.92 };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_STATS_GET)
  getStats(@Payload() payload: SemanticCacheTcpRequestDto<unknown>) {
    capturedCacheRequests.push({ pattern: SERVICE_TCP_PATTERNS.CACHE_STATS_GET, payload });
    return { mode: CacheMode.ADAPTIVE, totalEntries: 4, totalHits: 12, byCategory: [] };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_SOURCES)
  invalidateBySources(@Payload() payload: SemanticCacheTcpRequestDto<{ documentIds: string[] }>) {
    capturedCacheRequests.push({
      pattern: SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_SOURCES,
      payload,
    });
    return {
      invalidatedCount: 2,
      scope: 'sources',
      documentIds: payload.body?.documentIds ?? [],
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_CATEGORY)
  invalidateByCategory(
    @Payload() payload: SemanticCacheTcpRequestDto<{ category: QueryCategory }>,
  ) {
    capturedCacheRequests.push({
      pattern: SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_CATEGORY,
      payload,
    });
    return { invalidatedCount: 1, scope: 'category', category: payload.body?.category };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.CACHE_CLEAR_ALL)
  clearAll(@Payload() payload: SemanticCacheTcpRequestDto<unknown>) {
    capturedCacheRequests.push({ pattern: SERVICE_TCP_PATTERNS.CACHE_CLEAR_ALL, payload });
    return { invalidatedCount: 4, scope: 'all' };
  }
}

@Module({
  controllers: [MockSemanticCacheController],
})
class MockSemanticCacheModule {}

@Controller()
class MockLlmController {
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST)
  listProviders(@Payload() payload: LlmAdminTcpRequestDto<unknown>) {
    capturedLlmRequests.push({ pattern: SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST, payload });
    return [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Google Gemini',
        type: LlmProviderType.GEMINI,
        baseUrl: null,
        enabled: true,
        timeoutMs: 180000,
        hasApiKey: true,
        apiKeyUpdatedAt: '2026-01-01T00:00:00.000Z',
        models: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE)
  createProvider(
    @Payload() payload: LlmAdminTcpRequestDto<{ name: string; type: LlmProviderType }>,
  ) {
    capturedLlmRequests.push({ pattern: SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE, payload });
    return {
      id: '22222222-2222-4222-8222-222222222222',
      name: payload.body?.name ?? 'OpenRouter',
      type: payload.body?.type ?? LlmProviderType.OPENROUTER,
      baseUrl: null,
      enabled: true,
      timeoutMs: 180000,
      hasApiKey: true,
      apiKeyUpdatedAt: '2026-01-01T00:00:00.000Z',
      models: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST)
  testProvider(@Payload() payload: LlmAdminTcpRequestDto<{ modelId?: string }>) {
    capturedLlmRequests.push({ pattern: SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST, payload });
    return {
      ok: true,
      providerId: payload.providerId,
      providerType: LlmProviderType.GEMINI,
      modelId: payload.body?.modelId ?? 'gemini-2.5-flash',
      latencyMs: 42,
      message: 'Connection succeeded',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET)
  getSettings(@Payload() payload: LlmAdminTcpRequestDto<unknown>) {
    capturedLlmRequests.push({ pattern: SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET, payload });
    return {
      id: 'default',
      activeProviderId: '11111111-1111-4111-8111-111111111111',
      activeModelId: '33333333-3333-4333-8333-333333333333',
      fallbackProviderId: null,
      fallbackModelId: null,
      updatedBy: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
  }
}

@Module({
  controllers: [MockLlmController],
})
class MockLlmModule {}

@Controller()
class MockBenchmarkController {
  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_DATASET_INFO)
  getDatasetInfo(@Payload() payload: BenchmarkTcpRequestDto<unknown>) {
    capturedBenchmarkRequests.push({
      pattern: SERVICE_TCP_PATTERNS.BENCHMARKS_DATASET_INFO,
      payload,
    });
    return {
      datasetName: 'dataset_2000.jsonl',
      totalQueries: 2000,
      countsByType: { base: 1000, paraphrase: 800, hard_negative: 200 },
      kbAvailable: true,
      kbDocumentCount: 21,
      grafanaBaseUrl: 'http://localhost:3100',
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_START)
  startRun(@Payload() payload: BenchmarkTcpRequestDto<unknown>) {
    capturedBenchmarkRequests.push({ pattern: SERVICE_TCP_PATTERNS.BENCHMARKS_START, payload });
    return {
      id: '22222222-2222-4222-8222-222222222222',
      status: 'queued',
      totalRequestsPerMode: 10,
      concurrency: 2,
      fixedThreshold: 0.9,
      model: null,
      modes: [CacheMode.ADAPTIVE],
      currentMode: null,
      completedRequests: 0,
      totalPlannedRequests: 10,
      progressPercent: 0,
      clearCacheBeforeEachMode: true,
      ensureKbIngested: true,
      triggeredBy: '99999999-9999-4999-8999-999999999999',
      grafanaUrl: null,
      errorMessage: null,
      startedAt: null,
      finishedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      modeResults: [],
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_GET)
  getRun(@Payload() payload: BenchmarkTcpRequestDto<unknown>) {
    capturedBenchmarkRequests.push({ pattern: SERVICE_TCP_PATTERNS.BENCHMARKS_GET, payload });
    return {
      id: payload.runId,
      status: 'completed',
      totalRequestsPerMode: 10,
      concurrency: 2,
      fixedThreshold: 0.9,
      model: null,
      modes: [CacheMode.ADAPTIVE],
      currentMode: null,
      completedRequests: 10,
      totalPlannedRequests: 10,
      progressPercent: 100,
      clearCacheBeforeEachMode: true,
      ensureKbIngested: true,
      triggeredBy: '99999999-9999-4999-8999-999999999999',
      grafanaUrl: 'http://localhost:3100/d/semcache-overview',
      errorMessage: null,
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:00:05.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:05.000Z',
      modeResults: [],
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.BENCHMARKS_STREAM)
  streamRun(@Payload() payload: BenchmarkTcpRequestDto<unknown>) {
    capturedBenchmarkRequests.push({ pattern: SERVICE_TCP_PATTERNS.BENCHMARKS_STREAM, payload });
    return of({
      type: 'done',
      run: {
        id: payload.runId,
        status: 'completed',
        totalRequestsPerMode: 10,
        concurrency: 2,
        fixedThreshold: 0.9,
        model: null,
        modes: [CacheMode.ADAPTIVE],
        currentMode: null,
        completedRequests: 10,
        totalPlannedRequests: 10,
        progressPercent: 100,
        clearCacheBeforeEachMode: true,
        ensureKbIngested: true,
        triggeredBy: '99999999-9999-4999-8999-999999999999',
        grafanaUrl: 'http://localhost:3100/d/semcache-overview',
        errorMessage: null,
        startedAt: '2026-01-01T00:00:00.000Z',
        finishedAt: '2026-01-01T00:00:05.000Z',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:05.000Z',
        modeResults: [],
      },
    });
  }
}

@Module({
  controllers: [MockBenchmarkController],
})
class MockBenchmarkModule {}

describe('API Gateway (e2e)', () => {
  let app: INestApplication<App>;
  let mockAuthMicroservice: INestMicroservice;
  let mockDialogMicroservice: INestMicroservice;
  let mockKbMicroservice: INestMicroservice;
  let mockSemanticCacheMicroservice: INestMicroservice;
  let mockLlmMicroservice: INestMicroservice;
  let mockBenchmarkMicroservice: INestMicroservice;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    let authPort: number;
    let dialogPort: number;
    let kbPort: number;
    let cachePort: number;
    let llmPort: number;
    let benchmarkPort: number;
    ({ app: mockAuthMicroservice, port: authPort } =
      await startMockTcpMicroservice(MockAuthModule));
    ({ app: mockDialogMicroservice, port: dialogPort } =
      await startMockTcpMicroservice(MockDialogModule));
    ({ app: mockKbMicroservice, port: kbPort } = await startMockTcpMicroservice(MockKbModule));
    ({ app: mockSemanticCacheMicroservice, port: cachePort } =
      await startMockTcpMicroservice(MockSemanticCacheModule));
    ({ app: mockLlmMicroservice, port: llmPort } = await startMockTcpMicroservice(MockLlmModule));
    ({ app: mockBenchmarkMicroservice, port: benchmarkPort } =
      await startMockTcpMicroservice(MockBenchmarkModule));

    process.env.AUTH_SERVICE_HOST = '127.0.0.1';
    process.env.AUTH_SERVICE_PORT = String(authPort);
    process.env.DIALOG_SERVICE_HOST = '127.0.0.1';
    process.env.DIALOG_SERVICE_PORT = String(dialogPort);
    process.env.KNOWLEDGE_BASE_SERVICE_HOST = '127.0.0.1';
    process.env.KNOWLEDGE_BASE_SERVICE_PORT = String(kbPort);
    process.env.SEMANTIC_CACHE_SERVICE_HOST = '127.0.0.1';
    process.env.SEMANTIC_CACHE_SERVICE_PORT = String(cachePort);
    process.env.LLM_SERVICE_HOST = '127.0.0.1';
    process.env.LLM_SERVICE_PORT = String(llmPort);
    process.env.BENCHMARK_SERVICE_HOST = '127.0.0.1';
    process.env.BENCHMARK_SERVICE_PORT = String(benchmarkPort);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureGatewayApp(app);
    await app.init();
  });

  beforeEach(() => {
    capturedAuthRequests.length = 0;
    capturedDialogRequests.length = 0;
    capturedKbRequests.length = 0;
    capturedCacheRequests.length = 0;
    capturedLlmRequests.length = 0;
    capturedBenchmarkRequests.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await mockAuthMicroservice.close();
    await mockDialogMicroservice.close();
    await mockKbMicroservice.close();
    await mockSemanticCacheMicroservice.close();
    await mockLlmMicroservice.close();
    await mockBenchmarkMicroservice.close();
    process.env = { ...originalEnv };
  });

  it('/health (GET) echoes valid X-Request-Id and generates one when missing or invalid', async () => {
    const generated = await request(app.getHttpServer()).get('/health').expect(200);
    expect(generated.body).toEqual({
      service: ServiceName.API_GATEWAY,
      status: 'ok',
      timestamp: expect.any(String),
    });
    expect(generated.headers['x-request-id']).toMatch(/^[\w.-]{1,128}$/);

    const echoed = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'trace-abc-123')
      .expect(200);
    expect(echoed.headers['x-request-id']).toBe('trace-abc-123');

    const replaced = await request(app.getHttpServer())
      .get('/health')
      .set('x-request-id', 'invalid request id!')
      .expect(200);
    expect(replaced.headers['x-request-id']).not.toBe('invalid request id!');
    expect(replaced.headers['x-request-id']).toMatch(/^[\w.-]{1,128}$/);

    const unauth = await request(app.getHttpServer()).get('/dialogs').expect(401);
    expect(unauth.headers['x-request-id']).toMatch(/^[\w.-]{1,128}$/);
  });

  it('proxies /auth/login over TCP and relays Set-Cookie header', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'alice@example.com', password: 'StrongPassword1!' })
      .expect(200);

    expect(res.body.email).toBe('alice@example.com');
    expect(res.headers['set-cookie']).toBeDefined();
    expect(capturedAuthRequests).toHaveLength(1);
    expect(capturedAuthRequests[0]?.pattern).toBe(SERVICE_TCP_PATTERNS.AUTH_LOGIN);
  });

  it('strips forged x-internal-* headers before forwarding requests over TCP', async () => {
    await request(app.getHttpServer())
      .get('/users')
      .set('x-internal-user-id', 'forged-admin')
      .set('x-internal-user-role', UserRole.ADMIN)
      .set('x-internal-auth-signature', 'deadbeef')
      .expect(403);

    expect(capturedAuthRequests).toHaveLength(1);
    expect(capturedAuthRequests[0]?.payload.headers?.['x-internal-user-id']).toBeUndefined();
    expect(capturedAuthRequests[0]?.payload.headers?.['x-internal-user-role']).toBeUndefined();
    expect(capturedAuthRequests[0]?.payload.headers?.['x-internal-auth-signature']).toBeUndefined();
  });

  it('rejects role escalation payloads at gateway ValidationPipe', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'escalate@example.com',
        password: 'StrongPassword1!',
        role: UserRole.ADMIN,
      })
      .expect(400);
  });

  it('blocks untrusted cross-site state-changing requests via enableCsrfProtection', () => {
    return request(app.getHttpServer())
      .post('/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'alice@example.com', password: 'StrongPassword1!' })
      .expect(403);
  });

  it('requires authentication on /dialogs and attaches signed internal headers over TCP when signed in', async () => {
    await request(app.getHttpServer()).get('/dialogs').expect(401);

    await request(app.getHttpServer())
      .get('/dialogs')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(200);

    expect(capturedDialogRequests).toHaveLength(1);
    expect(capturedDialogRequests[0]?.payload.headers['x-internal-user-id']).toBe(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(capturedDialogRequests[0]?.payload.headers['x-internal-auth-signature']).toBeDefined();
  });

  it('rejects null on non-nullable optional fields while allowing explicit null on parentMessageId', async () => {
    await request(app.getHttpServer())
      .post('/dialogs/11111111-1111-4111-8111-111111111111/messages/stream')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ content: 'Hello', model: null })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({ fixedThreshold: null })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post('/dialogs/11111111-1111-4111-8111-111111111111/messages/stream')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ content: 'Hello', parentMessageId: null })
      .expect(200);
  });

  it('rejects non-free model selection at gateway ValidationPipe', () => {
    return request(app.getHttpServer())
      .post('/dialogs/11111111-1111-4111-8111-111111111111/messages')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ content: 'Hello', model: 'openai/gpt-4o' })
      .expect(400);
  });

  it('streams SSE events from POST /dialogs/:id/messages/stream', async () => {
    const res = await request(app.getHttpServer())
      .post('/dialogs/11111111-1111-4111-8111-111111111111/messages/stream')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ content: 'Hello' })
      .expect(200);

    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.text).toContain('"type":"user_message"');
    expect(res.text).toContain('"type":"delta","delta":"Streamed "');
    expect(res.text).toContain('"type":"delta","delta":"reply"');
    expect(res.text).toContain('"type":"done"');
    expect(capturedDialogRequests).toHaveLength(1);
    expect(capturedDialogRequests[0]?.pattern).toBe(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_STREAM);
  });

  it('forwards PATCH /dialogs/:id, DELETE /dialogs/:id, and POST /dialogs/:id/messages/:messageId/edit', async () => {
    const dialogId = '11111111-1111-4111-8111-111111111111';
    const messageId = '22222222-2222-4222-8222-222222222222';

    const patchRes = await request(app.getHttpServer())
      .patch(`/dialogs/${dialogId}`)
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ title: 'Updated Title' })
      .expect(200);
    expect(patchRes.body.title).toBe('Updated Title');

    const editRes = await request(app.getHttpServer())
      .post(`/dialogs/${dialogId}/messages/${messageId}/edit`)
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ content: 'Edited question' })
      .expect(200);
    expect(editRes.body.userMessage.content).toBe('Edited question');

    const deleteRes = await request(app.getHttpServer())
      .delete(`/dialogs/${dialogId}`)
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(200);
    expect(deleteRes.body).toEqual({ id: dialogId, deleted: true });

    const deleteAllRes = await request(app.getHttpServer())
      .delete('/dialogs')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(200);
    expect(deleteAllRes.body).toEqual({ deletedCount: 2, deleted: true });

    expect(capturedDialogRequests.map((r) => r.pattern)).toEqual([
      SERVICE_TCP_PATTERNS.DIALOGS_UPDATE,
      SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT,
      SERVICE_TCP_PATTERNS.DIALOGS_DELETE,
      SERVICE_TCP_PATTERNS.DIALOGS_DELETE_ALL,
    ]);
  });

  it('enforces RBAC and forwards /knowledge-base/documents and /knowledge-base/search over TCP', async () => {
    await request(app.getHttpServer()).get('/knowledge-base/documents').expect(401);

    await request(app.getHttpServer())
      .post('/knowledge-base/documents')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ title: 'Unauthorized Customer Upload', content: 'Test' })
      .expect(403);

    const listRes = await request(app.getHttpServer())
      .get('/knowledge-base/documents')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(200);
    expect(listRes.body).toEqual([{ id: 'doc-1', title: 'Roaming Policy', status: 'ready' }]);

    const searchRes = await request(app.getHttpServer())
      .post('/knowledge-base/search')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .send({ query: 'EU roaming allowance' })
      .expect(200);
    expect(searchRes.body.hasRelevantContext).toBe(true);
    expect(capturedKbRequests.map((r) => r.pattern)).toEqual([
      SERVICE_TCP_PATTERNS.KB_DOCUMENTS_LIST,
      SERVICE_TCP_PATTERNS.KB_CONTEXT_RETRIEVE,
    ]);
  });

  it('enforces ADMIN RBAC, validates payloads, and proxies /semantic-cache/* over TCP', async () => {
    await request(app.getHttpServer()).get('/semantic-cache/settings').expect(401);

    await request(app.getHttpServer())
      .get('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(403);

    await request(app.getHttpServer())
      .patch('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({ fixedThreshold: 1.5 })
      .expect(400);

    const getRes = await request(app.getHttpServer())
      .get('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(getRes.body.mode).toBe(CacheMode.ADAPTIVE);

    const patchRes = await request(app.getHttpServer())
      .patch('/semantic-cache/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({ mode: CacheMode.FIXED, fixedThreshold: 0.92 })
      .expect(200);
    expect(patchRes.body.mode).toBe(CacheMode.FIXED);

    const statsRes = await request(app.getHttpServer())
      .get('/semantic-cache/stats')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(statsRes.body.totalEntries).toBe(4);

    const docId = '11111111-1111-4111-8111-111111111111';
    const invSourcesRes = await request(app.getHttpServer())
      .post('/semantic-cache/invalidate/sources')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({ documentIds: [docId] })
      .expect(200);
    expect(invSourcesRes.body.invalidatedCount).toBe(2);

    const invCatRes = await request(app.getHttpServer())
      .delete(`/semantic-cache/entries/category/${QueryCategory.BILLING}`)
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(invCatRes.body.scope).toBe('category');

    const clearRes = await request(app.getHttpServer())
      .delete('/semantic-cache/entries')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(clearRes.body.scope).toBe('all');

    expect(capturedCacheRequests.map((r) => r.pattern)).toEqual([
      SERVICE_TCP_PATTERNS.CACHE_SETTINGS_GET,
      SERVICE_TCP_PATTERNS.CACHE_SETTINGS_UPDATE,
      SERVICE_TCP_PATTERNS.CACHE_STATS_GET,
      SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_SOURCES,
      SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_CATEGORY,
      SERVICE_TCP_PATTERNS.CACHE_CLEAR_ALL,
    ]);
  });

  it('enforces ADMIN RBAC and proxies GET /dialogs/stats over TCP', async () => {
    await request(app.getHttpServer()).get('/dialogs/stats').expect(401);

    await request(app.getHttpServer())
      .get('/dialogs/stats')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(403);

    const statsRes = await request(app.getHttpServer())
      .get('/dialogs/stats')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(statsRes.body.totalDialogs).toBe(5);
    expect(statsRes.body.cachedAssistantMessages).toBe(4);
    expect(capturedDialogRequests.map((r) => r.pattern)).toEqual([
      SERVICE_TCP_PATTERNS.DIALOGS_STATS_GET,
    ]);
  });

  it('enforces ADMIN RBAC and proxies /llm/* endpoints over TCP', async () => {
    await request(app.getHttpServer()).get('/llm/providers').expect(401);

    await request(app.getHttpServer())
      .get('/llm/providers')
      .set('Cookie', 'semcache_sid=opaque-test-token')
      .expect(403);

    const listRes = await request(app.getHttpServer())
      .get('/llm/providers')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].type).toBe(LlmProviderType.GEMINI);

    const createRes = await request(app.getHttpServer())
      .post('/llm/providers')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({
        name: 'OpenRouter',
        type: LlmProviderType.OPENROUTER,
        apiKey: 'sk-or-test-key',
      })
      .expect(201);
    expect(createRes.body.hasApiKey).toBe(true);

    const testRes = await request(app.getHttpServer())
      .post('/llm/providers/11111111-1111-4111-8111-111111111111/test')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .send({})
      .expect(200);
    expect(testRes.body.ok).toBe(true);

    const settingsRes = await request(app.getHttpServer())
      .get('/llm/settings')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(settingsRes.body.activeProviderId).toBe('11111111-1111-4111-8111-111111111111');

    expect(capturedLlmRequests.map((r) => r.pattern)).toEqual([
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST,
      SERVICE_TCP_PATTERNS.LLM_SETTINGS_GET,
    ]);
  });

  it('enforces admin-only RBAC and proxies /benchmarks/* over TCP', async () => {
    await request(app.getHttpServer()).get('/benchmarks/dataset').expect(401);

    await request(app.getHttpServer())
      .get('/benchmarks/dataset')
      .set('Cookie', 'semcache_sid=customer-test-token')
      .expect(403);

    const startRes = await request(app.getHttpServer())
      .post('/benchmarks')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .set('Origin', 'http://localhost:5173')
      .send({ totalRequests: 10, modes: [CacheMode.ADAPTIVE] })
      .expect(202);
    expect(startRes.body.id).toBe('22222222-2222-4222-8222-222222222222');
    expect(capturedBenchmarkRequests[0]?.payload.authCookie).toBe('semcache_sid=admin-test-token');
    expect(capturedBenchmarkRequests[0]?.payload.requestOrigin).toBe('http://localhost:5173');

    const getRes = await request(app.getHttpServer())
      .get('/benchmarks/22222222-2222-4222-8222-222222222222')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(getRes.body.status).toBe('completed');
    expect(getRes.body.progressPercent).toBe(100);

    const streamRes = await request(app.getHttpServer())
      .get('/benchmarks/22222222-2222-4222-8222-222222222222/stream')
      .set('Cookie', 'semcache_sid=admin-test-token')
      .expect(200);
    expect(streamRes.headers['content-type']).toContain('text/event-stream');
    expect(streamRes.text).toContain('"type":"done"');
  });

  it('serves OpenAPI JSON at /docs-json and Swagger UI at /docs/', async () => {
    const jsonRes = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(jsonRes.body.openapi).toMatch(/^3\./);
    expect(jsonRes.body.info?.title).toBe('SemCache API Gateway');
    expect(jsonRes.body.components?.securitySchemes?.sessionCookie).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
    });
    expect(jsonRes.body.paths['/docs-json']).toBeDefined();
    expect(jsonRes.body.paths['/health']).toBeDefined();
    expect(jsonRes.body.paths['/metrics']).toBeDefined();
    expect(jsonRes.body.paths['/auth/login']).toBeDefined();
    expect(jsonRes.body.paths['/dialogs/{id}/messages/stream']).toBeDefined();
    expect(jsonRes.body.paths['/knowledge-base/documents']).toBeDefined();
    expect(jsonRes.body.paths['/semantic-cache/settings']).toBeDefined();
    expect(jsonRes.body.paths['/dialogs/stats']).toBeDefined();
    expect(Object.keys(jsonRes.body.components?.schemas ?? {})).toEqual(
      expect.arrayContaining([
        'GatewayRegisterDto',
        'UserResponseSwaggerDto',
        'SendMessageResponseSwaggerDto',
        'SemanticCacheSettingsResponseSwaggerDto',
        'DialogStatsResponseSwaggerDto',
      ]),
    );

    const uiRes = await request(app.getHttpServer()).get('/docs/').expect(200);
    expect(uiRes.text).toContain('Swagger UI');
  });
});
