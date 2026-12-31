'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { TaskDocRow, TaskListRow } from '@/components/shared/task-list-row';
import type { Task } from '@/lib/types';

interface TaskTreeListProps {
  tasks: Task[];
  statusLabelFor?: (task: Task) => string | undefined;
  workstreamLabelFor?: (task: Task) => string | undefined;
  workstreamHrefFor?: (task: Task) => string | undefined;
  milestoneLabelFor?: (task: Task) => string | undefined;
  milestoneHrefFor?: (task: Task) => string | undefined;
  docsFor?: (task: Task) => Array<{ id: string; title: string; href: string }> | undefined;
  selectedIds?: Set<string>;
  onSelectedChange?: (taskId: string, selected: boolean) => void;
}

/** Story -> Task -> Subtask tree based on task.parent_id. */
export function TaskTreeList({
  tasks,
  statusLabelFor,
  workstreamLabelFor,
  workstreamHrefFor,
  milestoneLabelFor,
  milestoneHrefFor,
  docsFor,
  selectedIds,
  onSelectedChange,
}: TaskTreeListProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const { roots, childrenByParent } = useMemo(() => {
    const ids = new Set(tasks.map((task) => task.id));
    const children = new Map<string, Task[]>();
    const rootTasks: Task[] = [];
    for (const task of tasks) {
      const parentId = task.parent_id ?? (task as unknown as { parentId?: string | null }).parentId ?? null;
      if (parentId && ids.has(parentId)) {
        const list = children.get(parentId) ?? [];
        list.push(task);
        children.set(parentId, list);
      } else {
        rootTasks.push(task);
      }
    }
    return { roots: rootTasks, childrenByParent: children };
  }, [tasks]);

  const toggle = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (task: Task, depth: number) => {
    const children = childrenByParent.get(task.id) ?? [];
    const isCollapsed = collapsed.has(task.id);

    return (
      <div key={task.id}>
        <div
          className={depth > 0 ? 'border-l border-border/60' : undefined}
          style={depth > 0 ? { marginLeft: `${depth * 16}px` } : undefined}
        >
          <div className="flex items-center gap-0.5">
            {children.length > 0 ? (
              <button
                type="button"
                className="flex h-8 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                aria-label={isCollapsed ? `Expand ${task.title}` : `Collapse ${task.title}`}
                onClick={() => toggle(task.id)}
              >
                {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            ) : (
              <span className="w-6 shrink-0" />
            )}
            <TaskListRow
              task={task}
              statusLabel={statusLabelFor?.(task)}
              workstreamLabel={workstreamLabelFor?.(task)}
              workstreamHref={workstreamHrefFor?.(task)}
              milestoneLabel={milestoneLabelFor?.(task)}
              milestoneHref={milestoneHrefFor?.(task)}
              className="min-w-0 flex-1"
              selectable={!!onSelectedChange}
              selected={selectedIds?.has(task.id) ?? false}
              onSelectedChange={(checked) => onSelectedChange?.(task.id, checked)}
            />
          </div>
          {docsFor?.(task)?.length ? (
            <div
              className="space-y-0.5"
              style={{ marginLeft: `${depth * 16 + 24}px` }}
            >
              {docsFor(task)!.map((doc) => (
                <TaskDocRow key={doc.id} doc={doc} />
              ))}
            </div>
          ) : null}
        </div>
        {!isCollapsed && children.length > 0 && (
          <div>{children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return <div className="divide-y divide-border/60">{roots.map((task) => renderNode(task, 0))}</div>;
}
