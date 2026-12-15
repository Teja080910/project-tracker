'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Archive, ArchiveRestore, Flag, List, ListTree, Loader2, MoreHorizontal, Pencil, Plus, Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DatePicker } from '@/components/shared/date-picker';
import { BackButton } from '@/components/shared/back-button';
import { EmptyState } from '@/components/shared/empty-state';
import { MultiSelect } from '@/components/shared/multi-select';
import { PaginationControls } from '@/components/shared/pagination';
import { TaskListHeader, TaskListRow } from '@/components/shared/task-list-row';
import { TaskTreeList } from '@/components/shared/task-tree';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import {
  MILESTONE_KINDS,
  MILESTONE_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  getDefaultTaskStatuses,
  getMilestoneKindLabel,
  getMilestoneStatusLabel,
  getTaskStatusLabelForWorkstream,
  getTaskStatusesForWorkstream,
} from '@/lib/constants';
import { formatDate, userLabel } from '@/lib/utils';
import { useUrlArray, useUrlNumber, useUrlParams, useUrlString } from '@/lib/use-url-state';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type { Milestone, Profile, Project, Task, Workstream } from '@/lib/types';

const PAGE_SIZE = 20;
const DONE_STATUSES = new Set(['released']);
const ALL_TASK_STATUSES = TASK_STATUSES.map((status) => status.value);

export default function MilestoneDetailPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;
  const wsSlug = params.wsSlug as string;
  const milestoneSlug = params.milestoneSlug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [workstream, setWorkstream] = useState<Workstream | null>(null);
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editKind, setEditKind] = useState<Milestone['kind']>('milestone');
  const [editStatus, setEditStatus] = useState<Milestone['status']>('planned');
  const [editStart, setEditStart] = useState('');
  const [editDue, setEditDue] = useState('');
  const [saving, setSaving] = useState(false);

  const { searchParams, updateParams } = useUrlParams();
  const statusTouchedRef = useRef(false);
  const [search, setSearch] = useUrlString('q', '', ['page']);
  const [statusFilters, setStatusFilters] = useState<string[]>(() => {
    const raw = searchParams.get('status');
    if (raw && raw !== 'all' && raw !== 'default') {
      const values = raw
        .split(',')
        .filter((value) => (ALL_TASK_STATUSES as string[]).includes(value));
      if (values.length) return values;
    }
    return getDefaultTaskStatuses(profile?.role) ?? [];
  });
  const [typeFilters, setTypeFilters] = useUrlArray('type', [], ['page']);
  const [priorityFilters, setPriorityFilters] = useUrlArray('priority', [], ['page']);
  const [assigneeFilters, setAssigneeFilters] = useUrlArray('assignee', [], ['page']);
  const [page, setPage] = useUrlNumber('page');
  const [taskLayout, setTaskLayout] = useUrlString('layout', 'structured', ['page']);

  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<Task['type']>('task');
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('medium');
  const [taskAssignee, setTaskAssignee] = useState('none');
  const [taskCcIds, setTaskCcIds] = useState<string[]>([]);
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskSaving, setTaskSaving] = useState(false);

  // Role-based default statuses (developer/tester). Only applied when the URL
  // has no explicit status filter, so shared links always win.
  useEffect(() => {
    if (statusTouchedRef.current || searchParams.get('status')) return;
    setStatusFilters(getDefaultTaskStatuses(profile?.role) ?? []);
  }, [profile?.role, searchParams]);

  // Keep status chips in sync with explicit URL changes (back/forward).
  useEffect(() => {
    if (!statusTouchedRef.current) return;
    const raw = searchParams.get('status');
    if (!raw || raw === 'all' || raw === 'default') return;
    const values = raw
      .split(',')
      .filter((value) => (ALL_TASK_STATUSES as string[]).includes(value));
    if (values.length) setStatusFilters(values);
  }, [searchParams]);

  const applyStatusFilters = useCallback(
    (next: string[]) => {
      statusTouchedRef.current = true;
      const values = ALL_TASK_STATUSES.filter((status) => next.includes(status));
      setStatusFilters(values);
      updateParams({ status: values.length ? values.join(',') : '', page: '' });
    },
    [updateParams]
  );

  const fetchData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data: projectData } = await platform
      .from('projects')
      .select('*')
      .eq('slug', projectSlug)
      .maybeSingle();
    const projectRow = (projectData as Project | null) ?? null;
    setProject(projectRow);
    if (!projectRow) {
      setLoading(false);
      return;
    }
    const { data: wsData } = await platform
      .from('workstreams')
      .select('*')
      .eq('project_id', projectRow.id)
      .eq('slug', wsSlug)
      .maybeSingle();
    const stream = (wsData as Workstream | null) ?? null;
    setWorkstream(stream);
    if (!stream) {
      setLoading(false);
      return;
    }

    const { data: milestoneData } = await platform
      .from('milestones')
      .select('*')
      .eq('workstream_id', stream.id)
      .eq('slug', milestoneSlug)
      .maybeSingle();
    const milestoneRow = (milestoneData as Milestone | null) ?? null;
    setMilestone(milestoneRow);
    if (!milestoneRow) {
      setLoading(false);
      return;
    }
    const [tasksRes, membersRes] = await Promise.all([
      platform
        .from('tasks')
        .select('*, assignee:profiles!assignee_id(*)')
        .eq('milestone_id', milestoneRow.id)
        .order('created_at', { ascending: false }),
      platform
        .from('project_members')
        .select('profile:profiles(*)')
        .eq('project_id', projectRow.id),
    ]);
    setTasks(((tasksRes.data as Task[]) ?? []).filter((task) => !task.deleted_at));
    setMembers(
      ((membersRes.data as Array<{ profile?: Profile | null }>) ?? [])
        .map((member) => member.profile)
        .filter((person): person is Profile => !!person)
    );
    setLoading(false);
  }, [user, profile, projectSlug, wsSlug, milestoneSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const doneCount = tasks.filter((task) => DONE_STATUSES.has(task.status)).length;
  const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
  const taskStatusOptions = getTaskStatusesForWorkstream(workstream?.kind_key);
  const { can } = usePermissions(workstream ? { scope: 'workstream', id: workstream.id } : null);
  const canManageMilestone = can('milestone.update') || can('milestone.archive');
  const canCreateTask = can('task.create');

  const assigneeOptions = useMemo(() => {
    const people = new Map<string, Profile>();
    for (const task of tasks) {
      if (task.assignee) people.set(task.assignee.id, task.assignee);
    }
    for (const member of members) people.set(member.id, member);
    return [...people.values()];
  }, [tasks, members]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilters.length > 0 && !statusFilters.includes(task.status)) return false;
      if (typeFilters.length > 0 && !typeFilters.includes(task.type)) return false;
      if (priorityFilters.length > 0 && !priorityFilters.includes(task.priority)) return false;
      if (assigneeFilters.length > 0 && !assigneeFilters.includes(task.assignee_id ?? '')) return false;
      if (term && !task.title.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [tasks, search, statusFilters, typeFilters, priorityFilters, assigneeFilters]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => {
    if (!loading && page > totalPages) setPage(1);
  }, [loading, page, totalPages, setPage]);
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openEdit = () => {
    if (!milestone) return;
    setEditName(milestone.name);
    setEditDescription(milestone.description ?? '');
    setEditKind(milestone.kind);
    setEditStatus(milestone.status);
    setEditStart(milestone.start_date ?? '');
    setEditDue(milestone.due_date ?? '');
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!milestone || !editName.trim()) {
      toast.error('Milestone name is required');
      return;
    }
    setSaving(true);
    const { error } = await platform
      .from('milestones')
      .update({
        name: editName.trim(),
        description: editDescription.trim() || null,
        kind: editKind,
        status: editStatus,
        start_date: editStart || null,
        due_date: editDue || null,
      })
      .eq('id', milestone.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditOpen(false);
    await fetchData();
    toast.success('Milestone updated');
  };

  const setArchived = async (archived: boolean) => {
    if (!milestone || !user) return;
    const { error } = await platform
      .from('milestones')
      .update({
        archived_at: archived ? new Date().toISOString() : null,
        archived_by: archived ? user.id : null,
      })
      .eq('id', milestone.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success(archived ? 'Milestone archived' : 'Milestone restored');
  };

  const createTask = async () => {
    if (!project || !workstream || !milestone || !user || !taskTitle.trim()) return;
    setTaskSaving(true);
    const { data: createdData, error } = await platform
      .from('tasks')
      .insert({
        project_id: project.id,
        workstream_id: workstream.id,
        milestone_id: milestone.id,
        version_id: null,
        title: taskTitle.trim(),
        type: taskType,
        status: 'open',
        priority: taskPriority,
        assignee_id: taskAssignee === 'none' ? null : taskAssignee,
        reporter_id: user.id,
        due_date: taskDueDate || null,
      })
      .select()
      .single();
    if (error || !createdData) {
      setTaskSaving(false);
      toast.error(error?.message ?? 'Could not create task');
      return;
    }
    const created = createdData as unknown as Task;
    if (taskCcIds.length) {
      const ccResults = await Promise.all(
        taskCcIds.map((userId) =>
          platform.from('task_cc').insert({ task_id: created.id, user_id: userId })
        )
      );
      if (ccResults.some((result) => result.error)) {
        toast.error('Task created, but some CC recipients could not be added');
      }
      try {
        const projectSuffix = project.name ? ` · ${project.name}` : '';
        for (const userId of taskCcIds) {
          if (userId === user.id) continue;
          const title = `Added as CC: #${created.number}${projectSuffix}`;
          await platform.from('notifications').insert({
            user_id: userId,
            actor_id: user.id,
            project_id: project.id,
            type: 'cc_added',
            title,
            body: created.title,
            link: `/app/tasks/${created.number}`,
            priority: created.priority,
          });
        }
      } catch {
        // Task and CC list are saved; notifications are best-effort.
      }
    }
    setTaskSaving(false);
    setTaskDialogOpen(false);
    setTaskTitle('');
    setTaskType('task');
    setTaskPriority('medium');
    setTaskAssignee('none');
    setTaskCcIds([]);
    setTaskDueDate('');
    await fetchData();
    toast.success('Task created');
  };

  const backHref = `/app/projects/${projectSlug}/workstreams/${wsSlug}`;

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!project || !workstream || !milestone) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Milestone not found.
        <div className="mt-4">
          <Button variant="outline" asChild>
            <Link href={backHref}>Back to Workstream</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1 sm:flex sm:min-w-0 sm:flex-1 sm:items-center sm:gap-3">
              <BackButton fallbackHref={backHref} className="mt-0.5 shrink-0 sm:mt-0" />
              <div className="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-10 sm:w-10">
                  <Flag className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">{milestone.name}</h1>
                    <Badge variant="secondary" className="shrink-0 text-[10px]">{getMilestoneKindLabel(milestone.kind)}</Badge>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{getMilestoneStatusLabel(milestone.status)}</Badge>
                    {milestone.archived_at && <Badge variant="outline" className="shrink-0 text-[10px]">Archived</Badge>}
                  </div>
                  <p className="mt-1 hidden truncate text-sm text-muted-foreground sm:block">
                    {workstream.name} · {project.name}
                  </p>
                </div>
              </div>
              {canManageMilestone ? (
                <div className="shrink-0 justify-self-end sm:hidden">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Milestone actions">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={openEdit}>
                        <Pencil className="mr-2 h-4 w-4" />
                        Edit milestone
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setArchived(!milestone.archived_at)}>
                        {milestone.archived_at ? (
                          <ArchiveRestore className="mr-2 h-4 w-4" />
                        ) : (
                          <Archive className="mr-2 h-4 w-4" />
                        )}
                        {milestone.archived_at ? 'Restore milestone' : 'Archive milestone'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ) : (
                <span className="sm:hidden" />
              )}
              <p className="col-span-full truncate text-xs text-muted-foreground sm:hidden">
                {workstream.name} · {project.name}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
              <Button variant="outline" size="sm" className="w-full sm:w-auto" asChild>
                <Link href={backHref}>Open workstream</Link>
              </Button>
              {canCreateTask && (
                <Button size="sm" className="w-full sm:w-auto" onClick={() => setTaskDialogOpen(true)}>
                  <Plus className="mr-1.5 h-4 w-4" />
                  Add task
                </Button>
              )}
              {canManageMilestone && (
                <div className="hidden sm:block">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Milestone actions">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={openEdit}>
                        <Pencil className="mr-2 h-4 w-4" />
                        Edit milestone
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setArchived(!milestone.archived_at)}>
                        {milestone.archived_at ? (
                          <ArchiveRestore className="mr-2 h-4 w-4" />
                        ) : (
                          <Archive className="mr-2 h-4 w-4" />
                        )}
                        {milestone.archived_at ? 'Restore milestone' : 'Archive milestone'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground sm:justify-start">
            {(milestone.start_date || milestone.due_date) && (
              <span>
                {milestone.start_date && milestone.due_date
                  ? `${formatDate(milestone.start_date)} → ${formatDate(milestone.due_date)}`
                  : milestone.due_date
                    ? `Due ${formatDate(milestone.due_date)}`
                    : `Starts ${formatDate(milestone.start_date)}`}
              </span>
            )}
            <span className="tabular-nums">{doneCount} of {tasks.length} completed · {progress}%</span>
          </div>
          <Progress value={progress} className="h-1.5" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="px-4 pb-2 sm:px-6">
          <CardTitle className="text-sm">Tasks ({tasks.length})</CardTitle>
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
            <MultiSelect
              options={taskStatusOptions.map((status) => ({
                value: status.value,
                label: status.label,
                hint: String(tasks.filter((task) => task.status === status.value).length),
              }))}
              selected={statusFilters}
              onChange={applyStatusFilters}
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
              options={assigneeOptions.map((person) => ({
                value: person.id,
                label: userLabel(person),
              }))}
              selected={assigneeFilters}
              onChange={setAssigneeFilters}
              placeholder="Any owner"
              searchPlaceholder="Search people..."
              className="w-full sm:w-40"
            />
            <div className="col-span-2 inline-flex w-fit items-center rounded-lg border border-border bg-muted/30 p-0.5">
              <Button
                type="button"
                variant={taskLayout === 'flat' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 gap-1.5 px-2.5 text-xs"
                onClick={() => setTaskLayout('flat')}
              >
                <List className="h-3.5 w-3.5" />
                Unstructured
              </Button>
              <Button
                type="button"
                variant={taskLayout === 'structured' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-8 gap-1.5 px-2.5 text-xs"
                onClick={() => setTaskLayout('structured')}
              >
                <ListTree className="h-3.5 w-3.5" />
                Structured
              </Button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={Flag}
              title={tasks.length === 0 ? 'No tasks in this milestone' : 'No tasks match filters'}
              description={
                tasks.length === 0
                  ? 'Add tasks from the workstream and assign them to this milestone.'
                  : 'Try adjusting the filters.'
              }
            />
          ) : taskLayout === 'structured' ? (
            <div className="overflow-hidden rounded-lg border border-border/70">
              <TaskTreeList
                tasks={filtered}
                statusLabelFor={(task) => getTaskStatusLabelForWorkstream(task.status, workstream.kind_key)}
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
                    statusLabel={getTaskStatusLabelForWorkstream(task.status, workstream.kind_key)}
                  />
                ))}
              </div>
            </div>
          )}

          {taskLayout === 'flat' && (
            <PaginationControls page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
          )}
        </CardContent>
      </Card>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit milestone</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="milestone-edit-name">Name *</Label>
              <Input
                id="milestone-edit-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="milestone-edit-description">Description</Label>
              <Textarea
                id="milestone-edit-description"
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                rows={3}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Kind</Label>
                <Select value={editKind} onValueChange={(value) => setEditKind(value as Milestone['kind'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MILESTONE_KINDS.map((kind) => (
                      <SelectItem key={kind.value} value={kind.value}>{kind.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={editStatus} onValueChange={(value) => setEditStatus(value as Milestone['status'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MILESTONE_STATUSES.map((status) => (
                      <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Start date</Label>
                <DatePicker value={editStart} onChange={setEditStart} placeholder="No start date" />
              </div>
              <div className="space-y-2">
                <Label>Due date</Label>
                <DatePicker value={editDue} onChange={setEditDue} placeholder="No due date" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={saveEdit} disabled={saving || !editName.trim()}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add task to {milestone.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="milestone-task-title">Title *</Label>
              <Input
                id="milestone-task-title"
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="Task title"
                autoFocus
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={taskType} onValueChange={(value) => setTaskType(value as Task['type'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={taskPriority} onValueChange={(value) => setTaskPriority(value as Task['priority'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((priority) => (
                      <SelectItem key={priority.value} value={priority.value}>{priority.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Owner</Label>
                <Select value={taskAssignee} onValueChange={setTaskAssignee}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {members.map((person) => (
                      <SelectItem key={person.id} value={person.id}>{userLabel(person)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Due date</Label>
                <DatePicker value={taskDueDate} onChange={setTaskDueDate} placeholder="No due date" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>CC</Label>
              <MultiSelect
                options={members.map((person) => ({
                  value: person.id,
                  label: userLabel(person),
                }))}
                selected={taskCcIds}
                onChange={setTaskCcIds}
                placeholder="Add teammates to CC..."
                searchPlaceholder="Search members..."
                emptyText="No members found."
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={createTask} disabled={taskSaving || !taskTitle.trim()}>
              {taskSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
