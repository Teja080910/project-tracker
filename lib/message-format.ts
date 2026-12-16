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
      selectionStart: lineStart + nextBlock.length,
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
    selectionStart: lineStart + nextBlock.length,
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

/**
 * Slack-style list continuation on Enter.
 * Returns null when the current line is not a list item so the browser keeps
 * its normal newline behaviour.
 */
export function continueMessageListOnEnter(
  value: string,
  selectionStart: number,
  selectionEnd: number
): MessageFormatResult | null {
  if (selectionStart !== selectionEnd) return null;
  const caret = selectionStart;
  const lineStart = value.lastIndexOf('\n', Math.max(0, caret - 1)) + 1;
  const lineEndIndex = value.indexOf('\n', caret);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  // Only continue when the caret is at the end of the line.
  if (caret !== lineEnd) return null;

  const line = value.slice(lineStart, lineEnd);
  const orderedMatch = line.match(/^(\s*)(\d+\.)(?:\s+(.*))?$/);
  const bulletMatch = orderedMatch ? null : line.match(/^(\s*)([-*])\s+(.*)$/);
  const match = orderedMatch ?? bulletMatch;
  if (!match) return null;

  const indent = match[1] ?? '';
  const marker = match[2] ?? '-';
  const content = match[3] ?? '';
  const ordered = /^\d+\.$/.test(marker);
  const nextNumber = ordered ? Number.parseInt(marker, 10) + 1 : null;
  const nextMarker = ordered ? `${nextNumber}.` : marker;
  const insert = `\n${indent}${nextMarker} `;

  if (content.trim().length === 0) {
    // Pressing Enter on an empty item that follows another list item exits the list.
    const previousLine =
      lineStart > 0
        ? value.slice(value.lastIndexOf('\n', Math.max(0, lineStart - 2)) + 1, lineStart - 1)
        : '';
    const previousMatch = previousLine.match(/^(\s*)([-*]|\d+\.)(?:\s|$)/);
    const previousIsSameList =
      !!previousMatch &&
      previousMatch[1] === indent &&
      (/^\d+\.$/.test(previousMatch[2] ?? '') === ordered);
    if (previousIsSameList) {
      return {
        value: value.slice(0, lineStart) + value.slice(lineEnd),
        selectionStart: lineStart,
        selectionEnd: lineStart,
      };
    }
    // First item typed as "1." / "1. " auto-enables the next number on Enter.
    const normalizedLine = ordered && !line.endsWith(' ') ? `${line} ` : line;
    const nextValue =
      value.slice(0, lineStart) + normalizedLine + insert + value.slice(lineEnd);
    const nextCaret = lineStart + normalizedLine.length + insert.length;
    return {
      value: nextValue,
      selectionStart: nextCaret,
      selectionEnd: nextCaret,
    };
  }

  let nextValue = value.slice(0, lineEnd) + insert + value.slice(lineEnd);

  // Renumber consecutive following ordered items (1., 2. -> 2., 3.) like Slack.
  if (ordered) {
    const tail = value.slice(lineEnd);
    if (tail.startsWith('\n')) {
      const following = tail.slice(1).split('\n');
      let changed = false;
      for (let index = 0; index < following.length; index += 1) {
        const lineMatch = following[index]!.match(/^(\s*)(\d+)\.\s+/);
        if (!lineMatch || lineMatch[1] !== indent) break;
        following[index] = following[index]!.replace(
          /^(\s*)(\d+)\.\s+/,
          (_all, spacing: string, number: string) =>
            `${spacing}${Number.parseInt(number, 10) + 1}. `
        );
        changed = true;
      }
      if (changed) {
        nextValue = value.slice(0, lineEnd) + insert + '\n' + following.join('\n');
      }
    }
  }

  const nextCaret = lineEnd + insert.length;
  return {
    value: nextValue,
    selectionStart: nextCaret,
    selectionEnd: nextCaret,
  };
}
