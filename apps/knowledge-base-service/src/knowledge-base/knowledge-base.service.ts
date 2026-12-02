import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { ConfigService } from '@semcache/shared-config';
import {
  type CacheInvalidationResponseDto,
  type DeleteAllKnowledgeDocumentsResponseDto,
  type DeleteKnowledgeDocumentResponseDto,
  type GenerateEmbeddingsRequestDto,
  type GenerateEmbeddingsResponseDto,
  type InvalidateCacheBySourcesRequestDto,
  KNOWLEDGE_BASE_VALIDATION_LIMITS,
  type KnowledgeDocumentDetailResponseDto,
  type KnowledgeDocumentResponseDto,
  type ListKnowledgeDocumentsQueryDto,
  type RetrieveKnowledgeContextRequestDto,
  type RetrieveKnowledgeContextResponseDto,
  type SeedTelecomKnowledgeBaseResponseDto,
  type SemanticCacheTcpRequestDto,
  type UploadKnowledgeDocumentRequestDto,
} from '@semcache/shared-dtos';
import {
  KnowledgeDocumentFormat,
  KnowledgeDocumentStatus,
  QueryCategory,
  SERVICE_TCP_PATTERNS,
} from '@semcache/shared-types';
import { firstValueFrom, timeout } from 'rxjs';
import type { KnowledgeBaseEnv } from '../config/knowledge-base.env';
import type { KnowledgeDocumentRecord } from '../db/schema';
import { DocumentProcessorService } from './document-processor.service';
import {
  formatEmbeddingRpcError,
  formatProcessingError,
  formatRetrievedContext,
} from './knowledge-base-formatting';
import {
  KnowledgeBaseRepository,
  toKnowledgeChunkResponseDto,
  toKnowledgeDocumentResponseDto,
} from './knowledge-base.repository';
import { parseTelecomKbDocuments, resolveTelecomKbPath } from './telecom-kb.seeder';

export const EMBEDDING_SERVICE_CLIENT = Symbol('EMBEDDING_SERVICE_CLIENT');
export const SEMANTIC_CACHE_SERVICE_CLIENT = Symbol('SEMANTIC_CACHE_SERVICE_CLIENT');
const CACHE_INVALIDATION_TIMEOUT_MS = 3_000;

@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);

  constructor(
    private readonly repository: KnowledgeBaseRepository,
    private readonly processor: DocumentProcessorService,
    @Inject(EMBEDDING_SERVICE_CLIENT) private readonly embeddingClient: ClientProxy,
    @Optional() private readonly config?: ConfigService<KnowledgeBaseEnv, true>,
    @Optional()
    @Inject(SEMANTIC_CACHE_SERVICE_CLIENT)
    private readonly semanticCacheClient?: ClientProxy,
  ) {}

  async uploadDocument(
    dto: UploadKnowledgeDocumentRequestDto,
    uploadedBy?: string,
    headers?: Record<string, string>,
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    const resolvedFormat = this.processor.resolveFormat(dto.format, dto.fileName);
    const chunking = this.resolveChunkingOptions(dto.chunkSize, dto.chunkOverlap);

    const created = await this.repository.createDocument({
      title: dto.title.trim(),
      fileName: dto.fileName?.trim() || undefined,
      format: resolvedFormat,
      category: dto.category ?? QueryCategory.GENERAL,
      rawContent: dto.content,
      metadata: dto.metadata ?? {},
      uploadedBy,
      status: KnowledgeDocumentStatus.PENDING,
    });

    const result = await this.processAndStoreDocument(created, chunking);
    if (result.status === KnowledgeDocumentStatus.READY) {
      await this.invalidateUnlinkedCacheEntries(headers);
    }
    return result;
  }

  async reprocessDocument(
    documentId: string,
    options?: {
      content?: string;
      title?: string;
      metadata?: Record<string, string | number | boolean>;
      chunkSize?: number;
      chunkOverlap?: number;
    },
    headers?: Record<string, string>,
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    let existing = await this.repository.findDocumentById(documentId);
    if (!existing) {
      throw new NotFoundException(`Knowledge document ${documentId} not found`);
    }

    const chunking = this.resolveChunkingOptions(options?.chunkSize, options?.chunkOverlap);

    if (
      options?.content !== undefined ||
      options?.title !== undefined ||
      options?.metadata !== undefined
    ) {
      existing = await this.repository.updateDocumentContent(documentId, {
        rawContent: options.content,
        title: options.title?.trim(),
        metadata: options.metadata,
      });
    }

    const result = await this.processAndStoreDocument(existing, chunking);
    await this.invalidateLinkedCacheEntries(documentId, headers);
    if (result.status === KnowledgeDocumentStatus.READY) {
      await this.invalidateUnlinkedCacheEntries(headers);
    }
    return result;
  }

  async listDocuments(
    filters?: ListKnowledgeDocumentsQueryDto,
  ): Promise<KnowledgeDocumentResponseDto[]> {
    const records = await this.repository.findAllDocuments(filters);
    return records.map(toKnowledgeDocumentResponseDto);
  }

  async getDocument(
    documentId: string,
    includeChunks = true,
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    const record = await this.repository.findDocumentById(documentId);
    if (!record) {
      throw new NotFoundException(`Knowledge document ${documentId} not found`);
    }

    const chunks = includeChunks ? await this.repository.findChunksByDocumentId(documentId) : [];

    return {
      ...toKnowledgeDocumentResponseDto(record),
      content: record.extractedContent || record.rawContent,
      ...(includeChunks ? { chunks: chunks.map(toKnowledgeChunkResponseDto) } : {}),
    };
  }

  async deleteDocument(
    documentId: string,
    headers?: Record<string, string>,
  ): Promise<DeleteKnowledgeDocumentResponseDto> {
    const result = await this.repository.deleteDocument(documentId);
    if (!result.deleted) {
      throw new NotFoundException(`Knowledge document ${documentId} not found`);
    }

    await this.invalidateLinkedCacheEntries(documentId, headers);

    return {
      id: documentId,
      deleted: true,
      deletedChunksCount: result.deletedChunksCount,
    };
  }

  async deleteAllDocuments(
    headers?: Record<string, string>,
  ): Promise<DeleteAllKnowledgeDocumentsResponseDto> {
    const { deletedIds } = await this.repository.deleteAllDocuments();
    if (deletedIds.length > 0) {
      await this.sendCacheInvalidation<InvalidateCacheBySourcesRequestDto>(
        SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_SOURCES,
        {
          ...(headers ? { headers } : {}),
          body: { documentIds: deletedIds },
        },
        { scope: 'sources', count: deletedIds.length },
      );
      await this.invalidateUnlinkedCacheEntries(headers);
    }

    return {
      deletedCount: deletedIds.length,
      deleted: true,
    };
  }

  async retrieveContext(
    dto: RetrieveKnowledgeContextRequestDto,
  ): Promise<RetrieveKnowledgeContextResponseDto> {
    const trimmedQuery = dto.query.trim();
    if (trimmedQuery.length === 0) {
      throw new BadRequestException('Search query must not be empty');
    }

    const topK =
      dto.topK ??
      this.config?.get('KB_DEFAULT_TOP_K') ??
      KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_TOP_K;
    const minSimilarity =
      dto.minSimilarity ??
      this.config?.get('KB_MIN_SIMILARITY') ??
      KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_MIN_SIMILARITY;

    const [queryEmbedding] = await this.generateEmbeddingsInBatches([trimmedQuery]);
    if (!queryEmbedding) {
      throw new BadGatewayException('Failed to generate query embedding');
    }

    const results = await this.repository.searchSimilarChunks({
      queryEmbedding,
      topK,
      minSimilarity,
      category: dto.category,
    });

    return {
      query: trimmedQuery,
      hasRelevantContext: results.length > 0,
      formattedContext: formatRetrievedContext(results),
      results,
      sources: results.map((result) => result.source),
    };
  }

  private resolveChunkingOptions(
    requestedChunkSize?: number,
    requestedChunkOverlap?: number,
  ): { chunkSize: number; chunkOverlap: number } {
    const defaultChunkSize =
      this.config?.get('KB_CHUNK_SIZE') ?? KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_CHUNK_SIZE;
    const defaultChunkOverlap =
      this.config?.get('KB_CHUNK_OVERLAP') ??
      KNOWLEDGE_BASE_VALIDATION_LIMITS.DEFAULT_CHUNK_OVERLAP;

    const chunkSize = requestedChunkSize ?? defaultChunkSize;
    const chunkOverlap = requestedChunkOverlap ?? defaultChunkOverlap;
    if (chunkOverlap >= chunkSize) {
      throw new BadRequestException('chunkOverlap must be strictly less than chunkSize');
    }

    return { chunkSize, chunkOverlap };
  }

  private async processAndStoreDocument(
    document: KnowledgeDocumentRecord,
    options: { chunkSize: number; chunkOverlap: number },
  ): Promise<KnowledgeDocumentDetailResponseDto> {
    await this.repository.updateDocumentStatus(document.id, {
      status: KnowledgeDocumentStatus.PROCESSING,
      errorMessage: null,
    });

    try {
      const processed = await this.processor.processDocument({
        rawContent: document.rawContent,
        format: document.format as KnowledgeDocumentFormat,
        fileName: document.fileName ?? undefined,
        documentId: document.id,
        metadata: document.metadata,
        chunkSize: options.chunkSize,
        chunkOverlap: options.chunkOverlap,
      });

      const embeddings = await this.generateEmbeddingsInBatches(
        processed.chunks.map((chunk) => chunk.content),
      );

      if (embeddings.length !== processed.chunks.length) {
        throw new Error(
          `Embedding count mismatch: expected ${processed.chunks.length}, received ${embeddings.length}`,
        );
      }

      const storedChunks = await this.repository.replaceDocumentChunks(
        document.id,
        processed.chunks.map((chunk, index) => ({
          ...chunk,
          embedding: embeddings[index] ?? [],
        })),
      );

      const readyRecord = await this.repository.updateDocumentStatus(document.id, {
        status: KnowledgeDocumentStatus.READY,
        format: processed.format,
        extractedContent: processed.text,
        chunkCount: storedChunks.length,
        characterCount: processed.characterCount,
        errorMessage: null,
      });

      return {
        ...toKnowledgeDocumentResponseDto(readyRecord),
        content: readyRecord.extractedContent,
        chunks: storedChunks.map(toKnowledgeChunkResponseDto),
      };
    } catch (error) {
      const errorMessage = formatProcessingError(error);
      this.logger.error(
        JSON.stringify({
          event: 'kb.document.processing_failed',
          documentId: document.id,
          title: document.title,
          error: errorMessage,
        }),
      );

      const failedRecord = await this.repository.updateDocumentStatus(document.id, {
        status: KnowledgeDocumentStatus.FAILED,
        chunkCount: 0,
        errorMessage,
      });

      return {
        ...toKnowledgeDocumentResponseDto(failedRecord),
        content: failedRecord.extractedContent || failedRecord.rawContent,
        chunks: [],
      };
    }
  }

  private async generateEmbeddingsInBatches(texts: string[]): Promise<number[][]> {
    const batchSize = KNOWLEDGE_BASE_VALIDATION_LIMITS.MAX_EMBEDDING_BATCH_SIZE;
    const allEmbeddings: number[][] = [];

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      try {
        const response = await firstValueFrom(
          this.embeddingClient.send<GenerateEmbeddingsResponseDto, GenerateEmbeddingsRequestDto>(
            SERVICE_TCP_PATTERNS.EMBEDDINGS_GENERATE,
            { texts: batch },
          ),
        );
        allEmbeddings.push(...response.embeddings);
      } catch (error) {
        throw new BadGatewayException(formatEmbeddingRpcError(error));
      }
    }

    return allEmbeddings;
  }

  private async sendCacheInvalidation<TBody = undefined>(
    pattern: string,
    payload: SemanticCacheTcpRequestDto<TBody>,
    logContext: Record<string, unknown>,
  ): Promise<void> {
    if (!this.semanticCacheClient) {
      return;
    }

    try {
      await firstValueFrom(
        this.semanticCacheClient
          .send<CacheInvalidationResponseDto, SemanticCacheTcpRequestDto<TBody>>(pattern, payload)
          .pipe(timeout(CACHE_INVALIDATION_TIMEOUT_MS)),
      );
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'kb.semantic_cache.invalidation_failed',
          ...logContext,
          error: error instanceof Error ? error.message : 'Unknown cache TCP error',
        }),
      );
    }
  }

  private async invalidateLinkedCacheEntries(
    documentId: string,
    headers?: Record<string, string>,
  ): Promise<void> {
    await this.sendCacheInvalidation<InvalidateCacheBySourcesRequestDto>(
      SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_BY_SOURCES,
      {
        ...(headers ? { headers } : {}),
        body: { documentIds: [documentId] },
      },
      { scope: 'sources', documentId },
    );
  }

  async seedTelecomKnowledgeBase(
    uploadedBy?: string,
    headers?: Record<string, string>,
  ): Promise<SeedTelecomKnowledgeBaseResponseDto> {
    const kbPath = resolveTelecomKbPath(this.config?.get('TELECOM_KB_PATH'));
    const kbDocs = parseTelecomKbDocuments(kbPath);
    const existingDocs = await this.repository.findAllDocuments();

    const existingBySourceId = new Map<string, KnowledgeDocumentRecord>();
    for (const doc of existingDocs) {
      const sid = doc.metadata?.source_id;
      if (typeof sid === 'string') {
        existingBySourceId.set(sid, doc);
      }
    }

    let ingestedCount = 0;
    let skippedCount = 0;

    for (const doc of kbDocs) {
      const existing = existingBySourceId.get(doc.sourceId);
      if (existing?.status === KnowledgeDocumentStatus.READY && existing.chunkCount > 0) {
        skippedCount += 1;
        continue;
      }

      if (existing) {
        await this.deleteDocument(existing.id, headers);
      }

      const created = await this.uploadDocument(
        {
          title: doc.title,
          fileName: doc.fileName,
          format: KnowledgeDocumentFormat.MARKDOWN,
          category: doc.category,
          content: doc.content,
          metadata: {
            source_id: doc.sourceId,
            loadtest: true,
          },
        },
        uploadedBy,
        headers,
      );

      if (created.status !== KnowledgeDocumentStatus.READY || !(created.chunkCount > 0)) {
        throw new BadGatewayException(
          `Telecom KB document ${doc.sourceId} failed ingestion: ${created.errorMessage ?? created.status}`,
        );
      }
      ingestedCount += 1;
    }

    return {
      totalDocuments: kbDocs.length,
      ingestedCount,
      skippedCount,
    };
  }

  private async invalidateUnlinkedCacheEntries(headers?: Record<string, string>): Promise<void> {
    await this.sendCacheInvalidation(
      SERVICE_TCP_PATTERNS.CACHE_INVALIDATE_UNLINKED,
      {
        ...(headers ? { headers } : {}),
      },
      { scope: 'unlinked' },
    );
  }
}
