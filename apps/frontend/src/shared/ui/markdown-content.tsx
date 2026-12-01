import type { ReactNode } from 'react';
import { Fragment } from 'react';
import { cn } from '@/shared/lib/utils';

export interface MarkdownContentProps {
  content: string;
  className?: string;
}

const INLINE_TOKEN_REGEX =
  /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\))/g;

function renderInlineToken(token: string, key: string): ReactNode {
  if (token.startsWith('**') && token.endsWith('**')) {
    return (
      <strong key={key} className="font-semibold text-foreground">
        {token.slice(2, -2)}
      </strong>
    );
  }
  if (token.startsWith('`') && token.endsWith('`')) {
    return (
      <code
        key={key}
        className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[0.85em] text-secondary-foreground"
      >
        {token.slice(1, -1)}
      </code>
    );
  }
  if (token.startsWith('*') && token.endsWith('*')) {
    return (
      <em key={key} className="italic">
        {token.slice(1, -1)}
      </em>
    );
  }
  if (token.startsWith('[')) {
    const closeBracket = token.indexOf(']');
    const label = token.slice(1, closeBracket);
    const href = token.slice(closeBracket + 2, -1);
    const isExternal = href.startsWith('http://') || href.startsWith('https://');
    return (
      <a
        key={key}
        href={href}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        className="font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
      >
        {label}
      </a>
    );
  }
  return token;
}

function renderInlineTokens(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  INLINE_TOKEN_REGEX.lastIndex = 0;
  while ((match = INLINE_TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    parts.push(renderInlineToken(token, `${match.index}-${token.length}`));
    lastIndex = INLINE_TOKEN_REGEX.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [text];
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
          className="rounded-lg border-l-3 border-cyan-500 bg-accent/60 px-3.5 py-2.5 text-sm text-accent-foreground"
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
