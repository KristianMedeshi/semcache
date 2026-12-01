import { randomUUID } from 'node:crypto';
import { Controller, Injectable, Module } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type {
  DialogMessageResponseDto,
  DialogResponseDto,
  DialogStatsResponseDto,
  LlmChatCompletionResponseDto,
  LlmChatStreamEventDto,
  RetrieveKnowledgeContextResponseDto,
} from '@semcache/shared-dtos';
import {
  ChatMessageRole,
  QueryCategory,
  SERVICE_TCP_PATTERNS,
} from '@semcache/shared-types';
import { type Observable, of } from 'rxjs';
import {
  DEFAULT_DIALOG_TITLE,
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
export class MockLlmModule {}

export const capturedKbQueries: string[] = [];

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
export class MockKbModule {}

@Injectable()
export class InMemoryDialogsRepository {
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
