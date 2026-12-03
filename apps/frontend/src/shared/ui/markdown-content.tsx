import type { ReactNode } from 'react';
import { Fragment } from 'react';
import { cn } from '@/shared/lib/utils';
import { renderInlineTokens } from '@/shared/ui/markdown-inline';

export interface MarkdownContentProps {
  content: string;
  className?: string;
}

function isBlockStart(trimmed: string): boolean {
  return (
    trimmed.startsWith('```') ||
    /^(#{1,3})\s+/.test(trimmed) ||
    trimmed.startsWith('>') ||
    /^[-*]\s+/.test(trimmed) ||
    /^\d+\.\s+/.test(trimmed)
  );
}

function collectMatchingLines(
  lines: string[],
  startIndex: number,
  matcher: (trimmed: string) => boolean,
  stripPrefix: (trimmed: string) => string,
): { items: string[]; nextIndex: number } {
  const items: string[] = [];
  let idx = startIndex;
  while (idx < lines.length) {
    const trimmed = lines[idx].trim();
    if (!matcher(trimmed)) break;
    items.push(stripPrefix(trimmed));
    idx += 1;
  }
  return { items, nextIndex: idx };
}

export function MarkdownContent({ content, className }: MarkdownContentProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre
          key={`code-${i}`}
          className="overflow-x-auto rounded-lg border bg-secondary/70 p-3 font-mono text-xs leading-relaxed text-foreground"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingClass =
        level === 1
          ? 'text-base font-semibold text-foreground mt-2'
          : level === 2
            ? 'text-sm font-semibold text-foreground mt-2'
            : 'text-sm font-medium text-foreground mt-1.5';
      blocks.push(
        <h4 key={`h-${i}`} className={headingClass}>
          {renderInlineTokens(headingMatch[2])}
        </h4>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const { items: quoteLines, nextIndex } = collectMatchingLines(
        lines,
        i,
        (line) => line.startsWith('>'),
        (line) => line.replace(/^>\s?/, ''),
      );
      i = nextIndex;
      blocks.push(
        <blockquote
          key={`quote-${i}`}
          className="rounded-lg border-l-3 border-accent-foreground/60 bg-accent/60 px-3.5 py-2.5 text-sm text-accent-foreground"
        >
          {quoteLines.map((qLine, idx) => (
            <Fragment key={idx}>
              {idx > 0 ? <br /> : null}
              {renderInlineTokens(qLine)}
            </Fragment>
          ))}
        </blockquote>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const { items, nextIndex } = collectMatchingLines(
        lines,
        i,
        (line) => /^[-*]\s+/.test(line),
        (line) => line.replace(/^[-*]\s+/, ''),
      );
      i = nextIndex;
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const { items, nextIndex } = collectMatchingLines(
        lines,
        i,
        (line) => /^\d+\.\s+/.test(line),
        (line) => line.replace(/^\d+\.\s+/, ''),
      );
      i = nextIndex;
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineTokens(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const { items: paraLines, nextIndex } = collectMatchingLines(
      lines,
      i,
      (line) => line !== '' && !isBlockStart(line),
      (line) => line,
    );
    i = nextIndex;
    blocks.push(
      <p key={`p-${i}`} className="text-sm leading-relaxed break-words">
        {paraLines.map((pLine, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInlineTokens(pLine)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className={cn('space-y-2.5', className)}>{blocks}</div>;
}
