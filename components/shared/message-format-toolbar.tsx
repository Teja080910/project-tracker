'use client';

import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  FileCode2,
  Link2,
  List,
  ListOrdered,
  Quote,
} from 'lucide-react';
import { MessageAiTools } from '@/components/shared/message-ai-tools';
import type { MessageFormat } from '@/lib/message-format';
import { cn } from '@/lib/utils';

const BUTTONS: Array<{
  format: MessageFormat;
  label: string;
  icon: typeof Bold;
  shortcut?: string;
}> = [
  { format: 'bold', label: 'Bold', icon: Bold, shortcut: 'Ctrl+B' },
  { format: 'italic', label: 'Italic', icon: Italic, shortcut: 'Ctrl+I' },
  { format: 'strike', label: 'Strikethrough', icon: Strikethrough, shortcut: 'Ctrl+Shift+X' },
  { format: 'code', label: 'Inline code', icon: Code, shortcut: 'Ctrl+E' },
  { format: 'link', label: 'Link', icon: Link2, shortcut: 'Ctrl+K' },
  { format: 'bulletList', label: 'Bullet list', icon: List, shortcut: 'Ctrl+Shift+8' },
  { format: 'numberedList', label: 'Numbered list', icon: ListOrdered, shortcut: 'Ctrl+Shift+7' },
  { format: 'quote', label: 'Quote', icon: Quote },
  { format: 'codeBlock', label: 'Code block', icon: FileCode2 },
];

interface MessageFormatToolbarProps {
  onFormat: (format: MessageFormat, linkUrl?: string) => void;
  disabled?: boolean;
  className?: string;
  value?: string;
  onChange?: (value: string) => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  aiTaskId?: string;
  aiProjectId?: string;
}

export function MessageFormatToolbar({
  onFormat,
  disabled = false,
  className,
  value,
  onChange,
  textareaRef,
  aiTaskId,
  aiProjectId,
}: MessageFormatToolbarProps) {
  const trigger = (format: MessageFormat) => {
    if (disabled) return;
    if (format === 'link') {
      const entered = window.prompt('Link URL (https://...)', 'https://');
      if (!entered?.trim()) return;
      onFormat(format, entered.trim());
      return;
    }
    onFormat(format);
  };

  const aiToolsEnabled = value !== undefined && !!onChange && !!textareaRef;

  return (
    <div
      role="toolbar"
      aria-label="Message formatting"
      className={cn(
        'flex flex-wrap items-center gap-0.5 rounded-md border border-border/60 bg-muted/30 p-1',
        className
      )}
    >
      {BUTTONS.map((button, index) => {
        const Icon = button.icon;
        const isSeparatorBefore = index > 0 && [4, 6, 8].includes(index);
        return (
          <span key={button.format} className="inline-flex items-center">
            {isSeparatorBefore && <span className="mx-0.5 h-4 w-px bg-border" />}
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => trigger(button.format)}
              disabled={disabled}
              title={button.shortcut ? `${button.label} (${button.shortcut})` : button.label}
              aria-label={button.label}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          </span>
        );
      })}
      {aiToolsEnabled && (
        <span className="inline-flex items-center">
          <span className="mx-0.5 h-4 w-px bg-border" />
          <MessageAiTools
            value={value}
            onChange={onChange}
            textareaRef={textareaRef}
            disabled={disabled}
            taskId={aiTaskId}
            projectId={aiProjectId}
            variant="toolbar"
          />
        </span>
      )}
    </div>
  );
}
