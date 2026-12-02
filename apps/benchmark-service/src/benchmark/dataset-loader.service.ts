import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type { BenchmarkDatasetInfoDto } from '@semcache/shared-dtos';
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

@Injectable()
export class DatasetLoaderService {
  private readonly logger = new Logger(DatasetLoaderService.name);
  private cachedDataset: BenchmarkDatasetRecord[] | null = null;
  private cachedLookup: Map<string, BenchmarkDatasetRecord> | null = null;

  constructor(private readonly config: ConfigService<BenchmarkEnv, true>) {}

  private resolveDatasetPath(): string {
    const configured = this.config.get('BENCHMARK_DATASET_PATH');
    if (configured && existsSync(configured)) {
      return configured;
    }

    const localData = resolve(process.cwd(), 'data', 'dataset_2000.jsonl');
    if (existsSync(localData)) {
      return localData;
    }

    const workspaceRoot = findWorkspaceRoot(process.cwd());
    if (workspaceRoot) {
      const repoData = join(workspaceRoot, 'tests', 'load', 'data', 'dataset_2000.jsonl');
      if (existsSync(repoData)) {
        return repoData;
      }
    }

    throw new Error(
      'Unable to locate dataset_2000.jsonl. Set BENCHMARK_DATASET_PATH or ensure tests/load/data/dataset_2000.jsonl exists.',
    );
  }

  getDataset(): readonly BenchmarkDatasetRecord[] {
    if (this.cachedDataset) {
      return this.cachedDataset;
    }

    const datasetPath = this.resolveDatasetPath();
    const raw = readFileSync(datasetPath, 'utf8');
    const records = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as BenchmarkDatasetRecord);

    this.cachedDataset = records;
    this.cachedLookup = new Map(records.map((item) => [item.query.trim(), item]));
    this.logger.log(`Loaded ${records.length} benchmark queries from ${datasetPath}`);
    return this.cachedDataset;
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
