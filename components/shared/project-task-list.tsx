'use client';

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { List, ListTree, ListTodo, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { MultiSelect, type MultiSelectOption } from '@/components/shared/multi-select';
import { EmptyState } from '@/components/shared/empty-state';
import { PaginationControls } from '@/components/shared/pagination';
import { TaskDocRow, TaskListHeader, TaskListRow } from '@/components/shared/task-list-row';
import { TaskTreeList } from '@/components/shared/task-tree';
import { platform } from '@/lib/platform/client';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from '@/lib/constants';
import { userLabel, userUrlHandle } from '@/lib/utils';
import { useUrlArray, useUrlNumber, useUrlParams, useUrlString } from '@/lib/use-url-state';
import type { Task } from '@/lib/types';

const PAGE_SIZE = 20;
const EMPTY_FILTERS: string[] = [];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeAssigneeToken(value: string) {
  return value.trim().toLowerCase();
}

export interface ProjectTaskListProps {
  tasks?: Task[];
  title?: string;
  showWorkstreamFilter?: boolean;
  showWorkstreamBadge?: boolean;
  projectSlug?: string;
  projectId?: string;
  scopeWorkstreamId?: string;
  remote?: boolean;
  refreshKey?: number;
  workstreams?: Array<{ id: string; name: string; slug?: string }>;
  assigneeOptions?: MultiSelectOption[];
  statusOptions?: MultiSelectOption[];
  statusLabelFor?: (task: Task) => string | undefined;
  emptyTitle?: string;
  emptyDescription?: string;
  action?: ReactNode;
}

type TaskDocLink = { id: string; title: string; href: string };

/**
 * Shared task list used by project overview and workstream pages.
 * Filters and layout live in the URL so the view survives refresh and sharing.
 * When `remote` is enabled, filtering, counting and pagination run in the API.
 */
export function ProjectTaskList({
  tasks = [],
  title = 'Tasks',
  showWorkstreamFilter = false,
  showWorkstreamBadge = false,
  projectSlug,
  projectId,
  scopeWorkstreamId,
  remote = false,
  refreshKey = 0,
  workstreams = [],
  assigneeOptions: sharedAssigneeOptions = [],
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
  const [assigneeUrlFilters, setAssigneeUrlFilters] = useUrlArray('taskAssignee', EMPTY_FILTERS, ['taskPage']);
  const [workstreamFilters, setWorkstreamFilters] = useUrlArray('taskWorkstream', EMPTY_FILTERS, ['taskPage']);
  const [taskLayout, setTaskLayout] = useUrlString('taskLayout', 'structured', ['taskPage']);
  const [page, setPage] = useUrlNumber('taskPage');
  const { updateParams } = useUrlParams();

  const [remoteTasks, setRemoteTasks] = useState<Task[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteFacetCounts, setRemoteFacetCounts] = useState<{
    statuses: Record<string, number>;
    workstreams: Record<string, number>;
    noWorkstream: number;
  } | null>(null);
  const [taskDocs, setTaskDocs] = useState<Record<string, TaskDocLink[]>>({});

  const workstreamById = useMemo(
    () => new Map(workstreams.map((workstream) => [workstream.id, workstream])),
    [workstreams]
  );

  const statuses = statusOptions ?? TASK_STATUSES.map((status) => ({ value: status.value, label: status.label }));
  const statusValuesKey = statuses.map((status) => status.value).join('|');
  const workstreamIdsKey = workstreams.map((workstream) => workstream.id).join('|');
  const structured = taskLayout !== 'flat';
  const currentTasks = remote ? remoteTasks : tasks;

  const assigneeOptions = useMemo<MultiSelectOption[]>(() => {
    const people = new Map<string, MultiSelectOption>();
    for (const task of currentTasks) {
      if (!task.assignee) continue;
      const existing = people.get(task.assignee.id);
      people.set(task.assignee.id, {
        value: task.assignee.id,
        label: existing?.label ?? userLabel(task.assignee),
        urlValue: existing?.urlValue ?? userUrlHandle(task.assignee),
      });
    }
    for (const option of sharedAssigneeOptions) {
      const existing = people.get(option.value);
      people.set(option.value, {
        ...option,
        label: option.label || existing?.label || 'User',
        urlValue: option.urlValue ?? existing?.urlValue ?? userUrlHandle({ full_name: option.label, id: option.value }),
      });
    }
    return [...people.values()];
  }, [currentTasks, sharedAssigneeOptions]);

  const { assigneeTokenByValue, assigneeValuesByToken } = useMemo(() => {
    const tokenByValue = new Map<string, string>();
    const valuesByToken = new Map<string, string[]>();
    const index = (token: string, value: string) => {
      const key = normalizeAssigneeToken(token);
      if (!key) return;
      const existing = valuesByToken.get(key) ?? [];
      if (!existing.includes(value)) existing.push(value);
      valuesByToken.set(key, existing);
    };
    for (const option of assigneeOptions) {
      const token = option.urlValue?.trim() || userUrlHandle({ full_name: option.label, id: option.value });
      tokenByValue.set(option.value, token);
      index(token, option.value);
      index(option.value, option.value);
      index(option.label, option.value);
      index(userUrlHandle({ full_name: option.label, id: option.value }), option.value);
    }
    return { assigneeTokenByValue: tokenByValue, assigneeValuesByToken: valuesByToken };
  }, [assigneeOptions]);

  const assigneeFilterIds = useMemo(() => {
    const ids: string[] = [];
    const add = (value: string) => {
      if (!ids.includes(value)) ids.push(value);
    };
    for (const raw of assigneeUrlFilters) {
      if (raw === '__unassigned__') {
        add(raw);
        continue;
      }
      const matches = assigneeValuesByToken.get(normalizeAssigneeToken(raw));
      if (matches?.length) {
        matches.forEach(add);
      } else if (UUID_RE.test(raw)) {
        add(raw);
      }
    }
    return ids;
  }, [assigneeUrlFilters, assigneeValuesByToken]);

  // Normalize legacy UUID links to readable user-name URLs.
  useEffect(() => {
    if (!assigneeUrlFilters.length || !assigneeOptions.length) return;
    const canonical = assigneeUrlFilters.map((raw) => {
      if (raw === '__unassigned__') return raw;
      const matches = assigneeValuesByToken.get(normalizeAssigneeToken(raw));
      if (!matches?.length) return raw;
      return assigneeTokenByValue.get(matches[0]) ?? raw;
    });
    if (canonical.join(',') !== assigneeUrlFilters.join(',')) {
      updateParams({ taskAssignee: canonical.join(',') });
    }
  }, [
    assigneeUrlFilters,
    assigneeOptions,
    assigneeValuesByToken,
    assigneeTokenByValue,
    updateParams,
  ]);

  const handleAssigneeFiltersChange = (nextIds: string[]) => {
    const tokens = nextIds.map((id) =>
      id === '__unassigned__' ? id : assigneeTokenByValue.get(id) ?? id
    );
    setAssigneeUrlFilters(tokens);
  };

  const applyFilters = (query: ReturnType<typeof platform.from>) => {
    if (search.trim()) query.ilike('title', search.trim());
    if (statusFilters.length) query.in('status', statusFilters);
    if (typeFilters.length) query.in('type', typeFilters);
    if (priorityFilters.length) query.in('priority', priorityFilters);
    if (assigneeFilterIds.length) {
      const ids = assigneeFilterIds.filter((value) => value !== '__unassigned__');
      if (ids.length) query.in('assignee_id', ids);
      else if (assigneeFilterIds.includes('__unassigned__')) query.is('assignee_id', null);
    }
    if (workstreamFilters.length) {
      const ids = workstreamFilters.filter((value) => value !== '__none__');
      if (ids.length) query.in('workstream_id', ids);
      else if (workstreamFilters.includes('__none__')) query.is('workstream_id', null);
    }
    return query;
  };

  const loadDocsForTasks = async (rows: Task[]) => {
    if (!rows.length) {
      setTaskDocs({});
      return;
    }
    const ids = rows.map((task) => task.id);
    const { data: links } = await platform.from('task_docs').select('*').in('task_id', ids);
    const linkRows = (links as Array<{ task_id: string; doc_id: string }>) ?? [];
    const docIds = [...new Set(linkRows.map((link) => link.doc_id))];
    if (!docIds.length) {
      setTaskDocs({});
      return;
    }
    const { data: docs } = await platform.from('project_docs').select('id,title').in('id', docIds);
    const docsById = new Map(
      ((docs as Array<{ id: string; title: string }>) ?? []).map((doc) => [doc.id, doc])
    );
    const grouped: Record<string, TaskDocLink[]> = {};
    for (const link of linkRows) {
      const doc = docsById.get(link.doc_id);
      if (!doc) continue;
      const list = grouped[link.task_id] ?? [];
      list.push({
        id: doc.id,
        title: doc.title,
        href: projectSlug
          ? `/app/projects/${projectSlug}/docs?doc=${doc.id}`
          : `/app/projects/${projectSlug ?? ''}/docs?doc=${doc.id}`,
      });
      grouped[link.task_id] = list;
    }
    setTaskDocs(grouped);
  };

  const filterKey = [
    search,
    statusFilters.join(','),
    typeFilters.join(','),
    priorityFilters.join(','),
    assigneeFilterIds.join(','),
    workstreamFilters.join(','),
  ].join('|');

  useEffect(() => {
    if (!remote || !projectId) return;
    let cancelled = false;
    setRemoteLoading(true);
    void (async () => {
      const makeBase = () => {
        const base = platform
          .from('tasks')
          .select('*, milestone:milestones(*), assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)')
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .is('archived_at', null);
        return scopeWorkstreamId ? base.eq('workstream_id', scopeWorkstreamId) : base;
      };
      const rangeFrom = (page - 1) * PAGE_SIZE;
      const dataQuery = applyFilters(makeBase()).order('updated_at', { ascending: false }).range(
        rangeFrom,
        rangeFrom + PAGE_SIZE - 1
      );
      const countBase = platform
        .from('tasks')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', projectId)
        .is('deleted_at', null)
        .is('archived_at', null);
      const countQuery = applyFilters(
        scopeWorkstreamId ? countBase.eq('workstream_id', scopeWorkstreamId) : countBase
      );
      const [dataRes, countRes] = await Promise.all([dataQuery, countQuery]);
      if (cancelled) return;
      const rows = (dataRes.data as Task[]) ?? [];
      setRemoteTasks(rows);
      setRemoteTotal(countRes.count ?? rows.length);
      await loadDocsForTasks(rows);
      if (!cancelled) setRemoteLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, projectId, scopeWorkstreamId, page, filterKey, refreshKey]);

  useEffect(() => {
    if (remote || tasks.length === 0) return;
    void loadDocsForTasks(tasks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, tasks, projectSlug]);

  // Facet counts for remote lists must cover the whole project/workstream
  // scope, independent of the currently selected filters and pagination.
  useEffect(() => {
    if (!remote || !projectId) {
      setRemoteFacetCounts(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const base = () => {
        const query = platform
          .from('tasks')
          .select('id', { count: 'exact', head: true })
          .eq('project_id', projectId)
          .is('deleted_at', null)
          .is('archived_at', null);
        return scopeWorkstreamId ? query.eq('workstream_id', scopeWorkstreamId) : query;
      };
      const statusValues = statusValuesKey ? statusValuesKey.split('|') : [];
      const workstreamIds =
        showWorkstreamFilter && !scopeWorkstreamId
          ? workstreamIdsKey.split('|').filter(Boolean)
          : [];

      const [statusEntries, workstreamEntries, noWorkstream] = await Promise.all([
        Promise.all(
          statusValues.map(async (status) => {
            const result = await base().eq('status', status);
            return [status, result.count ?? 0] as const;
          })
        ),
        Promise.all(
          workstreamIds.map(async (workstreamId) => {
            const result = await base().eq('workstream_id', workstreamId);
            return [workstreamId, result.count ?? 0] as const;
          })
        ),
        workstreamIds.length
          ? base()
              .is('workstream_id', null)
              .then((result) => result.count ?? 0)
          : Promise.resolve(0),
      ]);

      if (cancelled) return;
      setRemoteFacetCounts({
        statuses: Object.fromEntries(statusEntries),
        workstreams: Object.fromEntries(workstreamEntries),
        noWorkstream,
      });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    remote,
    projectId,
    scopeWorkstreamId,
    showWorkstreamFilter,
    statusValuesKey,
    workstreamIdsKey,
    refreshKey,
  ]);

  const workstreamOptions = useMemo(() => {
    if (remote) {
      const options: MultiSelectOption[] = workstreams.map((workstream) => ({
        value: workstream.id,
        label: workstream.name,
        hint:
          remoteFacetCounts === null
            ? undefined
            : String(remoteFacetCounts.workstreams[workstream.id] ?? 0),
      }));
      if (remoteFacetCounts && remoteFacetCounts.noWorkstream > 0) {
        options.push({
          value: '__none__',
          label: 'No workstream',
          hint: String(remoteFacetCounts.noWorkstream),
        });
      }
      return options;
    }
    const counts = new Map<string, number>();
    let withoutWorkstream = 0;
    for (const task of currentTasks) {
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
  }, [currentTasks, remote, remoteFacetCounts, workstreams]);

  const statusSelectOptions = useMemo(
    () =>
      statuses.map((status) => {
        const count = remote
          ? remoteFacetCounts?.statuses[status.value]
          : currentTasks.filter((task) => task.status === status.value).length;
        return {
          ...status,
          hint: count === undefined ? undefined : String(count),
        };
      }),
    [remote, remoteFacetCounts, statuses, currentTasks]
  );

  const filtered = useMemo(() => {
    if (remote) return remoteTasks;
    const term = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (term && !task.title.toLowerCase().includes(term)) return false;
      if (statusFilters.length > 0 && !statusFilters.includes(task.status)) return false;
      if (typeFilters.length > 0 && !typeFilters.includes(task.type)) return false;
      if (priorityFilters.length > 0 && !priorityFilters.includes(task.priority)) return false;
      if (assigneeFilterIds.length > 0) {
        const assigneeKey = task.assignee_id ?? '__unassigned__';
        if (!assigneeFilterIds.includes(assigneeKey)) return false;
      }
      if (workstreamFilters.length > 0) {
        const workstreamKey = task.workstream_id ?? '__none__';
        if (!workstreamFilters.includes(workstreamKey)) return false;
      }
      return true;
    });
  }, [remote, remoteTasks, tasks, search, statusFilters, typeFilters, priorityFilters, assigneeFilterIds, workstreamFilters]);

  const total = remote ? remoteTotal : filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (page > totalPages && !remoteLoading) setPage(1);
  }, [page, totalPages, remoteLoading, setPage]);

  const pageItems = remote ? remoteTasks : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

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

  const countLabel = remote
    ? String(total)
    : filtered.length === tasks.length
      ? String(tasks.length)
      : `${filtered.length} of ${tasks.length}`;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-4 pb-2 sm:px-6">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ListTodo className="h-4 w-4" />
          {title} ({countLabel})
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
            selected={assigneeFilterIds}
            onChange={handleAssigneeFiltersChange}
            placeholder="Any owner"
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

        {remoteLoading && remoteTasks.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading tasks...</p>
        ) : filtered.length === 0 && total === 0 ? (
          <EmptyState
            icon={ListTodo}
            title={emptyTitle}
            description={emptyDescription}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ListTodo}
            title="No tasks match filters"
            description="Try adjusting the filters."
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
              docsFor={(task) => taskDocs[task.id]}
            />
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border/70">
            <TaskListHeader className="border-b border-border/70 bg-muted/30" />
            <div className="divide-y divide-border/60">
              {pageItems.map((task) => (
                <Fragment key={task.id}>
                  <TaskListRow
                    task={task}
                    statusLabel={statusLabelFor?.(task)}
                    workstreamLabel={workstreamLabelFor(task)}
                    workstreamHref={workstreamHrefFor(task)}
                    milestoneLabel={milestoneLabelFor(task)}
                    milestoneHref={milestoneHrefFor(task)}
                  />
                  {taskDocs[task.id]?.map((doc) => (
                    <TaskDocRow key={doc.id} doc={doc} className="pl-12" />
                  ))}
                </Fragment>
              ))}
            </div>
          </div>
        )}

        {(!structured || remote) && (
          <PaginationControls page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        )}
      </CardContent>
    </Card>
  );
}
