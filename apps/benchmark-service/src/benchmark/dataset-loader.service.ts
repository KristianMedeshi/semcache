import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import { BENCHMARK_VALIDATION_LIMITS, type BenchmarkDatasetInfoDto } from '@semcache/shared-dtos';
import type { BenchmarkEnv } from '../config/benchmark.env';
import type { BenchmarkDatasetRecord } from './benchmark-stats.util';

function findWorkspaceRoot(startDir: string): string | null {
  let currentDir = resolve(startDir);
  while (true) {
    if (existsSync(join(currentDir, 'pnpm-workspace.yaml'))) {
      return currentDir;
    }
    const parent = dirname(currentDir);
    if (parent === currentDir) {
      return null;
    }
    currentDir = parent;
  }
}

const ALLOWED_DATASET_SIZES = new Set<number>(BENCHMARK_VALIDATION_LIMITS.ALLOWED_REQUEST_COUNTS);

@Injectable()
export class DatasetLoaderService {
  private readonly logger = new Logger(DatasetLoaderService.name);
  private readonly cachedDatasets = new Map<string, BenchmarkDatasetRecord[]>();
  private cachedLookup: Map<string, BenchmarkDatasetRecord> | null = null;

  constructor(private readonly config: ConfigService<BenchmarkEnv, true>) {}

  private resolveDatasetPath(fileName = 'dataset_2000.jsonl'): string {
    const configured = this.config.get('BENCHMARK_DATASET_PATH');
    if (configured) {
      if (fileName === 'dataset_2000.jsonl' && existsSync(configured)) {
        return configured;
      }
      const sibling = join(dirname(configured), fileName);
      if (existsSync(sibling)) {
        return sibling;
      }
    }

    const localData = resolve(process.cwd(), 'data', fileName);
    if (existsSync(localData)) {
      return localData;
    }

    const workspaceRoot = findWorkspaceRoot(process.cwd());
    if (workspaceRoot) {
      const repoData = join(workspaceRoot, 'data', fileName);
      if (existsSync(repoData)) {
        return repoData;
      }
    }

    throw new Error(
      `Unable to locate ${fileName}. Ensure data/${fileName} exists or set BENCHMARK_DATASET_PATH.`,
    );
  }

  getDataset(totalRequests: number = 2000): readonly BenchmarkDatasetRecord[] {
    if (!ALLOWED_DATASET_SIZES.has(totalRequests)) {
      throw new BadRequestException(
        `Unsupported benchmark request count: ${totalRequests}. Allowed values: ${BENCHMARK_VALIDATION_LIMITS.ALLOWED_REQUEST_COUNTS.join(', ')}`,
      );
    }

    const fileName = `dataset_${totalRequests}.jsonl`;
    const datasetPath = this.resolveDatasetPath(fileName);
    const cached = this.cachedDatasets.get(datasetPath);
    if (cached) {
      return cached;
    }

    const raw = readFileSync(datasetPath, 'utf8');
    const records = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as BenchmarkDatasetRecord);

    this.cachedDatasets.set(datasetPath, records);
    this.cachedLookup ??= new Map();
    for (const item of records) {
      this.cachedLookup.set(item.query.trim(), item);
    }
    this.logger.log(`Loaded ${records.length} benchmark queries from ${datasetPath}`);
    return records;
  }

  getQueryLookupMap(): ReadonlyMap<string, BenchmarkDatasetRecord> {
    if (!this.cachedLookup) {
      this.getDataset();
    }
    return this.cachedLookup ?? new Map();
  }

  getDatasetInfo(grafanaBaseUrl: string | null): BenchmarkDatasetInfoDto {
    const dataset = this.getDataset();
    let base = 0;
    let paraphrase = 0;
    let hardNegative = 0;

    for (const item of dataset) {
      if (item.type === 'base') base += 1;
      else if (item.type === 'paraphrase') paraphrase += 1;
      else if (item.type === 'hard_negative') hardNegative += 1;
    }

    return {
      datasetName: 'dataset_2000.jsonl',
      totalQueries: dataset.length,
      countsByType: {
        base,
        paraphrase,
        hard_negative: hardNegative,
      },
      kbAvailable: true,
      kbDocumentCount: 21,
      grafanaBaseUrl,
    };
  }
}
