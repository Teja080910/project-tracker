'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { List, ListTree, ListTodo, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MultiSelect, type MultiSelectOption } from '@/components/shared/multi-select';
import { EmptyState } from '@/components/shared/empty-state';
import { PaginationControls } from '@/components/shared/pagination';
import { TaskListHeader, TaskListRow } from '@/components/shared/task-list-row';
import { TaskTreeList } from '@/components/shared/task-tree';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from '@/lib/constants';
import { userLabel } from '@/lib/utils';
import { useUrlArray, useUrlNumber, useUrlString } from '@/lib/use-url-state';
import type { Task } from '@/lib/types';

const PAGE_SIZE = 20;
const EMPTY_FILTERS: string[] = [];

export interface ProjectTaskListProps {
  tasks: Task[];
  title?: string;
  showWorkstreamFilter?: boolean;
  showWorkstreamBadge?: boolean;
  projectSlug?: string;
  workstreams?: Array<{ id: string; name: string; slug?: string }>;
  statusOptions?: MultiSelectOption[];
  statusLabelFor?: (task: Task) => string | undefined;
  emptyTitle?: string;
  emptyDescription?: string;
  action?: ReactNode;
}

/**
 * Shared task list used by project overview and workstream pages.
 * Filters and layout live in the URL so the view survives refresh and sharing.
 */
export function ProjectTaskList({
  tasks,
  title = 'Tasks',
  showWorkstreamFilter = false,
  showWorkstreamBadge = false,
  projectSlug,
  workstreams = [],
  statusOptions,
  statusLabelFor,
  emptyTitle = 'No tasks yet',
  emptyDescription = 'Tasks created in this project appear here.',
  action,
}: ProjectTaskListProps) {
  const [search, setSearch] = useUrlString('taskQ', '', ['taskPage']);
  const [statusFilters, setStatusFilters] = useUrlArray('taskStatus', EMPTY_FILTERS, ['taskPage']);
  const [typeFilters, setTypeFilters] = useUrlArray('taskType', EMPTY_FILTERS, ['taskPage']);
  const [priorityFilters, setPriorityFilters] = useUrlArray('taskPriority', EMPTY_FILTERS, ['taskPage']);
  const [assigneeFilters, setAssigneeFilters] = useUrlArray('taskAssignee', EMPTY_FILTERS, ['taskPage']);
  const [workstreamFilters, setWorkstreamFilters] = useUrlArray('taskWorkstream', EMPTY_FILTERS, ['taskPage']);
  const [taskLayout, setTaskLayout] = useUrlString('taskLayout', 'structured', ['taskPage']);
  const [page, setPage] = useUrlNumber('taskPage');

  const workstreamById = useMemo(
    () => new Map(workstreams.map((workstream) => [workstream.id, workstream])),
    [workstreams]
  );

  const statuses = statusOptions ?? TASK_STATUSES.map((status) => ({ value: status.value, label: status.label }));
  const structured = taskLayout !== 'flat';

  const assigneeOptions = useMemo(() => {
    const people = new Map<string, string>();
    for (const task of tasks) {
      if (task.assignee) people.set(task.assignee.id, userLabel(task.assignee));
    }
    return [...people.entries()].map(([value, label]) => ({ value, label }));
  }, [tasks]);

  const workstreamOptions = useMemo(() => {
    const counts = new Map<string, number>();
    let withoutWorkstream = 0;
    for (const task of tasks) {
      if (task.workstream_id) {
        counts.set(task.workstream_id, (counts.get(task.workstream_id) ?? 0) + 1);
      } else {
        withoutWorkstream += 1;
      }
    }
    const options: MultiSelectOption[] = workstreams.map((workstream) => ({
      value: workstream.id,
      label: workstream.name,
      hint: String(counts.get(workstream.id) ?? 0),
    }));
    if (withoutWorkstream > 0) {
      options.push({ value: '__none__', label: 'No workstream', hint: String(withoutWorkstream) });
    }
    return options;
  }, [tasks, workstreams]);

  const statusSelectOptions = useMemo(
    () =>
      statuses.map((status) => ({
        ...status,
        hint: String(tasks.filter((task) => task.status === status.value).length),
      })),
    [statuses, tasks]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (term && !task.title.toLowerCase().includes(term)) return false;
      if (statusFilters.length > 0 && !statusFilters.includes(task.status)) return false;
      if (typeFilters.length > 0 && !typeFilters.includes(task.type)) return false;
      if (priorityFilters.length > 0 && !priorityFilters.includes(task.priority)) return false;
      if (assigneeFilters.length > 0) {
        const assigneeKey = task.assignee_id ?? '__unassigned__';
        if (!assigneeFilters.includes(assigneeKey)) return false;
      }
      if (workstreamFilters.length > 0) {
        const workstreamKey = task.workstream_id ?? '__none__';
        if (!workstreamFilters.includes(workstreamKey)) return false;
      }
      return true;
    });
  }, [tasks, search, statusFilters, typeFilters, priorityFilters, assigneeFilters, workstreamFilters]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  useEffect(() => {
    if (!structured && page > totalPages) setPage(1);
  }, [structured, page, totalPages, setPage]);

  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const workstreamLabelFor = (task: Task) => {
    if (!showWorkstreamBadge) return undefined;
    if (!task.workstream_id) return 'No workstream';
    return workstreamById.get(task.workstream_id)?.name;
  };

  const workstreamHrefFor = (task: Task) => {
    if (!projectSlug || !task.workstream_id) return undefined;
    const slug = workstreamById.get(task.workstream_id)?.slug;
    return slug ? `/app/projects/${projectSlug}/workstreams/${slug}` : undefined;
  };

  const milestoneLabelFor = (task: Task) => task.milestone?.name;

  const milestoneHrefFor = (task: Task) => {
    if (!projectSlug || !task.workstream_id || !task.milestone?.slug) return undefined;
    const workstreamSlug = workstreamById.get(task.workstream_id)?.slug;
    if (!workstreamSlug) return undefined;
    return `/app/projects/${projectSlug}/workstreams/${workstreamSlug}/milestones/${task.milestone.slug}`;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 pb-2 sm:px-6">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ListTodo className="h-4 w-4" />
          {title} ({filtered.length === tasks.length ? tasks.length : `${filtered.length} of ${tasks.length}`})
        </CardTitle>
        {action}
      </CardHeader>
      <CardContent className="space-y-3 px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <div className="relative col-span-2 min-w-0 sm:w-[220px] sm:flex-1 sm:max-w-[240px]">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tasks..."
              className="h-9 pl-8"
            />
          </div>
          <div className="col-span-2 inline-flex w-fit items-center rounded-lg border border-border bg-muted/30 p-0.5">
            <Button
              type="button"
              variant={structured ? 'ghost' : 'secondary'}
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-xs"
              onClick={() => setTaskLayout('flat')}
            >
              <List className="h-3.5 w-3.5" />
              Unstructured
            </Button>
            <Button
              type="button"
              variant={structured ? 'secondary' : 'ghost'}
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-xs"
              onClick={() => setTaskLayout('structured')}
            >
              <ListTree className="h-3.5 w-3.5" />
              Structured
            </Button>
          </div>
          <MultiSelect
            options={statusSelectOptions}
            selected={statusFilters}
            onChange={setStatusFilters}
            placeholder="All statuses"
            searchPlaceholder="Search statuses..."
            className="w-full sm:w-40"
          />
          <MultiSelect
            options={TASK_TYPES.map((type) => ({ value: type.value, label: type.label }))}
            selected={typeFilters}
            onChange={setTypeFilters}
            placeholder="All types"
            searchPlaceholder="Search types..."
            className="w-full sm:w-32"
          />
          <MultiSelect
            options={TASK_PRIORITIES.map((priority) => ({ value: priority.value, label: priority.label }))}
            selected={priorityFilters}
            onChange={setPriorityFilters}
            placeholder="All priorities"
            searchPlaceholder="Search priorities..."
            className="w-full sm:w-36"
          />
          <MultiSelect
            options={[{ value: '__unassigned__', label: 'Unassigned' }, ...assigneeOptions]}
            selected={assigneeFilters}
            onChange={setAssigneeFilters}
            placeholder="Anyone"
            searchPlaceholder="Search people..."
            className="w-full sm:w-40"
          />
          {showWorkstreamFilter && (
            <MultiSelect
              options={workstreamOptions}
              selected={workstreamFilters}
              onChange={setWorkstreamFilters}
              placeholder="All workstreams"
              searchPlaceholder="Search workstreams..."
              className="w-full sm:w-44"
            />
          )}
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title={tasks.length === 0 ? emptyTitle : 'No tasks match filters'}
            description={tasks.length === 0 ? emptyDescription : 'Try adjusting the filters.'}
          />
        ) : structured ? (
          <div className="overflow-hidden rounded-lg border border-border/70">
            <TaskTreeList
              tasks={filtered}
              statusLabelFor={statusLabelFor}
              workstreamLabelFor={workstreamLabelFor}
              workstreamHrefFor={workstreamHrefFor}
              milestoneLabelFor={milestoneLabelFor}
              milestoneHrefFor={milestoneHrefFor}
            />
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border/70">
            <TaskListHeader className="border-b border-border/70 bg-muted/30" />
            <div className="divide-y divide-border/60">
              {pageItems.map((task) => (
                <TaskListRow
                  key={task.id}
                  task={task}
                  statusLabel={statusLabelFor?.(task)}
                  workstreamLabel={workstreamLabelFor(task)}
                  workstreamHref={workstreamHrefFor(task)}
                  milestoneLabel={milestoneLabelFor(task)}
                  milestoneHref={milestoneHrefFor(task)}
                />
              ))}
            </div>
          </div>
        )}

        {!structured && (
          <PaginationControls page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        )}
      </CardContent>
    </Card>
  );
}
