import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  KnowledgeChunkResponseDto,
  KnowledgeDocumentResponseDto,
  ListKnowledgeDocumentsQueryDto,
  RetrievedKnowledgeChunkDto,
} from '@semcache/shared-dtos';
import {
  KnowledgeDocumentFormat,
  KnowledgeDocumentStatus,
  QueryCategory,
} from '@semcache/shared-types';
import { and, asc, cosineDistance, desc, eq, gte, sql } from 'drizzle-orm';
import { KB_DRIZZLE, type KnowledgeBaseDatabase } from '../db/database.module';
import {
  type KnowledgeChunkRecord,
  type KnowledgeDocumentRecord,
  knowledgeChunks,
  knowledgeDocuments,
} from '../db/schema';

export function toKnowledgeDocumentResponseDto(
  record: KnowledgeDocumentRecord,
): KnowledgeDocumentResponseDto {
  return {
    id: record.id,
    title: record.title,
    fileName: record.fileName ?? null,
    format: record.format as KnowledgeDocumentFormat,
    category: record.category as QueryCategory,
    status: record.status as KnowledgeDocumentStatus,
    chunkCount: record.chunkCount,
    characterCount: record.characterCount,
    errorMessage: record.errorMessage ?? null,
    metadata: record.metadata ?? {},
    uploadedBy: record.uploadedBy ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function toKnowledgeChunkResponseDto(
  record: KnowledgeChunkRecord,
): KnowledgeChunkResponseDto {
  return {
    id: record.id,
    documentId: record.documentId,
    chunkIndex: record.chunkIndex,
    content: record.content,
    tokenCount: record.tokenCount,
    characterCount: record.characterCount,
    metadata: record.metadata ?? {},
    createdAt: record.createdAt.toISOString(),
  };
}

export interface ReplaceDocumentChunkInput {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  characterCount: number;
  embedding: number[];
  metadata: Record<string, string | number | boolean>;
}

@Injectable()
export class KnowledgeBaseRepository {
  constructor(@Inject(KB_DRIZZLE) private readonly db: KnowledgeBaseDatabase) {}

  async createDocument(input: {
    title: string;
    fileName?: string;
    format: KnowledgeDocumentFormat;
    category: QueryCategory;
    rawContent: string;
    metadata?: Record<string, string | number | boolean>;
    uploadedBy?: string;
    status?: KnowledgeDocumentStatus;
  }): Promise<KnowledgeDocumentRecord> {
    const [created] = await this.db
      .insert(knowledgeDocuments)
      .values({
        title: input.title,
        fileName: input.fileName ?? null,
        format: input.format,
        category: input.category,
        rawContent: input.rawContent,
        extractedContent: '',
        status: input.status ?? KnowledgeDocumentStatus.PENDING,
        metadata: input.metadata ?? {},
        uploadedBy: input.uploadedBy ?? null,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create knowledge base document record');
    }
    return created;
  }

  private async updateDocumentFields(
    documentId: string,
    fields: Partial<typeof knowledgeDocuments.$inferInsert>,
  ): Promise<KnowledgeDocumentRecord> {
    const [updated] = await this.db
      .update(knowledgeDocuments)
      .set({
        ...fields,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeDocuments.id, documentId))
      .returning();

    if (!updated) {
      throw new NotFoundException(`Knowledge base document ${documentId} not found`);
    }
    return updated;
  }

  async updateDocumentStatus(
    documentId: string,
    updates: {
      status: KnowledgeDocumentStatus;
      format?: KnowledgeDocumentFormat;
      extractedContent?: string;
      chunkCount?: number;
      characterCount?: number;
      errorMessage?: string | null;
    },
  ): Promise<KnowledgeDocumentRecord> {
    return this.updateDocumentFields(documentId, updates);
  }

  async updateDocumentContent(
    documentId: string,
    updates: {
      rawContent?: string;
      title?: string;
      metadata?: Record<string, string | number | boolean>;
    },
  ): Promise<KnowledgeDocumentRecord> {
    return this.updateDocumentFields(documentId, updates);
  }

  async replaceDocumentChunks(
    documentId: string,
    chunks: ReplaceDocumentChunkInput[],
  ): Promise<KnowledgeChunkRecord[]> {
    return this.db.transaction(async (tx) => {
      await tx.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, documentId));
      if (chunks.length === 0) {
        return [];
      }

      return tx
        .insert(knowledgeChunks)
        .values(chunks.map((chunk) => ({ documentId, ...chunk })))
        .returning();
    });
  }

  async findAllDocuments(
    filters?: ListKnowledgeDocumentsQueryDto,
  ): Promise<KnowledgeDocumentRecord[]> {
    return this.db
      .select()
      .from(knowledgeDocuments)
      .where(
        and(
          filters?.category ? eq(knowledgeDocuments.category, filters.category) : undefined,
          filters?.status ? eq(knowledgeDocuments.status, filters.status) : undefined,
        ),
      )
      .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id));
  }

  async findDocumentById(documentId: string): Promise<KnowledgeDocumentRecord | null> {
    const [row] = await this.db
      .select()
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.id, documentId))
      .limit(1);

    return row ?? null;
  }

  async findChunksByDocumentId(documentId: string): Promise<KnowledgeChunkRecord[]> {
    return this.db
      .select()
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.documentId, documentId))
      .orderBy(asc(knowledgeChunks.chunkIndex));
  }

  async deleteDocument(
    documentId: string,
  ): Promise<{ deleted: boolean; deletedChunksCount: number }> {
    return this.db.transaction(async (tx) => {
      const deletedChunks = await tx
        .delete(knowledgeChunks)
        .where(eq(knowledgeChunks.documentId, documentId))
        .returning({ id: knowledgeChunks.id });

      const deletedDocs = await tx
        .delete(knowledgeDocuments)
        .where(eq(knowledgeDocuments.id, documentId))
        .returning({ id: knowledgeDocuments.id });

      return {
        deleted: deletedDocs.length > 0,
        deletedChunksCount: deletedChunks.length,
      };
    });
  }

  async deleteAllDocuments(): Promise<{ deletedIds: string[] }> {
    return this.db.transaction(async (tx) => {
      await tx.delete(knowledgeChunks);
      const deletedDocs = await tx
        .delete(knowledgeDocuments)
        .returning({ id: knowledgeDocuments.id });
      return {
        deletedIds: deletedDocs.map((d) => d.id),
      };
    });
  }

  async searchSimilarChunks(params: {
    queryEmbedding: number[];
    topK: number;
    minSimilarity: number;
    category?: QueryCategory;
  }): Promise<RetrievedKnowledgeChunkDto[]> {
    const distanceExpr = cosineDistance(knowledgeChunks.embedding, params.queryEmbedding);
    const similarityExpr = sql<number>`1 - (${distanceExpr})`;

    const rows = await this.db
      .select({
        chunkId: knowledgeChunks.id,
        documentId: knowledgeDocuments.id,
        documentTitle: knowledgeDocuments.title,
        fileName: knowledgeDocuments.fileName,
        category: knowledgeDocuments.category,
        chunkIndex: knowledgeChunks.chunkIndex,
        content: knowledgeChunks.content,
        similarity: similarityExpr,
      })
      .from(knowledgeChunks)
      .innerJoin(knowledgeDocuments, eq(knowledgeChunks.documentId, knowledgeDocuments.id))
      .where(
        and(
          eq(knowledgeDocuments.status, KnowledgeDocumentStatus.READY),
          gte(similarityExpr, params.minSimilarity),
          params.category ? eq(knowledgeDocuments.category, params.category) : undefined,
        ),
      )
      .orderBy(asc(distanceExpr))
      .limit(params.topK);

    return rows.map((row) => {
      const similarity = Number(Number(row.similarity).toFixed(4));
      const category = row.category as QueryCategory;
      return {
        chunkId: row.chunkId,
        documentId: row.documentId,
        documentTitle: row.documentTitle,
        fileName: row.fileName ?? null,
        category,
        chunkIndex: row.chunkIndex,
        content: row.content,
        similarity,
        source: {
          documentId: row.documentId,
          documentTitle: row.documentTitle,
          fileName: row.fileName ?? null,
          category,
          chunkId: row.chunkId,
          chunkIndex: row.chunkIndex,
        },
      };
    });
  }
}
