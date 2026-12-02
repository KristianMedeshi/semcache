import { Injectable } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import {
  EMBEDDING_VALIDATION_LIMITS,
  type GenerateEmbeddingsRequestDto,
  type GenerateEmbeddingsResponseDto,
} from '@semcache/shared-dtos';
import type { EmbeddingEnv } from '../config/embedding.env';
import { computeTransformersEmbeddings, estimateTokenCount } from './transformers-embedding.util';

@Injectable()
export class EmbeddingService {
  constructor(private readonly config: ConfigService<EmbeddingEnv, true>) {}

  async generateEmbeddings(
    dto: GenerateEmbeddingsRequestDto,
  ): Promise<GenerateEmbeddingsResponseDto> {
    const model = dto.model?.trim() || this.config.getOrThrow('EMBEDDING_MODEL');
    const startedAt = performance.now();
    const dimensions = EMBEDDING_VALIDATION_LIMITS.DIMENSIONS;

    const embeddings = await computeTransformersEmbeddings(dto.texts, model, dimensions);
    const totalTokens = dto.texts.reduce((sum, text) => sum + estimateTokenCount(text), 0);

    return {
      embeddings,
      model,
      dimensions,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
      usage: { totalTokens },
    };
  }
}
