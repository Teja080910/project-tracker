export type MessageFormat =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'codeBlock'
  | 'link'
  | 'bulletList'
  | 'numberedList'
  | 'quote';

export interface MessageFormatResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

function wrapSelection(
  value: string,
  start: number,
  end: number,
  marker: string,
  placeholder: string
): MessageFormatResult {
  const selected = value.slice(start, end);

  if (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(marker.length, selected.length - marker.length);
    return {
      value: value.slice(0, start) + inner + value.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  const before = value.slice(Math.max(0, start - marker.length), start);
  const after = value.slice(end, end + marker.length);
  if (before === marker && after === marker) {
    return {
      value: value.slice(0, start - marker.length) + selected + value.slice(end + marker.length),
      selectionStart: start - marker.length,
      selectionEnd: end - marker.length,
    };
  }

  const text = selected || placeholder;
  return {
    value: value.slice(0, start) + marker + text + marker + value.slice(end),
    selectionStart: start + marker.length,
    selectionEnd: start + marker.length + text.length,
  };
}

function applyLineFormat(
  value: string,
  start: number,
  end: number,
  format: 'bulletList' | 'numberedList' | 'quote' | 'codeBlock'
): MessageFormatResult {
  const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const foundEnd = value.indexOf('\n', end);
  const lineEnd = foundEnd === -1 ? value.length : foundEnd;
  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  if (format === 'codeBlock') {
    const trimmed = block.trim();
    if (trimmed.startsWith('```') && trimmed.endsWith('```')) {
      const openingEnd = block.indexOf('\n');
      const closingStart = block.lastIndexOf('\n');
      const inner =
        openingEnd !== -1 && closingStart > openingEnd
          ? block.slice(openingEnd + 1, closingStart)
          : '';
      return {
        value: value.slice(0, lineStart) + inner + value.slice(lineEnd),
        selectionStart: lineStart,
        selectionEnd: lineStart + inner.length,
      };
    }
    const nextBlock = `\`\`\`\n${block}\n\`\`\``;
    return {
      value: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
      selectionStart: lineStart + 4,
      selectionEnd: lineStart + 4 + block.length,
    };
  }

  if (format === 'quote') {
    const allQuoted = lines.every((line) => /^>\s?/.test(line));
    const updated = lines.map((line) =>
      allQuoted ? line.replace(/^>\s?/, '') : `> ${line}`
    );
    const nextBlock = updated.join('\n');
    return {
      value: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
      selectionStart: lineStart,
      selectionEnd: lineStart + nextBlock.length,
    };
  }

  const pattern = format === 'bulletList' ? /^-\s+/ : /^\d+\.\s+/;
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  const targetLines = nonEmpty.length > 0 ? nonEmpty : lines;
  const allApplied = targetLines.every((line) => pattern.test(line));
  let number = 1;
  const updated = lines.map((line) => {
    if (nonEmpty.length > 0 && line.trim().length === 0) return line;
    if (allApplied) return line.replace(pattern, '');
    return format === 'bulletList' ? `- ${line}` : `${number++}. ${line}`;
  });
  const nextBlock = updated.join('\n');
  return {
    value: value.slice(0, lineStart) + nextBlock + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + nextBlock.length,
  };
}

export function applyMessageFormat(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  format: MessageFormat,
  linkUrl?: string
): MessageFormatResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  switch (format) {
    case 'bold':
      return wrapSelection(value, start, end, '**', 'bold text');
    case 'italic':
      return wrapSelection(value, start, end, '*', 'italic text');
    case 'strike':
      return wrapSelection(value, start, end, '~~', 'strikethrough');
    case 'code':
      return wrapSelection(value, start, end, '`', 'code');
    case 'link': {
      const entered = (linkUrl ?? '').trim();
      if (!entered) return { value, selectionStart: start, selectionEnd: end };
      const url = /^[a-z][a-z0-9+.-]*:/i.test(entered) ? entered : `https://${entered}`;
      const selected = value.slice(start, end);
      const label = selected || 'link text';
      const snippet = `[${label}](${url})`;
      const next = value.slice(0, start) + snippet + value.slice(end);
      if (selected) {
        return {
          value: next,
          selectionStart: start + snippet.length,
          selectionEnd: start + snippet.length,
        };
      }
      return {
        value: next,
        selectionStart: start + 1,
        selectionEnd: start + 1 + label.length,
      };
    }
    case 'codeBlock':
    case 'bulletList':
    case 'numberedList':
    case 'quote':
      return applyLineFormat(value, start, end, format);
  }
}

export function getMessageFormatShortcut(event: {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): MessageFormat | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'b' && !event.shiftKey) return 'bold';
  if (key === 'i' && !event.shiftKey) return 'italic';
  if (key === 'e' && !event.shiftKey) return 'code';
  if (key === 'k' && !event.shiftKey) return 'link';
  if ((key === 'x' || event.code === 'KeyX') && event.shiftKey) return 'strike';
  if (event.shiftKey && (key === '7' || event.code === 'Digit7')) return 'numberedList';
  if (event.shiftKey && (key === '8' || event.code === 'Digit8')) return 'bulletList';
  return null;
}
