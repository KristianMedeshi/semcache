import { type FeatureExtractionPipeline, pipeline } from '@huggingface/transformers';
import { EMBEDDING_VALIDATION_LIMITS } from '@semcache/shared-dtos';

const pipelineCache = new Map<string, Promise<FeatureExtractionPipeline>>();

/**
 * Lazily initializes and caches a `fp32` `feature-extraction` pipeline for the
 * given model ID, returning the shared promise for concurrent or repeated requests.
 */
async function getFeatureExtractionPipeline(modelId: string): Promise<FeatureExtractionPipeline> {
  let cached = pipelineCache.get(modelId);
  if (!cached) {
    cached = pipeline('feature-extraction', modelId, {
      dtype: 'fp32',
    });
    pipelineCache.set(modelId, cached);
  }
  return cached;
}

/**
 * Truncates or zero-pads `rawVector` to `targetDimensions` and L2-normalizes
 * the result (rounded to 8 decimal places). If the squared norm is non-positive,
 * returns a unit vector `[1, 0, ...]` of length `targetDimensions`.
 */
export function normalizeEmbeddingVector(
  rawVector: ArrayLike<number>,
  targetDimensions: number = EMBEDDING_VALIDATION_LIMITS.DIMENSIONS,
): number[] {
  const result = Array.from({ length: targetDimensions }, () => 0);
  const copyLength = Math.min(rawVector.length, targetDimensions);
  let normSq = 0;

  for (let i = 0; i < copyLength; i += 1) {
    const val = rawVector[i] ?? 0;
    result[i] = val;
    normSq += val * val;
  }

  if (normSq <= 0) {
    result[0] = 1;
    return result;
  }

  const norm = Math.sqrt(normSq);
  for (let i = 0; i < targetDimensions; i += 1) {
    result[i] = Number(((result[i] ?? 0) / norm).toFixed(8));
  }
  return result;
}

/**
 * Generates L2-normalized multilingual embedding vectors for a batch of texts
 * using `@huggingface/transformers` (`feature-extraction` pipeline with mean
 * pooling and normalization), resizing each output row to `dimensions`.
 */
export async function computeTransformersEmbeddings(
  texts: string[],
  modelId: string,
  dimensions: number = EMBEDDING_VALIDATION_LIMITS.DIMENSIONS,
): Promise<number[][]> {
  const extractor = await getFeatureExtractionPipeline(modelId);
  const tensor = await extractor(texts, { pooling: 'mean', normalize: true });
  const rowSize = tensor.dims[1] ?? dimensions;
  const rawData = tensor.data as ArrayLike<number>;

  const embeddings: number[][] = [];
  for (let i = 0; i < texts.length; i += 1) {
    const start = i * rowSize;
    const slice = Array.prototype.slice.call(rawData, start, start + rowSize) as number[];
    embeddings.push(normalizeEmbeddingVector(slice, dimensions));
  }

  return embeddings;
}

/**
 * Estimates the token count of `text` using a ~4 characters-per-token heuristic.
 */
export function estimateTokenCount(text: string): number {
  return Math.ceil(text.trim().length / 4);
}
