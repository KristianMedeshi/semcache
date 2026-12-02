import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { QueryCategory } from '@semcache/shared-types';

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

/**
 * Resolves the path to `telecom-kb.md` from explicit config, container `/app/data`, or monorepo `tests/load/data`.
 */
export function resolveTelecomKbPath(configuredPath?: string): string {
  if (configuredPath && existsSync(configuredPath)) {
    return configuredPath;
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

  throw new Error(
    'Unable to locate telecom-kb.md. Set TELECOM_KB_PATH or ensure tests/load/data/telecom-kb.md exists.',
  );
}

/**
 * Parses `telecom-kb.md` into per-`source_id` markdown documents for Knowledge Base ingestion.
 */
export function parseTelecomKbDocuments(kbPath: string): ParsedTelecomKbDocument[] {
  const raw = readFileSync(kbPath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const docs = new Map<
    string,
    { sourceId: string; category: QueryCategory; firstHeading: string; sections: string[] }
  >();

  let currentSourceId: string | null = null;
  let currentCategory: QueryCategory = QueryCategory.GENERAL;
  let currentHeading: string | null = null;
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
    if (existing) {
      existing.sections.push(content);
    } else {
      docs.set(currentSourceId, {
        sourceId: currentSourceId,
        category: currentCategory,
        firstHeading: currentHeading || currentSourceId,
        sections: [content],
      });
    }
  };

  const markerRegex = /^<!--\s*source_id:\s*(kb-[a-z0-9-]+)\s*\|\s*category:\s*([a-z_]+)\s*-->$/;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nextLine = lines[i + 1] ?? '';
    const headingMatch = /^###\s+\d+\.\d+\s+(.+)$/.exec(line);
    const markerMatch = markerRegex.exec(nextLine.trim());

    if (headingMatch && markerMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
      currentSourceId = markerMatch[1];
      currentCategory = VALID_CATEGORIES.has(markerMatch[2])
        ? (markerMatch[2] as QueryCategory)
        : QueryCategory.GENERAL;
      buffer = [line];
      i += 1;
      continue;
    }

    if (/^##\s+(10|11|12|13)\./.test(line)) {
      flush();
      currentSourceId = null;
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
