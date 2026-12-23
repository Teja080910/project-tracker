'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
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
  Sparkles,
  Mic,
  MicOff,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { platform, type AiRewriteMode } from '@/lib/platform/client';
import {
  getSpeechRecognitionConstructor,
  type SpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '@/lib/speech-recognition';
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

const AI_MODES: Array<{ value: AiRewriteMode; label: string; hint: string }> = [
  { value: 'improve', label: 'Improve', hint: 'Clarity & grammar' },
  { value: 'rephrase', label: 'Rephrase', hint: 'Different wording' },
  { value: 'shorten', label: 'Shorten', hint: 'More concise' },
  { value: 'fix_grammar', label: 'Fix grammar', hint: 'Spelling & punctuation' },
];

type MicState = 'idle' | 'listening' | 'transcribing';

interface InsertionBase {
  value: string;
  start: number;
  end: number;
}

const ICON_BUTTON_CLASS =
  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';

interface MessageFormatToolbarProps {
  onFormat: (format: MessageFormat, linkUrl?: string) => void;
  disabled?: boolean;
  className?: string;
  value?: string;
  onChange?: (value: string) => void;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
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
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPreview, setAiPreview] = useState<string | null>(null);
  const [micState, setMicState] = useState<MicState>('idle');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const insertionBaseRef = useRef<InsertionBase | null>(null);
  const finalTranscriptRef = useRef('');
  const mountedRef = useRef(true);
  const aiOpenRef = useRef(false);
  const valueRef = useRef(value ?? '');
  const onChangeRef = useRef(onChange);
  const textareaRefRef = useRef(textareaRef);
  valueRef.current = value ?? '';
  onChangeRef.current = onChange;
  textareaRefRef.current = textareaRef;
  aiOpenRef.current = aiOpen;

  const stopMediaStream = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };

  const captureInsertionBase = (): InsertionBase => {
    const textarea = textareaRef?.current;
    const current = valueRef.current;
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? start;
    return { value: current, start, end };
  };

  const insertAtBase = (base: InsertionBase, spoken: string) => {
    const text = spoken.trim();
    if (!text) {
      onChangeRef.current?.(base.value);
      return;
    }
    const before = base.value.slice(0, base.start);
    const after = base.value.slice(base.end);
    const separator =
      before.length > 0 && !/\s$/.test(before) && !/^\s/.test(text) ? ' ' : '';
    const next = `${before}${separator}${text}${after}`;
    onChangeRef.current?.(next);
    const caret = before.length + separator.length + text.length;
    requestAnimationFrame(() => {
      const textarea = textareaRefRef.current?.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    });
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          recognition.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder) {
        recorder.ondataavailable = null;
        recorder.onerror = null;
        recorder.onstop = null;
        if (recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
        mediaRecorderRef.current = null;
      }
      stopMediaStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runRewrite = async (mode: AiRewriteMode) => {
    const text = valueRef.current.trim();
    if (!text || aiLoading) return;
    setAiLoading(true);
    setAiPreview(null);
    const { data, error } = await platform.ai.rewrite({
      text,
      mode,
      taskId: aiTaskId,
      projectId: aiProjectId,
    });
    if (!mountedRef.current) return;
    setAiLoading(false);
    if (error || !data?.text) {
      toast.error(error?.message ?? 'Could not rewrite message');
      return;
    }
    if (!aiOpenRef.current) return;
    setAiPreview(data.text);
  };

  const applyAiPreview = () => {
    if (aiPreview === null) return;
    const next = aiPreview;
    onChangeRef.current?.(next);
    setAiPreview(null);
    setAiOpen(false);
    requestAnimationFrame(() => {
      const textarea = textareaRefRef.current?.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(next.length, next.length);
    });
  };

  const startSpeechRecognition = (SpeechRecognitionCtor: SpeechRecognitionConstructor) => {
    const recognition = new SpeechRecognitionCtor();
    insertionBaseRef.current = captureInsertionBase();
    finalTranscriptRef.current = '';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang =
      (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
    recognition.onresult = (event) => {
      let interim = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (!result) continue;
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) finalTranscriptRef.current += transcript;
        else interim += transcript;
      }
      const base = insertionBaseRef.current;
      if (!base) return;
      insertAtBase(base, `${finalTranscriptRef.current}${interim}`);
    };
    recognition.onerror = (event) => {
      if (event.error === 'aborted' || event.error === 'no-speech') return;
      const messages: Record<string, string> = {
        'not-allowed': 'Microphone permission denied',
        'service-not-allowed': 'Speech recognition is unavailable',
        network: 'Speech recognition network error',
        'audio-capture': 'No microphone found',
      };
      toast.error(messages[event.error ?? ''] ?? 'Voice input failed');
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      insertionBaseRef.current = null;
      finalTranscriptRef.current = '';
      if (mountedRef.current) setMicState('idle');
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setMicState('listening');
    } catch {
      recognitionRef.current = null;
      insertionBaseRef.current = null;
      toast.error('Could not start voice input');
      setMicState('idle');
    }
  };

  const startRecorderFallback = async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      toast.error('Voice input is not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const mimeType =
        candidates.find((candidate) => MediaRecorder.isTypeSupported?.(candidate)) ?? '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      insertionBaseRef.current = captureInsertionBase();
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stopMediaStream();
        mediaRecorderRef.current = null;
        insertionBaseRef.current = null;
        if (mountedRef.current) {
          setMicState('idle');
          toast.error('Recording failed');
        }
      };
      recorder.onstop = async () => {
        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        const recordedType = recorder.mimeType || mimeType || 'audio/webm';
        stopMediaStream();
        mediaRecorderRef.current = null;
        const base = insertionBaseRef.current;
        insertionBaseRef.current = null;
        if (!mountedRef.current) return;
        if (!chunks.length) {
          setMicState('idle');
          return;
        }
        const blob = new Blob(chunks, { type: recordedType });
        setMicState('transcribing');
        const language = typeof navigator !== 'undefined' ? navigator.language : undefined;
        const { data, error } = await platform.ai.transcribe(blob, { language });
        if (!mountedRef.current) return;
        if (error || !data?.text) {
          toast.error(error?.message ?? 'Could not transcribe audio');
          setMicState('idle');
          return;
        }
        if (base) insertAtBase(base, data.text);
        setMicState('idle');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setMicState('listening');
    } catch (error) {
      stopMediaStream();
      mediaRecorderRef.current = null;
      insertionBaseRef.current = null;
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        toast.error('Microphone permission denied');
      } else if (name === 'NotFoundError') {
        toast.error('No microphone found');
      } else {
        toast.error('Could not start microphone');
      }
      setMicState('idle');
    }
  };

  const stopRecording = () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        try {
          recognition.abort();
        } catch {
          // ignore
        }
      }
      return;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        stopMediaStream();
        mediaRecorderRef.current = null;
        insertionBaseRef.current = null;
        setMicState('idle');
      }
    }
  };

  const toggleMic = () => {
    if (disabled || !aiToolsEnabled || aiLoading || micState === 'transcribing') return;
    if (micState === 'listening') {
      stopRecording();
      return;
    }
    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    if (SpeechRecognitionCtor) startSpeechRecognition(SpeechRecognitionCtor);
    else void startRecorderFallback();
  };

  const handleAiOpenChange = (open: boolean) => {
    if (!open) setAiPreview(null);
    setAiOpen(open);
  };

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
              className={ICON_BUTTON_CLASS}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          </span>
        );
      })}

      {aiToolsEnabled && (
        <span className="inline-flex items-center">
          <span className="mx-0.5 h-4 w-px bg-border" />
          <Popover open={aiOpen} onOpenChange={handleAiOpenChange}>
            <PopoverTrigger asChild>
              <button
                type="button"
                disabled={disabled || aiLoading || micState !== 'idle' || !value?.trim()}
                title="Rewrite with AI"
                aria-label="Rewrite with AI"
                className={ICON_BUTTON_CLASS}
              >
                {aiLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" side="top" className="w-80 p-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Rewrite message
                </div>
                {aiPreview === null ? (
                  aiLoading ? (
                    <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Rewriting...
                    </div>
                  ) : (
                    <div className="grid gap-0.5">
                      {AI_MODES.map((mode) => (
                        <button
                          key={mode.value}
                          type="button"
                          onClick={() => void runRewrite(mode.value)}
                          className="flex w-full items-start justify-between gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
                        >
                          <span className="text-sm font-medium">{mode.label}</span>
                          <span className="pt-0.5 text-[11px] text-muted-foreground">
                            {mode.hint}
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : (
                  <>
                    <div className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-md border border-border/60 bg-muted/30 p-2 text-sm">
                      {aiPreview}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setAiPreview(null)}
                        disabled={aiLoading}
                      >
                        Try another
                      </Button>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setAiPreview(null);
                            setAiOpen(false);
                          }}
                        >
                          Cancel
                        </Button>
                        <Button type="button" size="sm" onClick={applyAiPreview}>
                          Replace
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </PopoverContent>
          </Popover>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggleMic}
            disabled={disabled || aiLoading || micState === 'transcribing'}
            title={
              micState === 'listening'
                ? 'Stop voice input'
                : micState === 'transcribing'
                  ? 'Transcribing...'
                  : 'Dictate message'
            }
            aria-label={micState === 'listening' ? 'Stop voice input' : 'Dictate message'}
            aria-pressed={micState === 'listening'}
            className={cn(
              ICON_BUTTON_CLASS,
              micState === 'listening' &&
                'bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive'
            )}
          >
            {micState === 'transcribing' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : micState === 'listening' ? (
              <MicOff className="h-3.5 w-3.5" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
          </button>
          {micState === 'listening' && (
            <span className="ml-1 hidden text-[11px] text-destructive animate-pulse sm:inline">
              Listening…
            </span>
          )}
          {micState === 'transcribing' && (
            <span className="ml-1 hidden text-[11px] text-muted-foreground sm:inline">
              Transcribing…
            </span>
          )}
        </span>
      )}
    </div>
  );
}
