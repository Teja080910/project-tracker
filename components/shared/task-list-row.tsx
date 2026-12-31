'use client';

import Link from 'next/link';
import { FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { PriorityBadge, StatusBadge, TypeBadge } from '@/components/shared/badges';
import { UserAvatar } from '@/components/shared/user-avatar';
import { cn } from '@/lib/utils';
import type { Task } from '@/lib/types';

const DESKTOP_ROW_GRID =
  'lg:grid lg:grid-cols-[5.5rem_3.5rem_minmax(0,1fr)_7rem_5.5rem_3rem_12rem] lg:items-center lg:gap-x-3';
const DESKTOP_ROW_GRID_SELECTABLE =
  'lg:grid lg:grid-cols-[1.75rem_5.5rem_3.5rem_minmax(0,1fr)_7rem_5.5rem_3rem_12rem] lg:items-center lg:gap-x-3';

interface TaskListRowProps {
  task: Task;
  statusLabel?: string;
  workstreamLabel?: string;
  workstreamHref?: string;
  milestoneLabel?: string;
  milestoneHref?: string;
  className?: string;
  selectable?: boolean;
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
}

export interface TaskDocRef {
  id: string;
  title: string;
  href: string;
}

function MetaBadge({
  label,
  href,
  ariaLabel,
  variant = 'secondary',
}: {
  label: string;
  href?: string;
  ariaLabel?: string;
  variant?: 'secondary' | 'outline';
}) {
  const badge = (
    <Badge
      variant={variant}
      className={cn(
        'max-w-[10rem] shrink-0 truncate text-[10px] font-normal',
        href && 'hover:bg-secondary/80'
      )}
    >
      {label}
    </Badge>
  );
  if (!href) return badge;
  return (
    <Link
      href={href}
      aria-label={ariaLabel ?? label}
      className="pointer-events-auto relative z-10 shrink-0"
    >
      {badge}
    </Link>
  );
}

export function TaskListRow({
  task,
  statusLabel,
  workstreamLabel,
  workstreamHref,
  milestoneLabel,
  milestoneHref,
  className,
  selectable = false,
  selected = false,
  onSelectedChange,
}: TaskListRowProps) {
  const workstreamBadge = workstreamLabel ? (
    <MetaBadge
      label={workstreamLabel}
      href={workstreamHref}
      ariaLabel={`Open workstream ${workstreamLabel}`}
    />
  ) : null;
  const milestoneBadge = milestoneLabel ? (
    <MetaBadge
      label={milestoneLabel}
      href={milestoneHref}
      variant="outline"
      ariaLabel={`Open milestone ${milestoneLabel}`}
    />
  ) : null;

  return (
    <div
      className={cn(
        'relative flex flex-col gap-2 px-3 py-2.5 transition-colors hover:bg-secondary/50 lg:py-2',
        selectable ? DESKTOP_ROW_GRID_SELECTABLE : DESKTOP_ROW_GRID,
        className
      )}
    >
      <Link
        href={`/app/tasks/${task.number}`}
        aria-label={`Open task #${task.number}: ${task.title}`}
        className="absolute inset-0 z-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
      <div className="pointer-events-none flex items-start justify-between gap-2 lg:contents">
        {selectable && (
          <span className="pointer-events-auto relative z-10 flex h-6 shrink-0 items-center lg:order-1 lg:justify-self-center">
            <input
              type="checkbox"
              aria-label={`Select task #${task.number} ${task.title}`}
              checked={selected}
              onChange={(event) => onSelectedChange?.(event.target.checked)}
              className="h-4 w-4 cursor-pointer accent-primary"
            />
          </span>
        )}
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 lg:contents">
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground lg:order-3">#{task.number}</span>
          <span className="min-w-0 flex-1 lg:order-4">
            <span className="flex min-w-0 items-center gap-2">
              <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium leading-snug lg:line-clamp-1 lg:font-normal">
                {task.title}
              </span>
              {workstreamBadge && (
                <span className="hidden shrink-0 items-center gap-1.5 sm:flex lg:ml-auto">
                  {workstreamBadge}
                </span>
              )}
            </span>
          </span>
        </div>
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center lg:order-7 lg:justify-self-center"
          aria-hidden={!task.assignee}
        >
          {task.assignee ? (
            <UserAvatar profile={task.assignee} className="h-6 w-6" />
          ) : (
            <span className="h-6 w-6 rounded-full border border-dashed border-border" />
          )}
        </span>
      </div>
      <div className="pointer-events-none flex flex-wrap items-center gap-1.5 lg:contents">
        <TypeBadge type={task.type} className="shrink-0 lg:order-2 lg:justify-self-start" />
        {(workstreamBadge || milestoneBadge) && (
          <span className="flex shrink-0 items-center gap-1.5 sm:hidden">
            {workstreamBadge}
            {milestoneBadge}
          </span>
        )}
        {milestoneLabel && (
          <span className="hidden shrink-0 items-center sm:flex lg:hidden">
            {milestoneBadge}
          </span>
        )}
        <span className="hidden shrink-0 items-center lg:order-5 lg:flex">
          {milestoneLabel ? (
            milestoneBadge
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </span>
        <PriorityBadge priority={task.priority} className="shrink-0 lg:order-6 lg:justify-self-end" />
        <StatusBadge
          status={task.status}
          label={statusLabel}
          className="ml-auto shrink-0 whitespace-nowrap lg:order-8 lg:ml-0 lg:justify-self-end"
        />
      </div>
    </div>
  );
}

export function TaskDocRow({ doc, className }: { doc: TaskDocRef; className?: string }) {
  return (
    <Link
      href={doc.href}
      className={cn(
        'flex items-center gap-2 px-3 py-1.5 text-xs transition-colors hover:bg-secondary/50',
        className
      )}
    >
      <Badge variant="outline" className="shrink-0 gap-1 text-[10px]">
        <FileText className="h-3 w-3" />
        Doc
      </Badge>
      <span className="min-w-0 flex-1 truncate text-sm">{doc.title}</span>
      <span className="shrink-0 text-[10px] text-muted-foreground">Linked document</span>
    </Link>
  );
}

export function TaskListHeader({ className, selectable = false }: { className?: string; selectable?: boolean }) {
  return (
    <div
      className={cn(
        'hidden px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground',
        selectable ? DESKTOP_ROW_GRID_SELECTABLE : DESKTOP_ROW_GRID,
        className
      )}
    >
      {selectable && <span />}
      <span>Type</span>
      <span>#</span>
      <span>Task</span>
      <span>Milestone</span>
      <span className="text-right">Priority</span>
      <span className="text-center">Owner</span>
      <span className="text-right">Status</span>
    </div>
  );
}
