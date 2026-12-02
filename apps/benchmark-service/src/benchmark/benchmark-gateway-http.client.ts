import { Injectable } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type {
  CacheInvalidationResponseDto,
  DeleteKnowledgeDocumentResponseDto,
  DialogResponseDto,
  DialogStatsResponseDto,
  KnowledgeDocumentDetailResponseDto,
  KnowledgeDocumentResponseDto,
  ReprocessKnowledgeDocumentRequestDto,
  SeedTelecomKnowledgeBaseResponseDto,
  SemanticCacheSettingsResponseDto,
  SemanticCacheStatsResponseDto,
  SendMessageRequestDto,
  SendMessageResponseDto,
  UpdateSemanticCacheSettingsRequestDto,
  UploadKnowledgeDocumentRequestDto,
} from '@semcache/shared-dtos';
import type { BenchmarkEnv } from '../config/benchmark.env';

export interface GatewayRequestAuth {
  cookie?: string;
  origin?: string;
}

export class GatewayHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'GatewayHttpError';
  }
}

@Injectable()
export class BenchmarkGatewayHttpClient {
  private readonly baseUrl: string;
  private readonly defaultOrigin?: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService<BenchmarkEnv, true>) {
    this.baseUrl = config.getOrThrow('API_GATEWAY_URL').replace(/\/+$/, '');
    this.defaultOrigin = config.get('BENCHMARK_REQUEST_ORIGIN')?.trim() || undefined;
    this.timeoutMs = config.get('BENCHMARK_REQUEST_TIMEOUT_MS');
  }

  async getCacheSettings(auth: GatewayRequestAuth): Promise<SemanticCacheSettingsResponseDto> {
    return this.request<SemanticCacheSettingsResponseDto>('/semantic-cache/settings', {
      method: 'GET',
      auth,
    });
  }

  async updateCacheSettings(
    dto: UpdateSemanticCacheSettingsRequestDto,
    auth: GatewayRequestAuth,
  ): Promise<SemanticCacheSettingsResponseDto> {
    return this.request<SemanticCacheSettingsResponseDto>('/semantic-cache/settings', {
      method: 'PATCH',
      body: dto,
      auth,
    });
  }

  async clearCache(auth: GatewayRequestAuth): Promise<CacheInvalidationResponseDto> {
    return this.request<CacheInvalidationResponseDto>('/semantic-cache/entries', {
      method: 'DELETE',
      auth,
    });
  }

  async getCacheStats(auth: GatewayRequestAuth): Promise<SemanticCacheStatsResponseDto> {
    return this.request<SemanticCacheStatsResponseDto>('/semantic-cache/stats', {
      method: 'GET',
      auth,
    });
  }

  async getDialogStats(auth: GatewayRequestAuth): Promise<DialogStatsResponseDto> {
    return this.request<DialogStatsResponseDto>('/dialogs/stats', {
      method: 'GET',
      auth,
    });
  }

  async listKnowledgeDocuments(
    auth: GatewayRequestAuth,
  ): Promise<KnowledgeDocumentResponseDto[]> {
    return this.request<KnowledgeDocumentResponseDto[]>('/knowledge-base/documents', {
      method: 'GET',
      auth,
    });
  }

  async seedTelecomKnowledgeBase(
    auth: GatewayRequestAuth,
  ): Promise<SeedTelecomKnowledgeBaseResponseDto> {
    return this.request<SeedTelecomKnowledgeBaseResponseDto>('/knowledge-base/seed/telecom', {
      method: 'POST',
      auth,
    });
  }

  async uploadKnowledgeDocument(
    dto: UploadKnowledgeDocumentRequestDto,
    auth: GatewayRequestAuth,
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    return this.request<KnowledgeDocumentDetailResponseDto>('/knowledge-base/documents', {
      method: 'POST',
      body: dto,
      auth,
    });
  }

  async reprocessKnowledgeDocument(
    documentId: string,
    dto: ReprocessKnowledgeDocumentRequestDto,
    auth: GatewayRequestAuth,
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    return this.request<KnowledgeDocumentDetailResponseDto>(
      `/knowledge-base/documents/${documentId}/reprocess`,
      {
        method: 'POST',
        body: dto,
        auth,
      },
    );
  }

  async deleteKnowledgeDocument(
    documentId: string,
    auth: GatewayRequestAuth,
  ): Promise<DeleteKnowledgeDocumentResponseDto> {
    return this.request<DeleteKnowledgeDocumentResponseDto>(
      `/knowledge-base/documents/${documentId}`,
      {
        method: 'DELETE',
        auth,
      },
    );
  }

  async createDialog(title: string, auth: GatewayRequestAuth): Promise<DialogResponseDto> {
    return this.request<DialogResponseDto>('/dialogs', {
      method: 'POST',
      body: { title },
      auth,
    });
  }

  async sendDialogMessage(
    dialogId: string,
    dto: SendMessageRequestDto,
    auth: GatewayRequestAuth,
    signal?: AbortSignal,
  ): Promise<SendMessageResponseDto> {
    return this.request<SendMessageResponseDto>(`/dialogs/${dialogId}/messages`, {
      method: 'POST',
      body: dto,
      auth,
      signal,
    });
  }

  private async request<T>(
    path: string,
    options: {
      method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
      body?: unknown;
      auth: GatewayRequestAuth;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.auth.cookie) {
      headers.Cookie = options.auth.cookie;
    }
    const origin = options.auth.origin ?? this.defaultOrigin;
    if (origin) {
      headers.Origin = origin;
    }

    const timeoutSignal = AbortSignal.timeout(this.timeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal,
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new GatewayHttpError(
        response.status,
        `Gateway ${options.method} ${path} failed (${response.status}): ${errorText.slice(0, 300)}`,
      );
    }

    return (await response.json()) as T;
  }
}
