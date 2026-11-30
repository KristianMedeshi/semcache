import { randomUUID } from 'node:crypto';
import type { AddressInfo, Server } from 'node:net';
import { Controller, type INestMicroservice, Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  type ClientProxy,
  MessagePattern,
  type MicroserviceOptions,
  Payload,
  Transport,
} from '@nestjs/microservices';
import { Test, type TestingModule } from '@nestjs/testing';
import { createSignedInternalHeaders, extractRpcErrorPayload } from '@semcache/shared-config';
import {
  createTcpMicroserviceTestClient,
  startMockTcpMicroservice,
} from '@semcache/shared-config/testing';
import type {
  DialogMessageResponseDto,
  DialogMessageStreamEventDto,
  DialogResponseDto,
  DialogStatsResponseDto,
  LlmChatCompletionResponseDto,
  LlmChatStreamEventDto,
  LlmTokenUsageDto,
  RetrieveKnowledgeContextResponseDto,
  SendMessageResponseDto,
} from '@semcache/shared-dtos';
import {
  ChatMessageRole,
  QueryCategory,
  SERVICE_TCP_PATTERNS,
  ServiceName,
  UserRole,
} from '@semcache/shared-types';
import { type Observable, firstValueFrom, of, toArray } from 'rxjs';
import { AppModule } from '../src/app.module';
import { DIALOG_PG_POOL } from '../src/db/database.module';
import {
  DEFAULT_DIALOG_TITLE,
  DialogsRepository,
  type InsertDialogMessageInput,
} from '../src/dialogs/dialogs.repository';
import { createMockDialogMessage } from './dialog-test-helpers';

@Controller()
class MockLlmController {
  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_CHAT)
  chat(@Payload() payload: { model?: string }): LlmChatCompletionResponseDto {
    return {
      content: 'Assistant answer via mocked LLM service',
      model: payload.model ?? 'openrouter/free',
      latencyMs: 85,
      usage: { promptTokens: 20, completionTokens: 6, totalTokens: 26 },
    };
  }

  @MessagePattern(SERVICE_TCP_PATTERNS.LLM_CHAT_STREAM)
  streamChat(@Payload() payload: { model?: string }): Observable<LlmChatStreamEventDto> {
    return of<LlmChatStreamEventDto[]>(
      { type: 'delta', delta: 'Streamed ' },
      { type: 'delta', delta: 'assistant answer' },
      {
        type: 'done',
        completion: {
          content: 'Streamed assistant answer',
          model: payload.model ?? 'openrouter/free',
          latencyMs: 90,
          usage: { promptTokens: 18, completionTokens: 4, totalTokens: 22 },
        },
      },
    );
  }
}

@Module({
  controllers: [MockLlmController],
})
class MockLlmModule {}

const capturedKbQueries: string[] = [];

@Controller()
class MockKbController {
  @MessagePattern(SERVICE_TCP_PATTERNS.KB_CONTEXT_RETRIEVE)
  retrieve(@Payload() payload: { body?: { query?: string } }): RetrieveKnowledgeContextResponseDto {
    const query = payload.body?.query ?? '';
    capturedKbQueries.push(query);
    return {
      query,
      hasRelevantContext: true,
      formattedContext:
        '[Source 1: Billing Policy | Category: billing | Section Chunk #1]\nInvoices are issued on the 1st of each month.',
      results: [],
      sources: [
        {
          documentId: 'kb-doc-1',
          documentTitle: 'Billing Policy',
          fileName: 'billing.md',
          category: QueryCategory.BILLING,
          chunkId: 'kb-chunk-1',
          chunkIndex: 0,
        },
      ],
    };
  }
}

@Module({
  controllers: [MockKbController],
})
class MockKbModule {}

@Injectable()
class InMemoryDialogsRepository {
  private readonly dialogRows = new Map<string, DialogResponseDto>();
  private readonly messageRows = new Map<string, DialogMessageResponseDto[]>();

  async createDialog(userId: string, title?: string): Promise<DialogResponseDto> {
    const now = new Date().toISOString();
    const dialog: DialogResponseDto = {
      id: randomUUID(),
      userId,
      title: title && title.trim().length > 0 ? title.trim() : DEFAULT_DIALOG_TITLE,
      createdAt: now,
      updatedAt: now,
    };
    this.dialogRows.set(dialog.id, dialog);
    this.messageRows.set(dialog.id, []);
    return dialog;
  }

  async findDialogsByUser(userId: string): Promise<DialogResponseDto[]> {
    return [...this.dialogRows.values()].filter((d) => d.userId === userId);
  }

  async findDialogByIdForUser(dialogId: string, userId: string): Promise<DialogResponseDto | null> {
    const dialog = this.dialogRows.get(dialogId);
    return dialog && dialog.userId === userId ? dialog : null;
  }

  async findMessagesByDialog(dialogId: string): Promise<DialogMessageResponseDto[]> {
    return [...(this.messageRows.get(dialogId) ?? [])];
  }

  async findMessageByIdForDialog(
    dialogId: string,
    messageId: string,
  ): Promise<DialogMessageResponseDto | null> {
    const messages = this.messageRows.get(dialogId) ?? [];
    return messages.find((m) => m.id === messageId) ?? null;
  }

  async insertMessage(input: InsertDialogMessageInput): Promise<DialogMessageResponseDto> {
    const msg = createMockDialogMessage(randomUUID(), input);
    const existing = this.messageRows.get(input.dialogId) ?? [];
    existing.push(msg);
    this.messageRows.set(input.dialogId, existing);
    return msg;
  }

  async updateDialogTitle(
    dialogId: string,
    userId: string,
    title: string,
  ): Promise<DialogResponseDto | null> {
    const dialog = this.dialogRows.get(dialogId);
    if (!dialog || dialog.userId !== userId) {
      return null;
    }
    const updated: DialogResponseDto = {
      ...dialog,
      title: title.trim(),
      updatedAt: new Date().toISOString(),
    };
    this.dialogRows.set(dialogId, updated);
    return updated;
  }

  async deleteDialog(dialogId: string, userId: string): Promise<boolean> {
    const dialog = this.dialogRows.get(dialogId);
    if (!dialog || dialog.userId !== userId) {
      return false;
    }
    this.messageRows.delete(dialogId);
    return this.dialogRows.delete(dialogId);
  }

  async deleteAllDialogsByUser(userId: string): Promise<number> {
    let deletedCount = 0;
    for (const [id, dialog] of this.dialogRows.entries()) {
      if (dialog.userId === userId) {
        this.dialogRows.delete(id);
        this.messageRows.delete(id);
        deletedCount += 1;
      }
    }
    return deletedCount;
  }

  async touchDialog(dialogId: string, title?: string): Promise<DialogResponseDto> {
    const dialog = this.dialogRows.get(dialogId);
    if (!dialog) {
      throw new Error('Dialog not found');
    }
    const updated: DialogResponseDto = {
      ...dialog,
      title: title ?? dialog.title,
      updatedAt: new Date().toISOString(),
    };
    this.dialogRows.set(dialogId, updated);
    return updated;
  }

  async getStats(): Promise<DialogStatsResponseDto> {
    const allDialogs = [...this.dialogRows.values()];
    const allMessages = [...this.messageRows.values()].flat();
    const userMessages = allMessages.filter((m) => m.role === ChatMessageRole.USER);
    const assistantMessages = allMessages.filter((m) => m.role === ChatMessageRole.ASSISTANT);
    const cachedAssistantMessages = assistantMessages.filter((m) => m.model === 'semantic-cache');
    const llmAssistantMessages = assistantMessages.filter((m) => m.model !== 'semantic-cache');

    const avg = (items: DialogMessageResponseDto[]): number | null => {
      const latencies = items
        .map((m) => m.latencyMs)
        .filter((v): v is number => typeof v === 'number');
      if (latencies.length === 0) {
        return null;
      }
      return Math.round(latencies.reduce((sum, v) => sum + v, 0) / latencies.length);
    };

    const recentDialogs = [...allDialogs]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5)
      .map((d) => ({
        id: d.id,
        userId: d.userId,
        title: d.title,
        messageCount: (this.messageRows.get(d.id) ?? []).length,
        updatedAt: d.updatedAt,
      }));

    return {
      totalDialogs: allDialogs.length,
      activeUsersCount: new Set(allDialogs.map((d) => d.userId)).size,
      totalMessages: allMessages.length,
      userMessages: userMessages.length,
      assistantMessages: assistantMessages.length,
      cachedAssistantMessages: cachedAssistantMessages.length,
      llmAssistantMessages: llmAssistantMessages.length,
      cacheHitRate:
        assistantMessages.length > 0
          ? Number((cachedAssistantMessages.length / assistantMessages.length).toFixed(4))
          : 0,
      averageLatencyMs: avg(assistantMessages),
      averageCachedLatencyMs: avg(cachedAssistantMessages),
      averageLlmLatencyMs: avg(llmAssistantMessages),
      totalTokens: allMessages.reduce((sum, m) => sum + (m.usage?.totalTokens ?? 0), 0),
      promptTokens: allMessages.reduce((sum, m) => sum + (m.usage?.promptTokens ?? 0), 0),
      completionTokens: allMessages.reduce((sum, m) => sum + (m.usage?.completionTokens ?? 0), 0),
      recentDialogs,
    };
  }
}

describe('Dialog Service (TCP e2e)', () => {
  let app: INestMicroservice;
  let client: ClientProxy;
  let mockLlmApp: INestMicroservice;
  let mockKbApp: INestMicroservice;
  const originalEnv = { ...process.env };
  const secret = 'test-internal-service-secret-32-chars';

  beforeAll(async () => {
    let llmPort: number;
    ({ app: mockLlmApp, port: llmPort } = await startMockTcpMicroservice(MockLlmModule));
    let kbPort: number;
    ({ app: mockKbApp, port: kbPort } = await startMockTcpMicroservice(MockKbModule));

    process.env.NODE_ENV = 'test';
    process.env.INTERNAL_SERVICE_SECRET = secret;
    process.env.LLM_SERVICE_HOST = '127.0.0.1';
    process.env.LLM_SERVICE_PORT = String(llmPort);
    process.env.KNOWLEDGE_BASE_SERVICE_HOST = '127.0.0.1';
    process.env.KNOWLEDGE_BASE_SERVICE_PORT = String(kbPort);

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DialogsRepository)
      .useClass(InMemoryDialogsRepository)
      .overrideProvider(DIALOG_PG_POOL)
      .useValue({ end: jest.fn().mockResolvedValue(undefined) })
      .compile();

    ({ app, client } = await createTcpMicroserviceTestClient(moduleFixture));
  });

  afterAll(async () => {
    await client.close();
    await app.close();
    await mockLlmApp.close();
    await mockKbApp.close();
    process.env = { ...originalEnv };
  });

  it('app.health returns ServiceName.DIALOG_SERVICE health status', async () => {
    const res = await firstValueFrom(client.send(SERVICE_TCP_PATTERNS.APP_HEALTH, {}));
    expect(res).toEqual({
      service: ServiceName.DIALOG_SERVICE,
      status: 'ok',
      timestamp: expect.any(String),
    });
  });

  it('rejects requests without valid signed internal identity headers', async () => {
    let caughtError: unknown;
    try {
      await firstValueFrom(client.send(SERVICE_TCP_PATTERNS.DIALOGS_LIST, { headers: {} }));
    } catch (error) {
      caughtError = error;
    }

    expect(extractRpcErrorPayload(caughtError)?.statusCode).toBe(401);
  });

  function createCustomerHeaders() {
    return createSignedInternalHeaders(
      {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'customer@example.com',
        role: UserRole.CUSTOMER,
        sessionId: 'session-123',
      },
      secret,
    );
  }

  async function createDialog(headers: Record<string, string>, title?: string) {
    return firstValueFrom(
      client.send<DialogResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_CREATE, {
        headers,
        body: title ? { title } : {},
      }),
    );
  }

  it('creates a dialog, sends a message through LangGraph, and retrieves history', async () => {
    const internalHeaders = createCustomerHeaders();
    const createdDialog = await createDialog(internalHeaders);

    const turn = await firstValueFrom(
      client.send<SendMessageResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
        headers: internalHeaders,
        dialogId: createdDialog.id,
        body: { content: 'Where is my invoice?', model: 'openrouter/free' },
      }),
    );

    expect(turn.dialog.title).toBe('Where is my invoice?');
    expect(turn.assistantMessage.content).toBe('Assistant answer via mocked LLM service');
    expect(turn.assistantMessage.model).toBe('openrouter/free');
    expect(capturedKbQueries).toContain('Where is my invoice?');

    const messages = await listDialogMessages(internalHeaders, createdDialog.id);
    expect(messages).toHaveLength(2);
  });

  async function listDialogMessages(headers: Record<string, string>, dialogId: string) {
    return firstValueFrom(
      client.send<DialogMessageResponseDto[]>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_LIST, {
        headers,
        dialogId,
      }),
    );
  }

  it('rejects non-free OpenRouter model requests with 400 Bad Request', async () => {
    const internalHeaders = createCustomerHeaders();
    const createdDialog = await createDialog(internalHeaders, 'Test');

    let caughtError: unknown;
    try {
      await firstValueFrom(
        client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
          headers: internalHeaders,
          dialogId: createdDialog.id,
          body: { content: 'Hello', model: 'openai/gpt-4o' },
        }),
      );
    } catch (error) {
      caughtError = error;
    }

    expect(extractRpcErrorPayload(caughtError)?.statusCode).toBe(400);
  });

  it('deletes all dialogs for the authenticated user over dialogs.deleteAll', async () => {
    const internalHeaders = createCustomerHeaders();
    await createDialog(internalHeaders, 'First');
    await createDialog(internalHeaders, 'Second');

    const before = await firstValueFrom(
      client.send<DialogResponseDto[]>(SERVICE_TCP_PATTERNS.DIALOGS_LIST, {
        headers: internalHeaders,
      }),
    );

    const result = await firstValueFrom(
      client.send<{ deletedCount: number; deleted: true }>(
        SERVICE_TCP_PATTERNS.DIALOGS_DELETE_ALL,
        {
          headers: internalHeaders,
        },
      ),
    );

    expect(result).toEqual({ deletedCount: before.length, deleted: true });

    const remaining = await firstValueFrom(
      client.send<DialogResponseDto[]>(SERVICE_TCP_PATTERNS.DIALOGS_LIST, {
        headers: internalHeaders,
      }),
    );
    expect(remaining).toEqual([]);
  });

  it('streams user_message, delta chunks, and done over dialogs.messages.stream', async () => {
    const internalHeaders = createCustomerHeaders();
    const createdDialog = await createDialog(internalHeaders);

    const events = await firstValueFrom(
      client
        .send<DialogMessageStreamEventDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_STREAM, {
          headers: internalHeaders,
          dialogId: createdDialog.id,
          body: { content: 'Stream my bill details', model: 'openrouter/free' },
        })
        .pipe(toArray()),
    );

    expect(events.map((e) => e.type)).toEqual(['user_message', 'delta', 'delta', 'done']);
    const doneEvent = events[3];
    expect(doneEvent).toMatchObject({
      type: 'done',
      dialog: { id: createdDialog.id, title: 'Stream my bill details' },
      assistantMessage: { content: 'Streamed assistant answer' },
    });

    const messages = await listDialogMessages(internalHeaders, createdDialog.id);
    expect(messages).toHaveLength(2);
  });

  it('renames a dialog, edits a user message into a new branch, and deletes the dialog', async () => {
    const internalHeaders = createCustomerHeaders();
    const createdDialog = await createDialog(internalHeaders, 'Initial');

    const renamed = await firstValueFrom(
      client.send<DialogResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_UPDATE, {
        headers: internalHeaders,
        dialogId: createdDialog.id,
        body: { title: 'Renamed Conversation' },
      }),
    );
    expect(renamed.title).toBe('Renamed Conversation');

    const firstTurn = await firstValueFrom(
      client.send<SendMessageResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
        headers: internalHeaders,
        dialogId: createdDialog.id,
        body: { content: 'Original question' },
      }),
    );

    const editedTurn = await firstValueFrom(
      client.send<SendMessageResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT, {
        headers: internalHeaders,
        dialogId: createdDialog.id,
        messageId: firstTurn.userMessage.id,
        body: { content: 'Edited question' },
      }),
    );
    expect(editedTurn.userMessage.parentMessageId).toBeNull();
    expect(editedTurn.assistantMessage.parentMessageId).toBe(editedTurn.userMessage.id);

    const deleted = await firstValueFrom(
      client.send<{ id: string; deleted: boolean }>(SERVICE_TCP_PATTERNS.DIALOGS_DELETE, {
        headers: internalHeaders,
        dialogId: createdDialog.id,
      }),
    );
    expect(deleted).toEqual({ id: createdDialog.id, deleted: true });
  });

  it('enforces ADMIN role on dialogs.stats.get and returns aggregate dialog statistics', async () => {
    const customerHeaders = createCustomerHeaders();
    const adminHeaders = createSignedInternalHeaders(
      {
        id: '99999999-9999-4999-8999-999999999999',
        email: 'admin@example.com',
        role: UserRole.ADMIN,
        sessionId: 'admin-session-1',
      },
      secret,
    );

    let caughtError: unknown;
    try {
      await firstValueFrom(
        client.send(SERVICE_TCP_PATTERNS.DIALOGS_STATS_GET, { headers: customerHeaders }),
      );
    } catch (error) {
      caughtError = error;
    }
    expect(extractRpcErrorPayload(caughtError)?.statusCode).toBe(403);

    const dialog = await createDialog(customerHeaders, 'Stats Check');
    await firstValueFrom(
      client.send<SendMessageResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
        headers: customerHeaders,
        dialogId: dialog.id,
        body: { content: 'Check stats' },
      }),
    );

    const stats = await firstValueFrom(
      client.send<DialogStatsResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_STATS_GET, {
        headers: adminHeaders,
      }),
    );

    expect(stats.totalDialogs).toBeGreaterThanOrEqual(1);
    expect(stats.totalMessages).toBeGreaterThanOrEqual(2);
    expect(stats.totalTokens).toBeGreaterThan(0);
    expect(stats.recentDialogs[0]?.id).toBe(dialog.id);
  });

  it('prevents another customer from accessing or mutating another customer dialog over TCP', async () => {
    const ownerHeaders = createCustomerHeaders();
    const otherCustomerHeaders = createSignedInternalHeaders(
      {
        id: '22222222-2222-4222-8222-222222222222',
        email: 'other-customer@example.com',
        role: UserRole.CUSTOMER,
        sessionId: 'session-other-customer',
      },
      secret,
    );

    const ownerDialog = await createDialog(ownerHeaders, 'Owner Private Dialog');
    const ownerTurn = await firstValueFrom(
      client.send<SendMessageResponseDto>(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
        headers: ownerHeaders,
        dialogId: ownerDialog.id,
        body: { content: 'My private billing issue' },
      }),
    );

    const otherDialogs = await firstValueFrom(
      client.send<DialogResponseDto[]>(SERVICE_TCP_PATTERNS.DIALOGS_LIST, {
        headers: otherCustomerHeaders,
      }),
    );
    expect(otherDialogs.some((d) => d.id === ownerDialog.id)).toBe(false);

    const expectNotFound = async (obs$: Observable<unknown>) => {
      let caught: unknown;
      try {
        await firstValueFrom(obs$);
      } catch (error) {
        caught = error;
      }
      expect(extractRpcErrorPayload(caught)?.statusCode).toBe(404);
    };

    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_LIST, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_SEND, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
        body: { content: 'Hijack' },
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_STREAM, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
        body: { content: 'Hijack stream' },
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
        messageId: ownerTurn.userMessage.id,
        body: { content: 'Hijack edit' },
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_MESSAGES_EDIT_STREAM, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
        messageId: ownerTurn.userMessage.id,
        body: { content: 'Hijack edit stream' },
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_UPDATE, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
        body: { title: 'Hijacked' },
      }),
    );
    await expectNotFound(
      client.send(SERVICE_TCP_PATTERNS.DIALOGS_DELETE, {
        headers: otherCustomerHeaders,
        dialogId: ownerDialog.id,
      }),
    );

    const ownerMessagesAfter = await listDialogMessages(ownerHeaders, ownerDialog.id);
    expect(ownerMessagesAfter).toHaveLength(2);
  });
});
