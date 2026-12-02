import type { INestMicroservice } from '@nestjs/common';
import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import type { ClientProxy } from '@nestjs/microservices';
import { Test, type TestingModule } from '@nestjs/testing';
import { extractRpcErrorPayload } from '@semcache/shared-config';
import {
  createE2eSignedHeaders,
  createTcpMicroserviceTestClient,
  expectRpcErrorStatus,
} from '@semcache/shared-config/testing';
import type {
  LlmChatStreamEventDto,
  LlmProviderResponseDto,
  LlmRoutingConfigResponseDto,
  TestLlmProviderResponseDto,
} from '@semcache/shared-dtos';
import {
  ChatMessageRole,
  LlmProviderType,
  SERVICE_TCP_PATTERNS,
  ServiceName,
  UserRole,
} from '@semcache/shared-types';
import { firstValueFrom, toArray } from 'rxjs';
import { AppModule } from '../src/app.module';
import { LLM_PG_POOL } from '../src/db/database.module';
import { LlmProviderClientFactory } from '../src/llm/provider-client.factory';
import { LlmConfigRepository } from '../src/providers/llm-config.repository';
import { InMemoryLlmConfigRepository } from './in-memory-llm-config.repository';

describe('LLM Service (TCP e2e)', () => {
  let app: INestMicroservice;
  let client: ClientProxy;
  const originalEnv = { ...process.env };
  const secret = 'test-internal-service-secret-32-chars';
  const encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  beforeEach(async () => {
    process.env.NODE_ENV = 'test';
    process.env.INTERNAL_SERVICE_SECRET = secret;
    process.env.ENCRYPTION_KEY = encryptionKey;
    process.env.FALLBACK_LLM_PROVIDER = 'openrouter';
    process.env.FALLBACK_LLM_MODEL = 'openrouter/free';
    process.env.FALLBACK_LLM_API_KEY = 'sk-or-e2e-test-key';
    delete process.env.FALLBACK_LLM_BASE_URL;

    const fakeModel = new FakeModel(() => ({
      text: 'Mocked free assistant response',
      usage: { inputTokens: 15, outputTokens: 7 },
    }));

    const moduleFixture: TestingModule = await overrideModels(
      Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(LlmConfigRepository)
        .useClass(InMemoryLlmConfigRepository)
        .overrideProvider(LLM_PG_POOL)
        .useValue({ end: jest.fn().mockResolvedValue(undefined) })
        .overrideProvider(LlmProviderClientFactory)
        .useValue({
          createLanguageModel: () => fakeModel,
        }),
      {
        default: fakeModel,
      },
    ).compile();

    ({ app, client } = await createTcpMicroserviceTestClient(moduleFixture));
  });

  afterEach(async () => {
    await client.close();
    await app.close();
    process.env = { ...originalEnv };
  });

  it('app.health returns ServiceName.LLM_SERVICE health status', async () => {
    const res = await firstValueFrom(client.send(SERVICE_TCP_PATTERNS.APP_HEALTH, {}));
    expect(res).toEqual({
      service: ServiceName.LLM_SERVICE,
      status: 'ok',
      timestamp: expect.any(String),
    });
  });

  it('llm.chat returns completion for free OpenRouter model', async () => {
    const res = await firstValueFrom(
      client.send(SERVICE_TCP_PATTERNS.LLM_CHAT, {
        model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        messages: [
          { role: ChatMessageRole.SYSTEM, content: 'You are a helpful support assistant.' },
          { role: ChatMessageRole.USER, content: 'How do I reset my password?' },
        ],
      }),
    );

    expect(res).toEqual({
      content: 'Mocked free assistant response',
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      latencyMs: expect.any(Number),
      usage: {
        promptTokens: 15,
        completionTokens: 7,
        totalTokens: 22,
      },
    });
  });

  async function expectPaidModelRejected(pattern: string, stream: boolean): Promise<void> {
    let caughtError: unknown;
    try {
      const obs = client.send(pattern, {
        model: 'openai/gpt-4o',
        messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
      });
      await firstValueFrom(stream ? obs.pipe(toArray()) : obs);
    } catch (error) {
      caughtError = error;
    }

    const rpcError = extractRpcErrorPayload(caughtError);
    expect(rpcError?.statusCode).toBe(400);
    expect(JSON.stringify(rpcError)).toContain('Only free OpenRouter models');
  }

  it('llm.chat rejects paid models with 400 Bad Request RPC error', async () => {
    await expectPaidModelRejected(SERVICE_TCP_PATTERNS.LLM_CHAT, false);
  });

  it('llm.chat.stream emits delta chunks and final done event over TCP', async () => {
    const events = await firstValueFrom(
      client
        .send<LlmChatStreamEventDto>(SERVICE_TCP_PATTERNS.LLM_CHAT_STREAM, {
          model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
          messages: [{ role: ChatMessageRole.USER, content: 'Stream test' }],
        })
        .pipe(toArray()),
    );

    const deltas = events.filter((event) => event.type === 'delta');
    const done = events.find((event) => event.type === 'done');

    expect(deltas.length).toBeGreaterThan(0);
    expect(deltas.map((event) => event.delta).join('')).toBe('Mocked free assistant response');
    expect(done).toEqual({
      type: 'done',
      completion: {
        content: 'Mocked free assistant response',
        model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        latencyMs: expect.any(Number),
        usage: {
          promptTokens: 15,
          completionTokens: 7,
          totalTokens: 22,
        },
      },
    });
  });

  it('llm.chat.stream rejects paid models with 400 Bad Request RPC error', async () => {
    await expectPaidModelRejected(SERVICE_TCP_PATTERNS.LLM_CHAT_STREAM, true);
  });

  it('enforces admin authorization and supports full dynamic LLM provider lifecycle over TCP', async () => {
    const customerHeaders = createE2eSignedHeaders(UserRole.CUSTOMER, 'sess-cust', secret);
    const adminHeaders = createE2eSignedHeaders(UserRole.ADMIN, 'sess-admin', secret);

    await expectRpcErrorStatus(client, SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST, {}, 401);
    await expectRpcErrorStatus(
      client,
      SERVICE_TCP_PATTERNS.LLM_PROVIDERS_LIST,
      { headers: customerHeaders },
      403,
    );

    const created = await firstValueFrom(
      client.send<LlmProviderResponseDto>(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_CREATE, {
        headers: adminHeaders,
        body: {
          name: 'Google Gemini',
          type: LlmProviderType.GEMINI,
          apiKey: 'AIzaSyE2eSecretKey',
          models: [{ modelId: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash' }],
        },
      }),
    );

    expect(created.hasApiKey).toBe(true);
    expect(JSON.stringify(created)).not.toContain('AIzaSyE2eSecretKey');
    expect(created.models).toHaveLength(1);

    const routing = await firstValueFrom(
      client.send<LlmRoutingConfigResponseDto>(SERVICE_TCP_PATTERNS.LLM_SETTINGS_UPDATE, {
        headers: adminHeaders,
        body: {
          activeProviderId: created.id,
          activeModelId: created.models[0].id,
        },
      }),
    );
    expect(routing.activeProviderId).toBe(created.id);

    const testRes = await firstValueFrom(
      client.send<TestLlmProviderResponseDto>(SERVICE_TCP_PATTERNS.LLM_PROVIDERS_TEST, {
        headers: adminHeaders,
        providerId: created.id,
        body: {},
      }),
    );
    expect(testRes.ok).toBe(true);
    expect(testRes.modelId).toBe('gemini-2.5-flash');

    const chatRes = await firstValueFrom(
      client.send<{ content: string; model: string }>(SERVICE_TCP_PATTERNS.LLM_CHAT, {
        messages: [{ role: ChatMessageRole.USER, content: 'Hello Gemini' }],
      }),
    );
    expect(chatRes.content).toBe('Mocked free assistant response');
    expect(chatRes.model).toBe('gemini-2.5-flash');
  });
});
