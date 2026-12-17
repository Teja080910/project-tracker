'use client';

import { Fragment, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface MentionMember {
  id: string;
  email: string;
  full_name?: string | null;
}

interface FormattedMessageProps {
  text: string;
  members: MentionMember[];
  currentUserId?: string;
  className?: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^(https?:|mailto:)/i.test(url)) return url;
  if (/^www\./i.test(url)) return `https://${url}`;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  return null;
}

function renderPlainText(
  text: string,
  keyPrefix: string,
  members: MentionMember[],
  currentUserId?: string
): ReactNode[] {
  if (!text) return [];
  const sorted = members
    .filter((member) => member.full_name || member.email)
    .sort(
      (a, b) =>
        (b.full_name ?? b.email).length - (a.full_name ?? a.email).length
    );
  if (sorted.length === 0) return [text];
  const pattern = sorted
    .map((member) => `@${escapeRegex(member.full_name ?? member.email)}`)
    .join('|');
  if (!pattern) return [text];
  const parts = text.split(new RegExp(`(${pattern})`));
  return parts.map((part, index) => {
    const member = sorted.find(
      (item) => `@${item.full_name ?? item.email}` === part
    );
    if (!member) return <Fragment key={`${keyPrefix}-${index}`}>{part}</Fragment>;
    const name = member.full_name ?? member.email;
    const isMe = member.id === currentUserId;
    return (
      <span
        key={`${keyPrefix}-${index}`}
        className={cn(
          'font-semibold px-1.5 py-0.5 rounded-md text-white text-[13px]',
          isMe ? 'bg-green-600' : 'bg-[#800000]'
        )}
      >
        {name}
      </span>
    );
  });
}

function renderInline(
  text: string,
  keyPrefix: string,
  members: MentionMember[],
  currentUserId?: string
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let buffer = '';
  let index = 0;
  let nodeIndex = 0;

  const flush = () => {
    if (!buffer) return;
    nodes.push(
      <Fragment key={`${keyPrefix}-t${nodeIndex++}`}>
        {renderPlainText(buffer, `${keyPrefix}-p${nodeIndex}`, members, currentUserId)}
      </Fragment>
    );
    buffer = '';
  };

  while (index < text.length) {
    const rest = text.slice(index);

    if (rest[0] === '\\' && index + 1 < text.length) {
      buffer += text[index + 1];
      index += 2;
      continue;
    }

    if (rest[0] === '`') {
      const match = rest.match(/^`([^`\n]+)`/);
      if (match) {
        flush();
        nodes.push(
          <code
            key={`${keyPrefix}-c${nodeIndex++}`}
            className="rounded bg-black/10 px-1 py-0.5 font-mono text-[0.9em] dark:bg-white/10"
          >
            {match[1]}
          </code>
        );
        index += match[0].length;
        continue;
      }
    }

    if (rest.startsWith('**') || rest.startsWith('__')) {
      const marker = rest.slice(0, 2);
      const close = rest.indexOf(marker, 2);
      if (close > 2) {
        flush();
        const inner = rest.slice(2, close);
        nodes.push(
          <strong key={`${keyPrefix}-b${nodeIndex++}`}>
            {renderInline(inner, `${keyPrefix}-b${nodeIndex}`, members, currentUserId)}
          </strong>
        );
        index += close + 2;
        continue;
      }
    }

    if (rest.startsWith('~~')) {
      const close = rest.indexOf('~~', 2);
      if (close > 2) {
        flush();
        const inner = rest.slice(2, close);
        nodes.push(
          <del key={`${keyPrefix}-s${nodeIndex++}`}>
            {renderInline(inner, `${keyPrefix}-s${nodeIndex}`, members, currentUserId)}
          </del>
        );
        index += close + 2;
        continue;
      }
    }

    if (rest[0] === '*' || rest[0] === '_') {
      const marker = rest[0];
      const close = rest.indexOf(marker, 1);
      const charBefore = text[index - 1] ?? '';
      const charAfter = text[index + 1] ?? '';
      const insideWord =
        marker === '_' && /\w/.test(charBefore) && /\w/.test(charAfter);
      if (close > 1 && !insideWord) {
        flush();
        const inner = rest.slice(1, close);
        nodes.push(
          <em key={`${keyPrefix}-i${nodeIndex++}`}>
            {renderInline(inner, `${keyPrefix}-i${nodeIndex}`, members, currentUserId)}
          </em>
        );
        index += close + 1;
        continue;
      }
    }

    if (rest[0] === '[') {
      const match = rest.match(/^\[([^\]]+)\]\(([^)\s]+)\)/);
      if (match) {
        const href = safeHref(match[2]!);
        if (href) {
          flush();
          nodes.push(
            <a
              key={`${keyPrefix}-a${nodeIndex++}`}
              href={href}
              target={href.startsWith('/') ? undefined : '_blank'}
              rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
              className="font-medium underline underline-offset-2 break-words"
            >
              {renderInline(match[1]!, `${keyPrefix}-a${nodeIndex}`, members, currentUserId)}
            </a>
          );
          index += match[0].length;
          continue;
        }
      }
    }

    buffer += text[index];
    index += 1;
  }

  flush();
  return nodes;
}

function isBlockStart(line: string): boolean {
  return (
    line.trim().startsWith('```') ||
    /^\s*[-*]\s+/.test(line) ||
    /^\s*\d+\.\s+/.test(line) ||
    /^\s*>\s?/.test(line)
  );
}

export function FormattedMessage({
  text,
  members,
  currentUserId,
  className,
}: FormattedMessageProps) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index]!;

    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index]!.trim().startsWith('```')) {
        codeLines.push(lines[index]!);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(
        <pre
          key={`code-${index}`}
          className="my-2 overflow-x-auto rounded-lg bg-black/10 p-2 font-mono text-xs leading-relaxed dark:bg-white/10"
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    const bullet = line.match(/^\s*[-*]\s+/);
    if (bullet) {
      const items: string[] = [];
      while (index < lines.length) {
        const match = lines[index]!.match(/^\s*[-*]\s+(.*)$/);
        if (!match) break;
        items.push(match[1]!);
        index += 1;
      }
      blocks.push(
        <ul
          key={`ul-${index}`}
          className="my-1 list-disc space-y-0.5 pl-5 marker:text-current/70"
        >
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>
              {renderInline(
                item,
                `ul-${index}-${itemIndex}`,
                members,
                currentUserId
              )}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    const numbered = line.match(/^\s*(\d+)\.\s+/);
    if (numbered) {
      const items: string[] = [];
      while (index < lines.length) {
        const match = lines[index]!.match(/^\s*\d+\.\s+(.*)$/);
        if (!match) break;
        items.push(match[1]!);
        index += 1;
      }
      const start = Math.max(1, Number(numbered[1]) || 1);
      blocks.push(
        <ol
          key={`ol-${index}`}
          start={start}
          className="my-1 list-decimal space-y-0.5 pl-5 marker:text-current/70"
        >
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>
              {renderInline(
                item,
                `ol-${index}-${itemIndex}`,
                members,
                currentUserId
              )}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index]!)) {
        quoteLines.push(lines[index]!.replace(/^\s*>\s?/, ''));
        index += 1;
      }
      blocks.push(
        <blockquote
          key={`quote-${index}`}
          className="my-1 border-l-2 border-current/30 pl-3 opacity-90"
        >
          {quoteLines.map((quoteLine, quoteIndex) => (
            <Fragment key={quoteIndex}>
              {quoteIndex > 0 && <br />}
              {renderInline(
                quoteLine,
                `quote-${index}-${quoteIndex}`,
                members,
                currentUserId
              )}
            </Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    if (line.trim() === '') {
      index += 1;
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      index < lines.length &&
      lines[index]!.trim() !== '' &&
      !isBlockStart(lines[index]!)
    ) {
      paragraphLines.push(lines[index]!);
      index += 1;
    }
    blocks.push(
      <p key={`p-${index}`} className="whitespace-pre-wrap">
        {paragraphLines.map((paragraphLine, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && <br />}
            {renderInline(
              paragraphLine,
              `p-${index}-${lineIndex}`,
              members,
              currentUserId
            )}
          </Fragment>
        ))}
      </p>
    );
  }

  return (
    <div className={cn('min-w-0 max-w-full space-y-1.5 break-words whitespace-normal [overflow-wrap:anywhere]', className)}>
      {blocks.length > 0 ? blocks : <p className="opacity-70"> </p>}
    </div>
  );
}
