import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@semcache/shared-config';
import type { BenchmarkDatasetInfoDto } from '@semcache/shared-dtos';
import { QueryCategory } from '@semcache/shared-types';
import type { BenchmarkEnv } from '../config/benchmark.env';
import type { BenchmarkDatasetRecord } from './benchmark-stats.util';

export interface ParsedTelecomKbDocument {
  sourceId: string;
  category: QueryCategory;
  title: string;
  fileName: string;
  content: string;
}

const VALID_CATEGORIES = new Set<string>(Object.values(QueryCategory));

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

  private resolveKbPath(): string | null {
    const configured = this.config.get('BENCHMARK_KB_PATH');
    if (configured && existsSync(configured)) {
      return configured;
    }

    const localKb = resolve(process.cwd(), 'data', 'telecom-kb.md');
    if (existsSync(localKb)) {
      return localKb;
    }

    const workspaceRoot = findWorkspaceRoot(process.cwd());
    if (workspaceRoot) {
      const repoKb = join(workspaceRoot, 'tests', 'load', 'data', 'telecom-kb.md');
      if (existsSync(repoKb)) {
        return repoKb;
      }
    }

    return null;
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

  parseTelecomKbDocuments(): ParsedTelecomKbDocument[] {
    const kbPath = this.resolveKbPath();
    if (!kbPath) {
      return [];
    }

    const raw = readFileSync(kbPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    const docs = new Map<
      string,
      { sourceId: string; category: QueryCategory; firstHeading: string; sections: string[] }
    >();

    let currentSourceId: string | null = null;
    let currentCategory: QueryCategory = QueryCategory.GENERAL;
    let buffer: string[] = [];

    const flush = () => {
      if (!currentSourceId || buffer.length === 0) {
        return;
      }
      const content = buffer.join('\n').trim();
      if (!content) {
        return;
      }
      const existing = docs.get(currentSourceId);
      const headingMatch = /^##+\s+(.+)$/m.exec(content);
      const heading = headingMatch ? headingMatch[1].trim() : currentSourceId;
      if (existing) {
        existing.sections.push(content);
      } else {
        docs.set(currentSourceId, {
          sourceId: currentSourceId,
          category: currentCategory,
          firstHeading: heading,
          sections: [content],
        });
      }
    };

    const markerRegex = /<!--\s*source_id:\s*([a-z0-9-]+)\s*\|\s*category:\s*([a-z_]+)\s*-->/;
    for (const line of lines) {
      const match = markerRegex.exec(line);
      if (match) {
        flush();
        currentSourceId = match[1];
        currentCategory = VALID_CATEGORIES.has(match[2])
          ? (match[2] as QueryCategory)
          : QueryCategory.GENERAL;
        buffer = [];
        continue;
      }
      if (currentSourceId) {
        buffer.push(line);
      }
    }
    flush();

    return [...docs.values()].map((doc) => ({
      sourceId: doc.sourceId,
      category: doc.category,
      title: `[${doc.sourceId}] ${doc.firstHeading}`.slice(0, 200),
      fileName: `${doc.sourceId}.md`,
      content: doc.sections.join('\n\n---\n\n'),
    }));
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

    const kbDocs = this.parseTelecomKbDocuments();
    return {
      datasetName: 'dataset_2000.jsonl',
      totalQueries: dataset.length,
      countsByType: {
        base,
        paraphrase,
        hard_negative: hardNegative,
      },
      kbAvailable: kbDocs.length > 0,
      kbDocumentCount: kbDocs.length,
      grafanaBaseUrl,
    };
  }
}
