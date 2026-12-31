'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  Flag,
  Layers3,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DatePicker } from '@/components/shared/date-picker';
import { BackButton } from '@/components/shared/back-button';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { MultiSelect } from '@/components/shared/multi-select';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { ProjectTaskList } from '@/components/shared/project-task-list';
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
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import {
  getMilestoneProgress,
  getRoleLabel,
  getTaskStatusesForWorkstream,
  getTaskStatusLabelForWorkstream,
  getWorkstreamKindLabel,
  getWorkstreamRoles,
  getWorkstreamStatuses,
  getWorkstreamStatusMeta,
} from '@/lib/constants';
import { cn, formatDate, userLabel, userUrlHandle } from '@/lib/utils';
import { useUrlArray, useUrlString } from '@/lib/use-url-state';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type {
  Milestone,
  MilestoneKind,
  MilestoneStatus,
  Profile,
  Project,
  Task,
  Workstream,
  WorkstreamMember,
} from '@/lib/types';

const STATUS_COLORS: Record<string, string> = {
  gray: 'bg-gray-500/10 text-gray-600 dark:text-gray-400 border-gray-500/20',
  blue: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  green: 'bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20',
  amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  red: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
  purple: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
};
const MILESTONE_KINDS: { value: MilestoneKind; label: string }[] = [
  { value: 'milestone', label: 'Milestone' },
  { value: 'cycle', label: 'Cycle' },
  { value: 'phase', label: 'Phase' },
  { value: 'release', label: 'Release' },
  { value: 'version', label: 'Version' },
];
const MILESTONE_STATUSES: { value: MilestoneStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function WorkstreamDetailPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;
  const wsSlug = params.wsSlug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [workstream, setWorkstream] = useState<Workstream | null>(null);
  const [loading, setLoading] = useState(true);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [members, setMembers] = useState<WorkstreamMember[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);

  const [milestoneDialogOpen, setMilestoneDialogOpen] = useState(false);
  const [milestoneName, setMilestoneName] = useState('');
  const [milestoneKind, setMilestoneKind] = useState<MilestoneKind>('milestone');
  const [milestoneStatus, setMilestoneStatus] = useState<MilestoneStatus>('planned');
  const [milestoneStart, setMilestoneStart] = useState('');
  const [milestoneDue, setMilestoneDue] = useState('');
  const [milestoneSaving, setMilestoneSaving] = useState(false);
  const [milestoneEditTarget, setMilestoneEditTarget] = useState<Milestone | null>(null);
  const [milestoneArchiveTarget, setMilestoneArchiveTarget] = useState<Milestone | null>(null);
  const [milestoneArchiveSaving, setMilestoneArchiveSaving] = useState(false);
  const [milestoneSearch, setMilestoneSearch] = useUrlString('q');
  const [milestoneKindFilters, setMilestoneKindFilters] = useUrlArray('kinds');
  const [milestoneStatusFilters, setMilestoneStatusFilters] = useUrlArray('statuses');

  const [workstreamEditOpen, setWorkstreamEditOpen] = useState(false);
  const [editWorkstreamName, setEditWorkstreamName] = useState('');
  const [editWorkstreamDescription, setEditWorkstreamDescription] = useState('');
  const [editWorkstreamStatus, setEditWorkstreamStatus] = useState('');
  const [editWorkstreamOwnerId, setEditWorkstreamOwnerId] = useState('unassigned');
  const [editWorkstreamStart, setEditWorkstreamStart] = useState('');
  const [editWorkstreamDue, setEditWorkstreamDue] = useState('');
  const [workstreamSaving, setWorkstreamSaving] = useState(false);

  const [memberDialogOpen, setMemberDialogOpen] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<string>('developer');
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberRemoveTarget, setMemberRemoveTarget] = useState<WorkstreamMember | null>(null);
  const [memberRemoveSaving, setMemberRemoveSaving] = useState(false);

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
      .select('*, owner:profiles!owner_id(*)')
      .eq('project_id', projectRow.id)
      .eq('slug', wsSlug)
      .maybeSingle();
    const stream = (wsData as Workstream | null) ?? null;
    setWorkstream(stream);
    if (!stream) {
      setLoading(false);
      return;
    }

    const [tasksRes, wsMembersRes, profilesRes, milestonesRes] = await Promise.all([
      platform
        .from('tasks')
        .select('*, assignee:profiles!assignee_id(*), milestone:milestones(*)')
        .eq('workstream_id', stream.id)
        .order('created_at', { ascending: true }),
      platform
        .from('workstream_members')
        .select('*, profile:profiles(*)')
        .eq('workstream_id', stream.id),
      platform.from('profiles').select('*').eq('disabled', false).limit(1000),
      platform
        .from('milestones')
        .select('*')
        .eq('workstream_id', stream.id)
        .order('position', { ascending: true }),
    ]);

    const visible = (row: { archived_at?: string | null; deleted_at?: string | null }) =>
      !row.archived_at && !row.deleted_at;
    setTasks(((tasksRes.data as Task[]) ?? []).filter(visible));
    setMembers(((wsMembersRes.data as WorkstreamMember[]) ?? []));
    setProfiles((profilesRes.data as Profile[]) ?? []);
    setMilestones(((milestonesRes.data as Milestone[]) ?? []).filter((row) => !row.archived_at));
    setLoading(false);
  }, [user, projectSlug, wsSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const workstreamStatuses = getWorkstreamStatuses(workstream?.kind_key);
  const memberRoles = getWorkstreamRoles(workstream?.kind_key);
  const workstreamOwner =
    workstream?.owner ??
    (workstream?.owner_id
      ? profiles.find((person) => person.id === workstream.owner_id) ?? null
      : null);
  const ownerOptions = [...profiles];
  if (workstream?.owner && !ownerOptions.some((person) => person.id === workstream.owner!.id)) {
    ownerOptions.push(workstream.owner);
  }
  ownerOptions.sort((a, b) =>
    (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email)
  );
  const taskAssigneeOptions = Array.from(
    new Map(
      tasks
        .map((task) => task.assignee)
        .filter((person): person is Profile => !!person)
        .map((person) => [
          person.id,
          {
            value: person.id,
            label: person.full_name ?? person.email,
            urlValue: userUrlHandle(person),
          },
        ])
    ).values()
  );
  const filteredMilestones = milestones.filter((milestone) => {
    if (milestoneSearch.trim() && !milestone.name.toLowerCase().includes(milestoneSearch.trim().toLowerCase())) {
      return false;
    }
    if (milestoneKindFilters.length > 0 && !milestoneKindFilters.includes(milestone.kind)) return false;
    if (milestoneStatusFilters.length > 0 && !milestoneStatusFilters.includes(milestone.status)) return false;
    return true;
  });
  const statusColor = (key: string) =>
    STATUS_COLORS[getWorkstreamStatusMeta(key).color] ?? STATUS_COLORS.gray;
  const openWorkstreamEdit = () => {
    if (!workstream) return;
    setEditWorkstreamName(workstream.name);
    setEditWorkstreamDescription(workstream.description ?? '');
    setEditWorkstreamStatus(workstream.status);
    setEditWorkstreamOwnerId(workstream.owner_id ?? 'unassigned');
    setEditWorkstreamStart(workstream.start_date ?? '');
    setEditWorkstreamDue(workstream.due_date ?? '');
    setWorkstreamEditOpen(true);
  };

  const saveWorkstreamEdit = async () => {
    if (!workstream || !editWorkstreamName.trim()) {
      toast.error('Workstream name is required');
      return;
    }
    setWorkstreamSaving(true);
    const { error } = await platform
      .from('workstreams')
      .update({
        name: editWorkstreamName.trim(),
        description: editWorkstreamDescription.trim() || null,
        status: editWorkstreamStatus,
        owner_id: editWorkstreamOwnerId === 'unassigned' ? null : editWorkstreamOwnerId,
        start_date: editWorkstreamStart || null,
        due_date: editWorkstreamDue || null,
      })
      .eq('id', workstream.id);
    setWorkstreamSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setWorkstreamEditOpen(false);
    await fetchData();
    toast.success('Workstream updated');
  };

  const setWorkstreamArchived = async (archived: boolean) => {
    if (!workstream || !user) return;
    const { error } = await platform
      .from('workstreams')
      .update({
        archived_at: archived ? new Date().toISOString() : null,
        archived_by: archived ? user.id : null,
      })
      .eq('id', workstream.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success(archived ? 'Workstream archived' : 'Workstream restored');
  };

  const resetMilestoneDialog = () => {
    setMilestoneEditTarget(null);
    setMilestoneName('');
    setMilestoneKind('milestone');
    setMilestoneStatus('planned');
    setMilestoneStart('');
    setMilestoneDue('');
  };

  const openMilestoneCreate = () => {
    resetMilestoneDialog();
    setMilestoneDialogOpen(true);
  };

  const openMilestoneEdit = (milestone: Milestone) => {
    setMilestoneEditTarget(milestone);
    setMilestoneName(milestone.name);
    setMilestoneKind(milestone.kind);
    setMilestoneStatus(milestone.status);
    setMilestoneStart(milestone.start_date ?? '');
    setMilestoneDue(milestone.due_date ?? '');
    setMilestoneDialogOpen(true);
  };

  const saveMilestone = async () => {
    if (!project || !workstream || !milestoneName.trim()) {
      toast.error('Milestone name is required');
      return;
    }
    const editing = !!milestoneEditTarget;
    setMilestoneSaving(true);
    const payload = {
      name: milestoneName.trim(),
      kind: milestoneKind,
      status: milestoneStatus,
      start_date: milestoneStart || null,
      due_date: milestoneDue || null,
    };
    const { error } = milestoneEditTarget
      ? await platform.from('milestones').update(payload).eq('id', milestoneEditTarget.id)
      : await platform.from('milestones').insert({
          ...payload,
          project_id: project.id,
          workstream_id: workstream.id,
          position: milestones.length,
        });
    setMilestoneSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setMilestoneDialogOpen(false);
    resetMilestoneDialog();
    await fetchData();
    toast.success(editing ? 'Milestone updated' : 'Milestone created');
  };

  const archiveMilestone = async () => {
    if (!milestoneArchiveTarget || !user) return;
    setMilestoneArchiveSaving(true);
    const { error } = await platform
      .from('milestones')
      .update({
        archived_at: new Date().toISOString(),
        archived_by: user.id,
      })
      .eq('id', milestoneArchiveTarget.id);
    setMilestoneArchiveSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setMilestoneArchiveTarget(null);
    await fetchData();
    toast.success('Milestone archived');
  };

  const openMemberDialog = () => {
    setNewMemberRole(memberRoles[0]?.value ?? 'developer');
    setMemberDialogOpen(true);
  };

  const addMember = async () => {
    if (!workstream || !newMemberId) {
      toast.error('Please select a user');
      return;
    }
    setMemberSaving(true);
    const { error } = await platform.from('workstream_members').insert({
      workstream_id: workstream.id,
      user_id: newMemberId,
      role: newMemberRole,
    });
    setMemberSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setMemberDialogOpen(false);
    setNewMemberId('');
    await fetchData();
    toast.success('Member added');
  };

  const changeMemberRole = async (memberId: string, role: string) => {
    const { error } = await platform.from('workstream_members').update({ role }).eq('id', memberId);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success('Role updated');
  };

  const removeMember = async () => {
    if (!memberRemoveTarget) return;
    setMemberRemoveSaving(true);
    const { error } = await platform
      .from('workstream_members')
      .delete()
      .eq('id', memberRemoveTarget.id);
    setMemberRemoveSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setMemberRemoveTarget(null);
    await fetchData();
    toast.success('Member removed');
  };

  const { can } = usePermissions(workstream ? { scope: 'workstream', id: workstream.id } : null);
  const canManageWorkstream = can('workstream.update') || can('workstream.archive');
  const canManageMilestones =
    can('milestone.create') || can('milestone.update') || can('milestone.archive');
  const canManageMembers =
    can('workstream.members.add') ||
    can('workstream.members.update_role') ||
    can('workstream.members.remove');

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10" />
        <div className="grid gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-72" />)}</div>
      </div>
    );
  }

  if (!project || !workstream) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Workstream not found.
        <div className="mt-4">
          <Button variant="outline" asChild>
            <Link href={`/app/projects/${projectSlug}/workstreams`}>Back to Workstreams</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-2 animate-fade-in-up sm:gap-x-3">
        <BackButton fallbackHref={`/app/projects/${projectSlug}/workstreams`} className="mt-0.5 shrink-0" />
        <div className="flex min-w-0 items-start gap-2.5 sm:gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:h-10 sm:w-10">
            <Layers3 className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">{workstream.name}</h1>
              <Badge variant="secondary" className="shrink-0 text-[10px]">{getWorkstreamKindLabel(workstream.kind_key)}</Badge>
              <Badge variant="outline" className={cn('shrink-0 text-[10px]', statusColor(workstream.status))}>
                {getWorkstreamStatusMeta(workstream.status).label}
              </Badge>
              {workstream.archived_at && <Badge variant="outline" className="shrink-0 text-[10px]">Archived</Badge>}
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0 font-medium text-foreground/80">Owner:</span>
              {workstreamOwner ? (
                <>
                  <UserAvatar profile={workstreamOwner} className="h-4 w-4 ring-0" />
                  <span className="truncate">
                    {workstreamOwner.full_name ?? workstreamOwner.email}
                  </span>
                </>
              ) : (
                <span>Unassigned</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-self-end gap-1.5">
          <Button variant="outline" size="sm" className="px-2.5 sm:px-3" asChild>
            <Link
              href={`/app/projects/${projectSlug}/workstreams/${wsSlug}/docs`}
              aria-label="Workstream docs"
            >
              <BookOpen className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Docs</span>
            </Link>
          </Button>
          {canManageWorkstream && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Workstream actions">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={openWorkstreamEdit}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Edit workstream
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setWorkstreamArchived(!workstream.archived_at)}>
                  {workstream.archived_at ? (
                    <ArchiveRestore className="mr-2 h-4 w-4" />
                  ) : (
                    <Archive className="mr-2 h-4 w-4" />
                  )}
                  {workstream.archived_at ? 'Restore workstream' : 'Archive workstream'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {workstream.description && (
          <p className="col-span-full text-sm text-muted-foreground sm:col-start-2 sm:col-end-3">
            {workstream.description}
          </p>
        )}
      </div>

      {/* Milestones / cycles */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Flag className="h-4 w-4 shrink-0" />
            Milestones ({milestones.length})
          </CardTitle>
          {canManageMilestones && (
            <Button size="sm" variant="outline" onClick={openMilestoneCreate}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Add milestone
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <div className="relative col-span-2 min-w-0 sm:w-[220px] sm:flex-1 sm:max-w-[220px]">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={milestoneSearch}
                onChange={(event) => setMilestoneSearch(event.target.value)}
                placeholder="Search milestones..."
                className="h-9 pl-8"
              />
            </div>
            <MultiSelect
              options={MILESTONE_KINDS.map((kind) => ({ value: kind.value, label: kind.label }))}
              selected={milestoneKindFilters}
              onChange={setMilestoneKindFilters}
              placeholder="All kinds"
              searchPlaceholder="Search kinds..."
              className="w-full sm:w-36"
            />
            <MultiSelect
              options={MILESTONE_STATUSES.map((status) => ({ value: status.value, label: status.label }))}
              selected={milestoneStatusFilters}
              onChange={setMilestoneStatusFilters}
              placeholder="All statuses"
              searchPlaceholder="Search statuses..."
              className="w-full sm:w-36"
            />
          </div>
          {filteredMilestones.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">
              {milestones.length === 0
                ? 'No milestones yet. Create one to group tasks into a cycle, phase or release.'
                : 'No milestones match these filters.'}
            </p>
          ) : (
            filteredMilestones.map((milestone) => {
              const milestoneTasks = tasks.filter((task) => task.milestone_id === milestone.id);
              const milestoneProgress = getMilestoneProgress(milestoneTasks, profile?.role);
              const done = milestoneProgress.done;
              const pct = milestoneProgress.percent;
              const dateRange =
                milestone.start_date && milestone.due_date
                  ? `${formatDate(milestone.start_date)} → ${formatDate(milestone.due_date)}`
                  : milestone.due_date
                    ? `Due ${formatDate(milestone.due_date)}`
                    : milestone.start_date
                      ? `Starts ${formatDate(milestone.start_date)}`
                      : null;
              return (
                <div
                  key={milestone.id}
                  className="relative w-full rounded-lg border border-border/60 p-3 text-left transition-colors hover:border-primary/50 hover:bg-primary/5"
                >
                  <Link
                    href={`/app/projects/${projectSlug}/workstreams/${workstream.slug}/milestones/${milestone.slug}`}
                    className="absolute inset-0 z-0 rounded-lg"
                    aria-label={`Open ${milestone.name}`}
                  />
                  <div className="pointer-events-none relative z-10 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:gap-2">
                      <p className="min-w-0 truncate text-sm font-medium">{milestone.name}</p>
                      <Badge variant="secondary" className="shrink-0 text-[10px]">
                        {MILESTONE_KINDS.find((kind) => kind.value === milestone.kind)?.label ?? milestone.kind}
                      </Badge>
                      <Badge variant="outline" className="shrink-0 text-[10px]">
                        {MILESTONE_STATUSES.find((status) => status.value === milestone.status)?.label ?? milestone.status}
                      </Badge>
                      {dateRange && (
                        <span className="hidden text-[11px] text-muted-foreground sm:inline">
                          {dateRange}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-[11px] tabular-nums text-muted-foreground sm:inline">
                        {done}/{milestoneTasks.length} {milestoneProgress.cardLabel} · {pct}%
                      </span>
                      {canManageMilestones && (
                        <div className="pointer-events-auto">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="-mr-1 -mt-0.5 h-7 w-7 shrink-0 sm:mt-0" aria-label={`Actions for ${milestone.name}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openMilestoneEdit(milestone)}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit milestone
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setMilestoneArchiveTarget(milestone)}>
                                <Archive className="mr-2 h-4 w-4" />
                                Archive milestone
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="pointer-events-none relative z-10 mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground sm:hidden">
                    <span>{dateRange ?? 'No dates set'}</span>
                    <span className="ml-auto shrink-0 tabular-nums">
                      {done}/{milestoneTasks.length} {milestoneProgress.cardLabel} · {pct}%
                    </span>
                  </div>
                  <Progress value={pct} className="pointer-events-none relative z-10 mt-2 h-1.5" />
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      <ProjectTaskList
        projectId={project.id}
        scopeWorkstreamId={workstream.id}
        remote
        projectSlug={projectSlug}
        workstreams={[workstream]}
        assigneeOptions={taskAssigneeOptions}
        title="Tasks"
        statusOptions={getTaskStatusesForWorkstream(workstream.kind_key)}
        statusLabelFor={(task) => getTaskStatusLabelForWorkstream(task.status, workstream.kind_key)}
        emptyTitle="No tasks in this workstream"
        emptyDescription="Tasks assigned to this workstream appear here."
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Users className="h-4 w-4" />
            Members ({members.length})
          </CardTitle>
          {canManageMembers && (
            <Button size="sm" variant="outline" onClick={openMemberDialog}>
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Add member
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-1">
          {members.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">No one assigned to this workstream yet.</p>
          ) : (
            members.map((member) => (
              <div
                key={member.id}
                className="flex flex-col gap-2 rounded-md px-2 py-2 hover:bg-accent/40 sm:flex-row sm:items-center sm:gap-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <UserAvatar profile={member.profile} className="h-7 w-7 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{member.profile?.full_name ?? member.profile?.email ?? 'User'}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{member.profile?.email}</p>
                  </div>
                </div>
                {canManageMembers ? (
                  <div className="flex items-center gap-1">
                    <Select value={member.role} onValueChange={(value) => changeMemberRole(member.id, value)}>
                      <SelectTrigger className="h-8 w-full text-xs sm:w-32"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(memberRoles.some((role) => role.value === member.role)
                          ? memberRoles
                          : [...memberRoles, { value: member.role, label: getRoleLabel(member.role) }]
                        ).map((role) => (
                          <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                      onClick={() => setMemberRemoveTarget(member)}
                      aria-label={`Remove ${member.profile?.full_name ?? member.profile?.email ?? 'member'}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline" className="self-start text-[10px] sm:self-auto">{getRoleLabel(member.role)}</Badge>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog open={workstreamEditOpen} onOpenChange={setWorkstreamEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit workstream</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="ws-name">Name *</Label>
              <Input
                id="ws-name"
                value={editWorkstreamName}
                onChange={(event) => setEditWorkstreamName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ws-description">Description</Label>
              <Textarea
                id="ws-description"
                value={editWorkstreamDescription}
                onChange={(event) => setEditWorkstreamDescription(event.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label>Owner</Label>
              <Select value={editWorkstreamOwnerId} onValueChange={setEditWorkstreamOwnerId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {ownerOptions.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {userLabel(person)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                The owner is accountable for this workstream.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={editWorkstreamStatus} onValueChange={setEditWorkstreamStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(workstreamStatuses.some((status) => status.value === editWorkstreamStatus)
                      ? workstreamStatuses
                      : [...workstreamStatuses, getWorkstreamStatusMeta(editWorkstreamStatus)]
                    ).map((status) => (
                      <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Start date</Label>
                <DatePicker value={editWorkstreamStart} onChange={setEditWorkstreamStart} placeholder="No start date" />
              </div>
              <div className="space-y-2">
                <Label>Due date</Label>
                <DatePicker value={editWorkstreamDue} onChange={setEditWorkstreamDue} placeholder="No due date" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={saveWorkstreamEdit} disabled={workstreamSaving || !editWorkstreamName.trim()}>
              {workstreamSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!milestoneArchiveTarget}
        onOpenChange={(open) => { if (!open) setMilestoneArchiveTarget(null); }}
        title="Archive Milestone"
        description={`Archive "${milestoneArchiveTarget?.name ?? ''}"? It will be hidden from the workstream. Tasks stay in the database.`}
        confirmText={milestoneArchiveTarget?.name ?? ''}
        onConfirm={archiveMilestone}
        loading={milestoneArchiveSaving}
      />

      <ConfirmDeleteDialog
        open={!!memberRemoveTarget}
        onOpenChange={(open) => { if (!open) setMemberRemoveTarget(null); }}
        title="Remove Workstream Member"
        description={`Remove "${memberRemoveTarget?.profile?.full_name ?? memberRemoveTarget?.profile?.email ?? 'this member'}" from this workstream?`}
        confirmText={memberRemoveTarget?.profile?.full_name ?? memberRemoveTarget?.profile?.email ?? 'Remove'}
        onConfirm={removeMember}
        loading={memberRemoveSaving}
      />

      <Dialog
        open={milestoneDialogOpen}
        onOpenChange={(open) => {
          setMilestoneDialogOpen(open);
          if (!open) resetMilestoneDialog();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{milestoneEditTarget ? 'Edit milestone' : 'Add milestone'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="milestone-name">Name *</Label>
              <Input
                id="milestone-name"
                value={milestoneName}
                onChange={(event) => setMilestoneName(event.target.value)}
                placeholder="e.g. Phase 1, v1.2, Q1 cycle"
                autoFocus
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Kind</Label>
                <Select value={milestoneKind} onValueChange={(value) => setMilestoneKind(value as MilestoneKind)}>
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
                <Select value={milestoneStatus} onValueChange={(value) => setMilestoneStatus(value as MilestoneStatus)}>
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
                <DatePicker value={milestoneStart} onChange={setMilestoneStart} placeholder="No start date" />
              </div>
              <div className="space-y-2">
                <Label>Due date</Label>
                <DatePicker value={milestoneDue} onChange={setMilestoneDue} placeholder="No due date" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={saveMilestone} disabled={milestoneSaving || !milestoneName.trim()}>
              {milestoneSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {milestoneEditTarget ? 'Save changes' : 'Create milestone'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={memberDialogOpen} onOpenChange={setMemberDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add workstream member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>User</Label>
              <Select value={newMemberId || 'none'} onValueChange={(value) => setNewMemberId(value === 'none' ? '' : value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Select a user</SelectItem>
                  {profiles
                    .filter((person) => !members.some((member) => member.user_id === person.id))
                    .map((person) => (
                      <SelectItem key={person.id} value={person.id}>{userLabel(person)}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={newMemberRole} onValueChange={setNewMemberRole}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {memberRoles.map((role) => (
                    <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={addMember} disabled={memberSaving}>
              {memberSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
