'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { PriorityBadge, StatusBadge, TypeBadge } from '@/components/shared/badges';
import { UserAvatar } from '@/components/shared/user-avatar';
import { cn } from '@/lib/utils';
import type { Task } from '@/lib/types';

const DESKTOP_ROW_GRID =
  'lg:grid lg:grid-cols-[5.5rem_3.5rem_minmax(0,1fr)_5.5rem_3rem_12rem] lg:items-center lg:gap-x-3';

interface TaskListRowProps {
  task: Task;
  statusLabel?: string;
  workstreamLabel?: string;
  className?: string;
}

export function TaskListRow({ task, statusLabel, workstreamLabel, className }: TaskListRowProps) {
  return (
    <Link
      href={`/app/tasks/${task.number}`}
      className={cn(
        'flex flex-col gap-2 px-3 py-2.5 transition-colors hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring lg:py-2',
        DESKTOP_ROW_GRID,
        className
      )}
    >
      <div className="flex items-start justify-between gap-2 lg:contents">
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5 lg:contents">
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground lg:order-2">#{task.number}</span>
          <span className="order-first min-w-0 basis-full lg:order-3">
            <span className="flex min-w-0 items-center gap-2">
              <span className="line-clamp-2 min-w-0 text-sm font-medium leading-snug lg:line-clamp-1 lg:font-normal">
                {task.title}
              </span>
              {workstreamLabel && (
                <Badge
                  variant="secondary"
                  className="hidden max-w-[10rem] shrink-0 truncate text-[10px] font-normal sm:inline-flex lg:ml-auto"
                >
                  {workstreamLabel}
                </Badge>
              )}
            </span>
          </span>
        </div>
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center lg:order-5 lg:justify-self-center"
          aria-hidden={!task.assignee}
        >
          {task.assignee ? (
            <UserAvatar profile={task.assignee} className="h-6 w-6" />
          ) : (
            <span className="h-6 w-6 rounded-full border border-dashed border-border" />
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 lg:contents">
        <TypeBadge type={task.type} className="shrink-0 lg:order-1 lg:justify-self-start" />
        {workstreamLabel && (
          <Badge
            variant="secondary"
            className="max-w-[9rem] shrink-0 truncate text-[10px] font-normal sm:hidden"
          >
            {workstreamLabel}
          </Badge>
        )}
        <PriorityBadge priority={task.priority} className="shrink-0 lg:order-4 lg:justify-self-end" />
        <StatusBadge
          status={task.status}
          label={statusLabel}
          className="ml-auto shrink-0 whitespace-nowrap lg:order-6 lg:ml-0 lg:justify-self-end"
        />
      </div>
    </Link>
  );
}

export function TaskListHeader({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'hidden px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground',
        DESKTOP_ROW_GRID,
        className
      )}
    >
      <span>Type</span>
      <span>#</span>
      <span>Task</span>
      <span className="text-right">Priority</span>
      <span className="text-center">Assignee</span>
      <span className="text-right">Status</span>
    </div>
  );
}
