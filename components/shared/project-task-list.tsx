'use client';

import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  Layers3,
  List,
  ListTree,
  ListTodo,
  Search,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MultiSelect, type MultiSelectOption } from '@/components/shared/multi-select';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { PaginationControls } from '@/components/shared/pagination';
import { TaskDocRow, TaskListHeader, TaskListRow } from '@/components/shared/task-list-row';
import { TaskTreeList } from '@/components/shared/task-tree';
import { platform } from '@/lib/platform/client';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from '@/lib/constants';
import { userLabel, userUrlHandle } from '@/lib/utils';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { useUrlArray, useUrlNumber, useUrlParams, useUrlString } from '@/lib/use-url-state';
import { toast } from 'sonner';
import type { Milestone, Profile, Task, Version } from '@/lib/types';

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
  const { user } = useAuth();
  const { can } = usePermissions(
    projectId
      ? scopeWorkstreamId
        ? { scope: 'workstream', id: scopeWorkstreamId }
        : { scope: 'project', id: projectId }
      : null
  );
  const canBulkManage =
    can('task.update') ||
    can('task.delete') ||
    can('task.move') ||
    can('task.status.update') ||
    can('task.assignee.update') ||
    can('task.type.update') ||
    can('task.priority.update');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [localRefreshKey, setLocalRefreshKey] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [projectMilestones, setProjectMilestones] = useState<Milestone[]>([]);
  const [projectVersions, setProjectVersions] = useState<Version[]>([]);
  const [projectMemberProfiles, setProjectMemberProfiles] = useState<Profile[]>([]);
  const [allProjectWorkstreams, setAllProjectWorkstreams] = useState<
    Array<{ id: string; name: string; slug?: string }>
  >([]);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkMoveWorkstreamId, setBulkMoveWorkstreamId] = useState('select');
  const [bulkMoveMilestoneId, setBulkMoveMilestoneId] = useState('none');

  const latestMilestoneIdForWorkstream = (workstreamId: string) => {
    if (workstreamId === 'none' || workstreamId === 'select') return 'none';
    const latest = projectMilestones
      .filter(
        (milestone) =>
          milestone.workstream_id === workstreamId && !milestone.archived_at
      )
      .sort(
        (a, b) =>
          (b.position ?? 0) - (a.position ?? 0) ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )[0];
    return latest?.id ?? 'none';
  };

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

  const bulkAssigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const person of projectMemberProfiles) {
      map.set(person.id, userLabel(person));
    }
    for (const option of assigneeOptions) {
      if (!map.has(option.value)) map.set(option.value, option.label);
    }
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [projectMemberProfiles, assigneeOptions]);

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
    if (!projectId) return;
    let cancelled = false;
    void (async () => {
      const [milestonesRes, versionsRes, membersRes, workstreamsRes] = await Promise.all([
        platform
          .from('milestones')
          .select('*')
          .eq('project_id', projectId)
          .is('archived_at', null)
          .order('position', { ascending: true }),
        platform
          .from('versions')
          .select('*')
          .eq('project_id', projectId)
          .order('created_at', { ascending: true }),
        platform
          .from('project_members')
          .select('profile:profiles(*)')
          .eq('project_id', projectId),
        platform
          .from('workstreams')
          .select('id,name,slug,archived_at')
          .eq('project_id', projectId)
          .order('position', { ascending: true }),
      ]);
      if (cancelled) return;
      setProjectMilestones((milestonesRes.data as Milestone[]) ?? []);
      setProjectVersions((versionsRes.data as Version[]) ?? []);
      setAllProjectWorkstreams(
        (((workstreamsRes.data as Array<{ id: string; name: string; slug?: string; archived_at?: string | null }>) ?? [])
          .filter((stream) => !stream.archived_at)
          .map((stream) => ({ id: stream.id, name: stream.name, slug: stream.slug })))
      );
      const memberRows =
        (membersRes.data as unknown as Array<{ profile?: Profile | null }>) ?? [];
      setProjectMemberProfiles(
        memberRows
          .map((row) => row.profile)
          .filter((person): person is Profile => !!person)
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterKey, page, scopeWorkstreamId, projectId, taskLayout, refreshKey]);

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
  }, [remote, projectId, scopeWorkstreamId, page, filterKey, refreshKey, localRefreshKey]);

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
    localRefreshKey,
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
  const selectableTasks = structured ? filtered : pageItems;
  const allSelectableSelected =
    selectableTasks.length > 0 && selectableTasks.every((task) => selectedIds.has(task.id));

  const toggleTaskSelection = (taskId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  };

  const toggleSelectAllVisible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const task of selectableTasks) {
        if (checked) next.add(task.id);
        else next.delete(task.id);
      }
      return next;
    });
  };

  const runBulkTaskPatch = async (
    patch: Record<string, unknown>,
    actionPast: string,
    successPast: string
  ) => {
    const ids = [...selectedIds];
    if (!ids.length || bulkBusy) return 0;
    setBulkBusy(true);
    const results = await Promise.all(
      ids.map(async (id) => {
        const { error } = await platform.from('tasks').update(patch).eq('id', id);
        return { id, error };
      })
    );
    const succeeded = results.filter((result) => !result.error).length;
    const failed = results.filter((result) => result.error);
    setBulkBusy(false);
    if (succeeded > 0) {
      setSelectedIds(new Set());
      setLocalRefreshKey((value) => value + 1);
      toast.success(
        `${succeeded} task${succeeded === 1 ? '' : 's'} ${successPast}`
      );
    }
    if (failed.length) {
      const message = failed[0]?.error?.message ?? 'Unknown error';
      toast.error(
        `${failed.length} of ${ids.length} task${ids.length === 1 ? '' : 's'} could not be ${actionPast}: ${message}`
      );
    }
    return succeeded;
  };

  const handleBulkDelete = async () => {
    await runBulkTaskPatch(
      { deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null },
      'deleted',
      'moved to deleted tasks'
    );
    setBulkDeleteOpen(false);
  };

  const handleBulkAssign = (assigneeId: string) => {
    void runBulkTaskPatch(
      { assignee_id: assigneeId === 'none' ? null : assigneeId },
      'assigned',
      'assigned'
    );
  };

  const handleBulkRelease = (releaseId: string) => {
    void runBulkTaskPatch(
      { version_id: releaseId === 'none' ? null : releaseId },
      'moved to release',
      'moved to release'
    );
  };

  const handleBulkType = (type: string) => {
    void runBulkTaskPatch({ type }, 'type updated', 'type updated');
  };

  const handleBulkStatus = (status: string) => {
    void runBulkTaskPatch({ status }, 'status updated', 'status updated');
  };

  const handleBulkPriority = (priority: string) => {
    void runBulkTaskPatch({ priority }, 'priority updated', 'priority updated');
  };

  const bulkMoveMilestones = projectMilestones
    .filter((milestone) => milestone.workstream_id === bulkMoveWorkstreamId)
    .sort(
      (a, b) =>
        (a.position ?? 0) - (b.position ?? 0) ||
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

  const openBulkMoveDialog = () => {
    setBulkMoveWorkstreamId('select');
    setBulkMoveMilestoneId('none');
    setBulkMoveOpen(true);
  };

  const handleBulkMoveWorkstreamChange = (workstreamId: string) => {
    setBulkMoveWorkstreamId(workstreamId);
    setBulkMoveMilestoneId(latestMilestoneIdForWorkstream(workstreamId));
  };

  const confirmBulkMove = async () => {
    if (bulkMoveWorkstreamId === 'select') {
      toast.error('Select a workstream');
      return;
    }
    if (
      bulkMoveWorkstreamId !== 'none' &&
      (bulkMoveMilestoneId === 'none' || !bulkMoveMilestoneId)
    ) {
      toast.error('Select a milestone');
      return;
    }
    const patch =
      bulkMoveWorkstreamId === 'none'
        ? { workstream_id: null, milestone_id: null }
        : {
            workstream_id: bulkMoveWorkstreamId,
            milestone_id: bulkMoveMilestoneId,
          };
    const count = await runBulkTaskPatch(
      patch,
      'moved to workstream',
      'moved to workstream'
    );
    if (count > 0) setBulkMoveOpen(false);
  };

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
    <>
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

        {canBulkManage && selectableTasks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                aria-label="Select all tasks on this page"
                checked={allSelectableSelected}
                onChange={(event) => toggleSelectAllVisible(event.target.checked)}
                className="h-4 w-4 cursor-pointer accent-primary"
              />
              Select all
            </label>
            {selectedIds.size > 0 ? (
              <>
                <span className="text-xs font-medium text-foreground">
                  {selectedIds.size} selected
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={bulkBusy}>
                      Assign
                      <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
                    <DropdownMenuItem onSelect={() => handleBulkAssign('none')}>
                      Unassigned
                    </DropdownMenuItem>
                    {bulkAssigneeOptions.map((person) => (
                      <DropdownMenuItem
                        key={person.value}
                        onSelect={() => handleBulkAssign(person.value)}
                      >
                        {person.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={bulkBusy}>
                      Release
                      <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
                    <DropdownMenuItem onSelect={() => handleBulkRelease('none')}>
                      No release
                    </DropdownMenuItem>
                    {projectVersions.map((version) => (
                      <DropdownMenuItem
                        key={version.id}
                        onSelect={() => handleBulkRelease(version.id)}
                      >
                        {version.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={bulkBusy}>
                      Type
                      <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {TASK_TYPES.map((type) => (
                      <DropdownMenuItem
                        key={type.value}
                        onSelect={() => handleBulkType(type.value)}
                      >
                        {type.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={bulkBusy}>
                      Status
                      <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
                    {statuses.map((status) => (
                      <DropdownMenuItem
                        key={status.value}
                        onSelect={() => handleBulkStatus(status.value)}
                      >
                        {status.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-8 text-xs" disabled={bulkBusy}>
                      Priority
                      <ChevronDown className="ml-1 h-3 w-3 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {TASK_PRIORITIES.map((priority) => (
                      <DropdownMenuItem
                        key={priority.value}
                        onSelect={() => handleBulkPriority(priority.value)}
                      >
                        {priority.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={bulkBusy}
                  onClick={openBulkMoveDialog}
                >
                  <Layers3 className="mr-1 h-3.5 w-3.5" />
                  Move workstream
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs text-destructive hover:text-destructive"
                  disabled={bulkBusy}
                  onClick={() => setBulkDeleteOpen(true)}
                >
                  <Trash2 className="mr-1 h-3.5 w-3.5" />
                  Delete
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={bulkBusy}
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear
                </Button>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">Select tasks for bulk actions</span>
            )}
          </div>
        )}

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
              selectedIds={canBulkManage ? selectedIds : undefined}
              onSelectedChange={canBulkManage ? toggleTaskSelection : undefined}
            />
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border border-border/70">
            <TaskListHeader
              className="border-b border-border/70 bg-muted/30"
              selectable={canBulkManage}
            />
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
                    selectable={canBulkManage}
                    selected={selectedIds.has(task.id)}
                    onSelectedChange={(checked) => toggleTaskSelection(task.id, checked)}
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

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title="Delete Tasks"
        description={`Move ${selectedIds.size} selected task${selectedIds.size === 1 ? '' : 's'} to deleted tasks? You can restore them later.`}
        requireText={false}
        onConfirm={handleBulkDelete}
        loading={bulkBusy}
      />

      <Dialog
        open={bulkMoveOpen}
        onOpenChange={(open) => {
          if (!bulkBusy) setBulkMoveOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Move {selectedIds.size} task{selectedIds.size === 1 ? '' : 's'} to workstream
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Workstream</label>
              <Select
                value={bulkMoveWorkstreamId}
                onValueChange={handleBulkMoveWorkstreamChange}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select workstream" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="select" disabled>
                    Select workstream
                  </SelectItem>
                  <SelectItem value="none">No workstream</SelectItem>
                  {(allProjectWorkstreams.length ? allProjectWorkstreams : workstreams).map((stream) => (
                    <SelectItem key={stream.id} value={stream.id}>
                      {stream.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {bulkMoveWorkstreamId !== 'none' && bulkMoveWorkstreamId !== 'select' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Milestone</label>
                <Select
                  value={bulkMoveMilestoneId}
                  onValueChange={setBulkMoveMilestoneId}
                  disabled={bulkMoveMilestones.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select milestone" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" disabled>
                      Select milestone
                    </SelectItem>
                    {bulkMoveMilestones.map((milestone) => (
                      <SelectItem key={milestone.id} value={milestone.id}>
                        {milestone.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {bulkMoveMilestones.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    No milestones in this workstream. Add a milestone first.
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={bulkBusy}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              onClick={() => void confirmBulkMove()}
              disabled={
                bulkBusy ||
                bulkMoveWorkstreamId === 'select' ||
                (bulkMoveWorkstreamId !== 'none' && bulkMoveMilestoneId === 'none')
              }
            >
              {bulkBusy && (
                <span className="mr-2 h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
              )}
              Move
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
