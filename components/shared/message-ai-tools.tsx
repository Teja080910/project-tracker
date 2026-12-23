'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Sparkles, Mic, MicOff, Loader2, ListChecks } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { platform, type AiRewriteMode, type AiTaskCommand } from '@/lib/platform/client';
import { cn } from '@/lib/utils';

const PRIORITY_LABELS: Record<NonNullable<AiTaskCommand['priority']>, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

const TYPE_LABELS: Record<NonNullable<AiTaskCommand['type']>, string> = {
  task: 'Task',
  bug: 'Bug',
  story: 'Story',
  issue: 'Issue',
};

const AI_MODES: Array<{ value: AiRewriteMode; label: string; hint: string }> = [
  { value: 'improve', label: 'Improve', hint: 'Clarity & grammar' },
  { value: 'rephrase', label: 'Rephrase', hint: 'Different wording' },
  { value: 'shorten', label: 'Shorten', hint: 'More concise' },
  { value: 'fix_grammar', label: 'Fix grammar', hint: 'Spelling & punctuation' },
];

type MicState = 'idle' | 'recording' | 'transcribing';

interface InsertionBase {
  value: string;
  start: number;
  end: number;
}

const TOOLBAR_BUTTON_CLASS =
  'flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';

interface MessageAiToolsProps {
  value: string;
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  disabled?: boolean;
  taskId?: string;
  projectId?: string;
  variant?: 'toolbar' | 'composer';
  className?: string;
  onApplyTaskCommand?: (command: AiTaskCommand) => Promise<boolean> | boolean;
}

export function MessageAiTools({
  value,
  onChange,
  textareaRef,
  disabled = false,
  taskId,
  projectId,
  variant = 'toolbar',
  className,
  onApplyTaskCommand,
}: MessageAiToolsProps) {
  const [aiOpen, setAiOpen] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPreview, setAiPreview] = useState<string | null>(null);
  const [micState, setMicState] = useState<MicState>('idle');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandLoading, setCommandLoading] = useState(false);
  const [commandResult, setCommandResult] = useState<AiTaskCommand | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [commandApplying, setCommandApplying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const silenceMonitorRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const insertionBaseRef = useRef<InsertionBase | null>(null);
  const mountedRef = useRef(true);
  const aiOpenRef = useRef(false);
  const commandOpenRef = useRef(false);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const textareaRefRef = useRef(textareaRef);
  valueRef.current = value;
  onChangeRef.current = onChange;
  textareaRefRef.current = textareaRef;
  aiOpenRef.current = aiOpen;
  commandOpenRef.current = commandOpen;

  const stopSilenceMonitor = () => {
    if (silenceMonitorRef.current !== null) {
      window.clearInterval(silenceMonitorRef.current);
      silenceMonitorRef.current = null;
    }
    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    if (audioContext) void audioContext.close().catch(() => undefined);
  };

  const stopMediaStream = () => {
    stopSilenceMonitor();
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
  };

  const captureInsertionBase = (): InsertionBase => {
    const textarea = textareaRef.current;
    const current = valueRef.current;
    const start = textarea?.selectionStart ?? current.length;
    const end = textarea?.selectionEnd ?? start;
    return { value: current, start, end };
  };

  const insertAtBase = (base: InsertionBase, spoken: string) => {
    const text = spoken.trim();
    if (!text) return;
    const before = base.value.slice(0, base.start);
    const after = base.value.slice(base.end);
    const separator =
      before.length > 0 && !/\s$/.test(before) && !/^\s/.test(text) ? ' ' : '';
    const next = `${before}${separator}${text}${after}`;
    onChangeRef.current(next);
    const caret = before.length + separator.length + text.length;
    requestAnimationFrame(() => {
      const textarea = textareaRefRef.current.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
    });
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
      taskId,
      projectId,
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
    onChangeRef.current(next);
    setAiPreview(null);
    setAiOpen(false);
    requestAnimationFrame(() => {
      const textarea = textareaRefRef.current.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(next.length, next.length);
    });
  };

  const runTaskCommand = async () => {
    const text = valueRef.current.trim();
    if (!text || !taskId || commandLoading) return;
    setCommandLoading(true);
    setCommandResult(null);
    setCommandError(null);
    const { data, error } = await platform.ai.parseTaskCommand({ text, taskId });
    if (!mountedRef.current) return;
    setCommandLoading(false);
    if (error) {
      setCommandError(error.message);
      return;
    }
    if (
      !data ||
      (!data.priority && !data.type && !data.owner && data.cc.length === 0)
    ) {
      setCommandError('No priority, type, owner or CC found in that message.');
      return;
    }
    if (!commandOpenRef.current) return;
    setCommandResult(data);
  };

  const applyTaskCommand = async () => {
    if (!commandResult || !onApplyTaskCommand || commandApplying) return;
    setCommandApplying(true);
    try {
      const ok = await onApplyTaskCommand(commandResult);
      if (!mountedRef.current) return;
      if (!ok) return;
      setCommandOpen(false);
      setCommandResult(null);
      setCommandError(null);
    } catch (error) {
      if (mountedRef.current) {
        toast.error(error instanceof Error ? error.message : 'Could not apply task update');
      }
    } finally {
      if (mountedRef.current) setCommandApplying(false);
    }
  };

  const handleCommandOpenChange = (open: boolean) => {
    setCommandOpen(open);
    if (open) {
      void runTaskCommand();
    } else {
      setCommandResult(null);
      setCommandError(null);
    }
  };

  const startSilenceMonitor = (stream: MediaStream) => {
    try {
      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) return;
      const audioContext = new AudioContextCtor();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      audioContextRef.current = audioContext;
      void audioContext.resume().catch(() => undefined);
      let speechDetected = false;
      let silenceStartedAt: number | null = null;
      const startedAt = Date.now();
      silenceMonitorRef.current = window.setInterval(() => {
        const recorder = mediaRecorderRef.current;
        if (!recorder || recorder.state === 'inactive') return;
        analyser.getByteTimeDomainData(data);
        let energy = 0;
        for (let index = 0; index < data.length; index += 1) {
          const sample = ((data[index] ?? 128) - 128) / 128;
          energy += sample * sample;
        }
        const rms = Math.sqrt(energy / data.length);
        const now = Date.now();
        if (rms > 0.02) {
          speechDetected = true;
          silenceStartedAt = null;
        } else if (speechDetected) {
          if (silenceStartedAt === null) silenceStartedAt = now;
          else if (now - silenceStartedAt > 1500) {
            try {
              recorder.stop();
            } catch {
              // ignore
            }
          }
        }
        if (now - startedAt > 60_000) {
          try {
            recorder.stop();
          } catch {
            // ignore
          }
        }
      }, 150);
    } catch {
      // Auto-stop is optional; manual stop still works.
    }
  };

  const startRecorder = async () => {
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
      startSilenceMonitor(stream);
      setMicState('recording');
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

  const stopRecorder = () => {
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
    if (disabled || aiLoading || micState === 'transcribing') return;
    if (micState === 'recording') {
      stopRecorder();
      return;
    }
    void startRecorder();
  };

  const handleAiOpenChange = (open: boolean) => {
    if (!open) setAiPreview(null);
    setAiOpen(open);
  };

  const iconSize = variant === 'composer' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const aiTrigger =
    variant === 'composer' ? (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-9 w-9"
        disabled={disabled || aiLoading || micState !== 'idle' || !value.trim()}
        title="Rewrite with AI"
        aria-label="Rewrite with AI"
      >
        {aiLoading ? (
          <Loader2 className={cn(iconSize, 'animate-spin')} />
        ) : (
          <Sparkles className={iconSize} />
        )}
      </Button>
    ) : (
      <button
        type="button"
        disabled={disabled || aiLoading || micState !== 'idle' || !value.trim()}
        title="Rewrite with AI"
        aria-label="Rewrite with AI"
        className={TOOLBAR_BUTTON_CLASS}
      >
        {aiLoading ? (
          <Loader2 className={cn(iconSize, 'animate-spin')} />
        ) : (
          <Sparkles className={iconSize} />
        )}
      </button>
    );

  const commandTrigger =
    taskId && onApplyTaskCommand ? (
      variant === 'composer' ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-9 w-9"
          disabled={disabled || commandLoading || aiLoading || micState !== 'idle' || !value.trim()}
          title="Set task fields from message"
          aria-label="Set task fields from message"
        >
          {commandLoading ? (
            <Loader2 className={cn(iconSize, 'animate-spin')} />
          ) : (
            <ListChecks className={iconSize} />
          )}
        </Button>
      ) : (
        <button
          type="button"
          disabled={disabled || commandLoading || aiLoading || micState !== 'idle' || !value.trim()}
          title="Set task fields from message"
          aria-label="Set task fields from message"
          className={TOOLBAR_BUTTON_CLASS}
        >
          {commandLoading ? (
            <Loader2 className={cn(iconSize, 'animate-spin')} />
          ) : (
            <ListChecks className={iconSize} />
          )}
        </button>
      )
    ) : null;

  const micTrigger =
    variant === 'composer' ? (
      <Button
        type="button"
        variant="outline"
        size="icon"
        className={cn(
          'h-9 w-9',
          micState === 'recording' &&
            'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive'
        )}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggleMic}
        disabled={disabled || aiLoading || micState === 'transcribing'}
        title={
          micState === 'recording'
            ? 'Stop recording and transcribe'
            : micState === 'transcribing'
              ? 'Transcribing...'
              : 'Record voice message'
        }
        aria-label={micState === 'recording' ? 'Stop recording' : 'Record voice message'}
        aria-pressed={micState === 'recording'}
      >
        {micState === 'transcribing' ? (
          <Loader2 className={cn(iconSize, 'animate-spin')} />
        ) : micState === 'recording' ? (
          <MicOff className={iconSize} />
        ) : (
          <Mic className={iconSize} />
        )}
      </Button>
    ) : (
      <button
        type="button"
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggleMic}
        disabled={disabled || aiLoading || micState === 'transcribing'}
        title={
          micState === 'recording'
            ? 'Stop recording and transcribe'
            : micState === 'transcribing'
              ? 'Transcribing...'
              : 'Record voice message'
        }
        aria-label={micState === 'recording' ? 'Stop recording' : 'Record voice message'}
        aria-pressed={micState === 'recording'}
        className={cn(
          TOOLBAR_BUTTON_CLASS,
          micState === 'recording' &&
            'bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive'
        )}
      >
        {micState === 'transcribing' ? (
          <Loader2 className={cn(iconSize, 'animate-spin')} />
        ) : micState === 'recording' ? (
          <MicOff className={iconSize} />
        ) : (
          <Mic className={iconSize} />
        )}
      </button>
    );

  return (
    <span
      className={cn(
        'inline-flex items-center',
        variant === 'composer' ? 'gap-1.5' : 'gap-0.5',
        className
      )}
    >
      <Popover open={aiOpen} onOpenChange={handleAiOpenChange}>
        <PopoverTrigger asChild>{aiTrigger}</PopoverTrigger>
        <PopoverContent align={variant === 'composer' ? 'end' : 'start'} side="top" className="w-80 p-3">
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
      {commandTrigger && (
        <Popover open={commandOpen} onOpenChange={handleCommandOpenChange}>
          <PopoverTrigger asChild>{commandTrigger}</PopoverTrigger>
          <PopoverContent
            align={variant === 'composer' ? 'end' : 'start'}
            side="top"
            className="w-80 p-3"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ListChecks className="h-3.5 w-3.5 text-primary" />
                Update task from message
              </div>
              {commandLoading ? (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Reading message...
                </div>
              ) : commandError ? (
                <div className="space-y-2">
                  <p className="rounded-md border border-border/60 bg-muted/30 p-2 text-sm text-muted-foreground">
                    {commandError}
                  </p>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCommandOpen(false)}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              ) : commandResult ? (
                <>
                  <div className="space-y-1.5 rounded-md border border-border/60 bg-muted/30 p-2 text-sm">
                    {commandResult.priority && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Priority</span>
                        <span className="font-medium">{PRIORITY_LABELS[commandResult.priority]}</span>
                      </div>
                    )}
                    {commandResult.type && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Type</span>
                        <span className="font-medium">{TYPE_LABELS[commandResult.type]}</span>
                      </div>
                    )}
                    {commandResult.owner && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Owner</span>
                        <span className="truncate font-medium">
                          {commandResult.owner.full_name ?? commandResult.owner.email}
                        </span>
                      </div>
                    )}
                    {commandResult.cc.length > 0 && (
                      <div className="flex items-start justify-between gap-3">
                        <span className="shrink-0 text-muted-foreground">
                          {commandResult.ccMode === 'remove'
                            ? 'Remove CC'
                            : commandResult.ccMode === 'replace'
                              ? 'Replace CC'
                              : 'Add CC'}
                        </span>
                        <span className="text-right font-medium">
                          {commandResult.cc
                            .map((person) => person.full_name ?? person.email)
                            .join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex justify-end gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCommandOpen(false)}
                      disabled={commandApplying}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void applyTaskCommand()}
                      disabled={commandApplying}
                    >
                      {commandApplying ? (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      ) : null}
                      Apply
                    </Button>
                  </div>
                </>
              ) : null}
            </div>
          </PopoverContent>
        </Popover>
      )}
      {micTrigger}
      {micState !== 'idle' && (
        <span
          className={cn(
            'ml-1 whitespace-nowrap text-[11px]',
            micState === 'recording'
              ? 'text-destructive animate-pulse'
              : 'text-muted-foreground'
          )}
        >
          {micState === 'recording' ? 'Recording…' : 'Transcribing…'}
        </span>
      )}
    </span>
  );
}
