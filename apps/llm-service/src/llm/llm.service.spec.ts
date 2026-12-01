import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AiModule, AiService } from '@nestjs/ai';
import { FakeModel, overrideModels, providerError } from '@nestjs/ai/testing';
import { Test, type TestingModule } from '@nestjs/testing';
import { SharedConfigModule, createValidatedConfigService } from '@semcache/shared-config';
import { ChatMessageRole, LlmProviderType } from '@semcache/shared-types';
import { firstValueFrom, toArray } from 'rxjs';
import { InMemoryLlmConfigRepository } from '../../test/in-memory-llm-config.repository';
import { llmEnvSchema } from '../config/llm.env';
import { ApiKeyCryptoService } from '../crypto/api-key-crypto.service';
import { LLM_PG_POOL } from '../db/database.module';
import { LlmConfigRepository } from '../providers/llm-config.repository';
import { LlmModule } from './llm.module';
import { LM_STUDIO_PROVIDER, LlmService } from './llm.service';
import { LlmProviderClientFactory } from './provider-client.factory';

describe('LlmService', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  async function createLlmTestService(
    fake?: FakeModel,
  ): Promise<{ service: LlmService; moduleRef: TestingModule }> {
    process.env.NODE_ENV = 'test';
    delete process.env.BOOTSTRAP_LLM_API_KEY;
    process.env.BOOTSTRAP_LLM_PROVIDER = 'openrouter';
    process.env.BOOTSTRAP_LLM_MODEL = 'openrouter/free';

    const builder = Test.createTestingModule({
      imports: [
        SharedConfigModule.forRoot({ schema: llmEnvSchema, ignoreEnvFile: true }),
        LlmModule,
      ],
    })
      .overrideProvider(LlmConfigRepository)
      .useClass(InMemoryLlmConfigRepository)
      .overrideProvider(LLM_PG_POOL)
      .useValue({ end: jest.fn().mockResolvedValue(undefined) });
    const moduleRef = await (fake ? overrideModels(builder, { default: fake }) : builder).compile();
    return { service: moduleRef.get(LlmService), moduleRef };
  }

  it('generates completion using default free model and FakeModel override', async () => {
    process.env.BOOTSTRAP_LLM_MODEL = 'openrouter/free';

    const fake = new FakeModel([
      {
        text: 'Hello! How can I help you today?',
        usage: { inputTokens: 12, outputTokens: 8 },
      },
    ]);

    const { service, moduleRef } = await createLlmTestService(fake);
    const result = await service.generateChatCompletion({
      messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
    });

    expect(result).toEqual({
      content: 'Hello! How can I help you today?',
      model: 'openrouter/free',
      latencyMs: expect.any(Number),
      usage: {
        promptTokens: 12,
        completionTokens: 8,
        totalTokens: 20,
      },
    });
    expect(fake.lastCall?.lastUserMessage).toBe('Hi');
    await moduleRef.close();
  });

  it('extracts system messages into instructions instead of passing them in messages', async () => {
    process.env.BOOTSTRAP_LLM_MODEL = 'openrouter/free';

    const fake = new FakeModel(['Here is how to reset your password.']);
    const { service, moduleRef } = await createLlmTestService(fake);
    const result = await service.generateChatCompletion({
      messages: [
        { role: ChatMessageRole.SYSTEM, content: 'You are a helpful support assistant.' },
        { role: ChatMessageRole.USER, content: 'How do I reset my password?' },
      ],
    });

    expect(result.content).toBe('Here is how to reset your password.');
    expect(fake.lastCall?.instructions).toBe('You are a helpful support assistant.');
    expect(fake.lastCall?.lastUserMessage).toBe('How do I reset my password?');
    await moduleRef.close();
  });

  it('rejects requests containing only system messages', async () => {
    const { service, moduleRef } = await createLlmTestService();

    await expect(
      service.generateChatCompletion({
        messages: [{ role: ChatMessageRole.SYSTEM, content: 'System only' }],
      }),
    ).rejects.toThrow(BadRequestException);

    await moduleRef.close();
  });

  it('rejects non-free OpenRouter models at request time', async () => {
    const { service, moduleRef } = await createLlmTestService();

    await expect(
      service.generateChatCompletion({
        model: 'openai/gpt-4o',
        messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
      }),
    ).rejects.toThrow(BadRequestException);

    await moduleRef.close();
  });

  it('throws ServiceUnavailableException outside test mode when DB has no providers and BOOTSTRAP_LLM_API_KEY is missing', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.BOOTSTRAP_LLM_API_KEY;

    const moduleRef = await Test.createTestingModule({
      imports: [
        SharedConfigModule.forRoot({ schema: llmEnvSchema, ignoreEnvFile: true }),
        AiModule.forRoot({
          models: { default: new FakeModel(['unused']) },
        }),
      ],
      providers: [LlmProviderClientFactory, LlmService],
    }).compile();

    const service = moduleRef.get(LlmService);
    await expect(
      service.generateChatCompletion({
        messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
      }),
    ).rejects.toThrow(ServiceUnavailableException);

    await moduleRef.close();
  });

  it('uses bootstrap config directly when DB has no providers', async () => {
    process.env.NODE_ENV = 'development';
    process.env.BOOTSTRAP_LLM_PROVIDER = 'gemini';
    process.env.BOOTSTRAP_LLM_MODEL = 'gemini-2.5-flash';
    process.env.BOOTSTRAP_LLM_API_KEY = 'AIzaSyBootstrapKey';

    const repo = new InMemoryLlmConfigRepository();
    const crypto = new ApiKeyCryptoService({ get: () => '' } as never);
    const bootstrapFake = new FakeModel(['unused-bootstrap']);
    const createLanguageModel = jest.fn().mockReturnValue(bootstrapFake);
    const generateTextMock = jest.fn().mockResolvedValue({
      text: 'Bootstrap Gemini response',
      finishReason: 'stop',
      steps: [],
      usage: { inputTokens: 6, outputTokens: 3, totalTokens: 9 },
      toolCalls: [],
      toolResults: [],
      responseMessages: [],
      model: { provider: 'google.generative-ai', modelId: 'gemini-2.5-flash' },
    });

    const service = new LlmService(
      { generateText: generateTextMock } as unknown as AiService,
      createValidatedConfigService(llmEnvSchema, { loadEnvFiles: false }),
      null,
      repo as never,
      crypto,
      { createLanguageModel } as unknown as LlmProviderClientFactory,
    );

    const result = await service.generateChatCompletion({
      messages: [{ role: ChatMessageRole.USER, content: 'Hello' }],
    });

    expect(createLanguageModel).toHaveBeenCalledWith({
      type: LlmProviderType.GEMINI,
      apiKey: 'AIzaSyBootstrapKey',
      baseUrl: null,
      modelId: 'gemini-2.5-flash',
    });
    expect(result.content).toBe('Bootstrap Gemini response');
    expect(result.model).toBe('gemini-2.5-flash');
  });

  it('wraps upstream provider errors into BadGatewayException', async () => {
    const fake = new FakeModel([
      providerError(500, { message: 'OpenRouter down' }),
      providerError(500, { message: 'OpenRouter down' }),
    ]);
    const { service, moduleRef } = await createLlmTestService(fake);
    await expect(
      service.generateChatCompletion({
        messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
      }),
    ).rejects.toThrow(BadGatewayException);

    await moduleRef.close();
  });

  it('passes selected custom free model directly via bootstrap config without falling back to openrouter/free', async () => {
    process.env.NODE_ENV = 'test';
    process.env.BOOTSTRAP_LLM_PROVIDER = 'openrouter';
    process.env.BOOTSTRAP_LLM_API_KEY = 'sk-or-test-key';
    process.env.BOOTSTRAP_LLM_MODEL = 'openrouter/free';

    const fakeCustomModel = new FakeModel(['unused']);
    const generateTextMock = jest.fn().mockResolvedValue({
      text: 'Direct custom model response',
      finishReason: 'stop',
      steps: [],
      usage: {
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15,
        cachedInputTokens: 0,
        reasoningTokens: 0,
      },
      toolCalls: [],
      toolResults: [],
      responseMessages: [],
      model: {
        provider: 'openrouter.chat',
        modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [SharedConfigModule.forRoot({ schema: llmEnvSchema, ignoreEnvFile: true })],
      providers: [
        {
          provide: AiService,
          useValue: { generateText: generateTextMock },
        },
        {
          provide: LlmProviderClientFactory,
          useValue: { createLanguageModel: jest.fn().mockReturnValue(fakeCustomModel) },
        },
        LlmService,
      ],
    }).compile();

    const service = moduleRef.get(LlmService);
    const result = await service.generateChatCompletion({
      model: 'nvidia/nemotron-3-ultra-550b-a55b:free',
      messages: [{ role: ChatMessageRole.USER, content: 'Hello' }],
    });

    expect(generateTextMock).toHaveBeenCalledWith({
      model: fakeCustomModel,
      timeout: 180_000,
      messages: [{ role: 'user', content: 'Hello' }],
    });
    expect(result.model).toBe('nvidia/nemotron-3-ultra-550b-a55b:free');
    await moduleRef.close();
  });

  it('defaults LLM_TIMEOUT_MS to 180000ms and allows override', () => {
    delete process.env.LLM_TIMEOUT_MS;
    const defaultConfig = createValidatedConfigService(llmEnvSchema, {
      loadEnvFiles: false,
    });
    expect(defaultConfig.getOrThrow('LLM_TIMEOUT_MS')).toBe(180_000);

    process.env.LLM_TIMEOUT_MS = '240000';
    const overrideConfig = createValidatedConfigService(llmEnvSchema, {
      loadEnvFiles: false,
    });
    expect(overrideConfig.getOrThrow('LLM_TIMEOUT_MS')).toBe(240_000);

    process.env.LLM_TIMEOUT_MS = '0';
    expect(() => createValidatedConfigService(llmEnvSchema, { loadEnvFiles: false })).toThrow(
      /LLM_TIMEOUT_MS must be a positive integer/,
    );
  });

  it('streams delta chunks and a final done event via streamChatCompletion', async () => {
    process.env.BOOTSTRAP_LLM_MODEL = 'openrouter/free';

    const fake = new FakeModel([
      {
        text: 'Hello from stream!',
        usage: { inputTokens: 11, outputTokens: 4 },
      },
    ]);

    const { service, moduleRef } = await createLlmTestService(fake);
    const events = await firstValueFrom(
      service
        .streamChatCompletion({
          messages: [{ role: ChatMessageRole.USER, content: 'Stream please' }],
        })
        .pipe(toArray()),
    );

    const deltas = events.filter((event) => event.type === 'delta');
    const done = events.find((event) => event.type === 'done');

    expect(deltas.length).toBeGreaterThan(0);
    expect(deltas.map((event) => event.delta).join('')).toBe('Hello from stream!');
    expect(done).toEqual({
      type: 'done',
      completion: {
        content: 'Hello from stream!',
        model: 'openrouter/free',
        latencyMs: expect.any(Number),
        usage: {
          promptTokens: 11,
          completionTokens: 4,
          totalTokens: 15,
        },
      },
    });
    expect(fake.lastCall?.stream).toBe(true);
    await moduleRef.close();
  });

  it('emits BadRequestException on streamChatCompletion for non-free models', async () => {
    const { service, moduleRef } = await createLlmTestService();

    await expect(
      firstValueFrom(
        service
          .streamChatCompletion({
            model: 'openai/gpt-4o',
            messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
          })
          .pipe(toArray()),
      ),
    ).rejects.toThrow(BadRequestException);

    await moduleRef.close();
  });

  it('wraps upstream provider stream errors into BadGatewayException', async () => {
    const fake = new FakeModel([
      providerError(500, { message: 'Stream down' }),
      providerError(500, { message: 'Stream down' }),
    ]);
    const { service, moduleRef } = await createLlmTestService(fake);
    await expect(
      firstValueFrom(
        service
          .streamChatCompletion({
            messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
          })
          .pipe(toArray()),
      ),
    ).rejects.toThrow(BadGatewayException);

    await moduleRef.close();
  });

  async function runLmStudioChatTest(options: {
    providerEnv: string;
    model: string;
    replyText: string;
    prompt: string;
  }) {
    process.env.LLM_PROVIDER = options.providerEnv;
    process.env.LM_STUDIO_BASE_URL = 'http://localhost:1234/v1';
    process.env.LM_STUDIO_DEFAULT_MODEL = 'support-llm';

    const fakeLmModel = new FakeModel(['unused']);
    const chatModelMock = jest.fn().mockReturnValue(fakeLmModel);
    const generateTextMock = jest.fn().mockResolvedValue({
      text: options.replyText,
      finishReason: 'stop',
      steps: [],
      usage: { inputTokens: 8, outputTokens: 5, totalTokens: 13 },
      toolCalls: [],
      toolResults: [],
      responseMessages: [],
      model: { provider: 'lmstudio.chat', modelId: options.model },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [SharedConfigModule.forRoot({ schema: llmEnvSchema, ignoreEnvFile: true })],
      providers: [
        { provide: AiService, useValue: { generateText: generateTextMock } },
        { provide: LM_STUDIO_PROVIDER, useValue: { chatModel: chatModelMock } },
        LlmService,
      ],
    }).compile();

    const service = moduleRef.get(LlmService);
    const result = await service.generateChatCompletion({
      model: options.model,
      messages: [{ role: ChatMessageRole.USER, content: options.prompt }],
    });
    await moduleRef.close();

    return { result, fakeLmModel, chatModelMock, generateTextMock };
  }

  it('routes requests to LM Studio without OpenRouter API key when LLM_PROVIDER=lmstudio', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.OPENROUTER_API_KEY;

    const { result, fakeLmModel, generateTextMock } = await runLmStudioChatTest({
      providerEnv: 'lmstudio',
      model: 'qwen/qwen3-1.7b',
      replyText: 'Local LM Studio reply',
      prompt: 'Check EU roaming',
    });

    expect(result.content).toBe('Local LM Studio reply');
    expect(result.model).toBe('qwen/qwen3-1.7b');
    expect(generateTextMock).toHaveBeenCalledWith({
      model: fakeLmModel,
      messages: [{ role: 'user', content: 'Check EU roaming' }],
    });
  });

  it('routes explicit local model requests to LM Studio even when LLM_PROVIDER=openrouter', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.BOOTSTRAP_LLM_API_KEY;

    const { result, chatModelMock } = await runLmStudioChatTest({
      providerEnv: 'openrouter',
      model: 'support-llm',
      replyText: 'Routed local model reply',
      prompt: 'APN settings?',
    });

    expect(chatModelMock).toHaveBeenCalledWith('support-llm');
    expect(result.content).toBe('Routed local model reply');
  });

  it('dynamically routes to OpenRouter and Gemini from PostgreSQL without restart and supports fallback', async () => {
    const hexKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.NODE_ENV = 'development';
    process.env.ENCRYPTION_KEY = hexKey;

    const repo = new InMemoryLlmConfigRepository();
    const crypto = new ApiKeyCryptoService({ get: () => hexKey } as never);

    const openRouterProvider = await repo.createProvider({
      name: 'OpenRouter',
      type: LlmProviderType.OPENROUTER,
      baseUrl: null,
      encryptedApiKey: crypto.encrypt('sk-or-secret-key'),
      enabled: true,
      timeoutMs: 30_000,
      models: [{ modelId: 'openrouter/free', displayName: 'OpenRouter Free', enabled: true }],
    });
    const geminiProvider = await repo.createProvider({
      name: 'Google Gemini',
      type: LlmProviderType.GEMINI,
      baseUrl: null,
      encryptedApiKey: crypto.encrypt('AIzaSyGeminiSecret'),
      enabled: true,
      timeoutMs: 45_000,
      models: [{ modelId: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', enabled: true }],
    });

    await repo.upsertRoutingConfig({
      activeProviderId: openRouterProvider.id,
      activeModelId: openRouterProvider.models[0].id,
      fallbackProviderId: geminiProvider.id,
      fallbackModelId: geminiProvider.models[0].id,
      updatedBy: 'admin-1',
    });

    const openRouterFake = new FakeModel(['unused-or']);
    const geminiFake = new FakeModel(['unused-gemini']);
    const createLanguageModel = jest.fn(({ type }) =>
      type === LlmProviderType.GEMINI ? geminiFake : openRouterFake,
    );

    const generateTextMock = jest.fn().mockImplementation(async (opts: { model: unknown }) => ({
      text: opts.model === geminiFake ? 'Hello from Gemini' : 'Hello from OpenRouter',
      finishReason: 'stop',
      steps: [],
      usage: { inputTokens: 5, outputTokens: 4, totalTokens: 9 },
      toolCalls: [],
      toolResults: [],
      responseMessages: [],
      model: {
        provider: opts.model === geminiFake ? 'google.generative-ai' : 'openrouter',
        modelId: opts.model === geminiFake ? 'gemini-2.5-flash' : 'openrouter/free',
      },
    }));

    const streamTextMock = jest.fn().mockImplementation((opts: { model: unknown }) => ({
      abort: jest.fn(),
      textStream: (async function* () {
        yield opts.model === geminiFake ? 'Gemini ' : 'OpenRouter ';
        yield 'stream';
      })(),
      result: Promise.resolve({
        text: opts.model === geminiFake ? 'Gemini stream' : 'OpenRouter stream',
        finishReason: 'stop',
        steps: [],
        usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 },
        toolCalls: [],
        toolResults: [],
        responseMessages: [],
        model: {
          provider: opts.model === geminiFake ? 'google.generative-ai' : 'openrouter',
          modelId: opts.model === geminiFake ? 'gemini-2.5-flash' : 'openrouter/free',
        },
      }),
    }));

    const service = new LlmService(
      { generateText: generateTextMock, streamText: streamTextMock } as unknown as AiService,
      createValidatedConfigService(llmEnvSchema, { loadEnvFiles: false }),
      null,
      repo as never,
      crypto,
      { createLanguageModel } as unknown as LlmProviderClientFactory,
    );

    // 1. Active OpenRouter + Gemini fallback
    const first = await service.generateChatCompletion({
      messages: [{ role: ChatMessageRole.USER, content: 'Hi' }],
    });
    expect(first.content).toBe('Hello from OpenRouter');
    expect(generateTextMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model: openRouterFake,
        fallback: geminiFake,
        timeout: 30_000,
      }),
    );

    // 2. Switch active provider to Gemini immediately without restarting service
    await repo.upsertRoutingConfig({
      activeProviderId: geminiProvider.id,
      activeModelId: geminiProvider.models[0].id,
      fallbackProviderId: null,
      fallbackModelId: null,
      updatedBy: 'admin-1',
    });

    const second = await service.generateChatCompletion({
      messages: [{ role: ChatMessageRole.USER, content: 'Hi again' }],
    });
    expect(second.content).toBe('Hello from Gemini');
    expect(second.model).toBe('gemini-2.5-flash');
    expect(generateTextMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model: geminiFake,
        timeout: 45_000,
      }),
    );

    // 3. Stream using Gemini
    const streamEvents = await firstValueFrom(
      service
        .streamChatCompletion({
          messages: [{ role: ChatMessageRole.USER, content: 'Stream Gemini' }],
        })
        .pipe(toArray()),
    );
    expect(
      streamEvents
        .filter((e) => e.type === 'delta')
        .map((e) => e.delta)
        .join(''),
    ).toBe('Gemini stream');
    expect(streamEvents.find((e) => e.type === 'done')).toMatchObject({
      type: 'done',
      completion: { content: 'Gemini stream', model: 'gemini-2.5-flash' },
    });

    // 4. Redacts decrypted API key from upstream error messages
    generateTextMock.mockRejectedValueOnce(
      new Error('401 Invalid key AIzaSyGeminiSecret on request'),
    );
    await expect(
      service.generateChatCompletion({
        messages: [{ role: ChatMessageRole.USER, content: 'Fail' }],
      }),
    ).rejects.toThrow(/\[REDACTED\]/);
  });
});
