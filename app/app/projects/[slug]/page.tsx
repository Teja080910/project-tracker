'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FolderKanban,
  Users,
  Layers3,
  Calendar,
  Trash2,
  Settings,
  Loader2,
  Lock,
  Send,
  Plus,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { BackButton } from '@/components/shared/back-button';
import { DatePicker } from '@/components/shared/date-picker';
import { MultiSelect } from '@/components/shared/multi-select';
import { ProjectTaskList } from '@/components/shared/project-task-list';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import {
  TASK_PRIORITIES,
  TASK_TYPES,
  getProjectKindLabel,
  getProjectStatusMeta,
  getTaskStatusLabelForWorkstream,
  getWorkflowTemplateForKind,
  getWorkstreamKindLabel,
  loadTrackerConfig,
} from '@/lib/constants';
import { formatDate, userUrlHandle } from '@/lib/utils';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type { Milestone, Project, ProjectDoc, ProjectMember, Task, Team, Workstream } from '@/lib/types';

const WORKSTREAM_KIND_KEYS = ['general', 'development', 'deployment', 'marketing', 'finance', 'operations'];

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [projectDocs, setProjectDocs] = useState<ProjectDoc[]>([]);
  const [taskListVersion, setTaskListVersion] = useState(0);
  const [kindLabel, setKindLabel] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editTeamId, setEditTeamId] = useState('');
  const [editKindKey, setEditKindKey] = useState('software');
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deleteProjectLoading, setDeleteProjectLoading] = useState(false);

  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskWorkstreamId, setTaskWorkstreamId] = useState('none');
  const [taskMilestoneId, setTaskMilestoneId] = useState('none');
  const [taskType, setTaskType] = useState<Task['type']>('task');
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('medium');
  const [taskAssignee, setTaskAssignee] = useState('none');
  const [taskCcIds, setTaskCcIds] = useState<string[]>([]);
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskDocIds, setTaskDocIds] = useState<string[]>([]);
  const [taskSaving, setTaskSaving] = useState(false);
  const [newWorkstreamOpen, setNewWorkstreamOpen] = useState(false);
  const [newWorkstreamName, setNewWorkstreamName] = useState('');
  const [newWorkstreamKind, setNewWorkstreamKind] = useState('general');
  const [newWorkstreamSaving, setNewWorkstreamSaving] = useState(false);
  const [newMilestoneOpen, setNewMilestoneOpen] = useState(false);
  const [newMilestoneName, setNewMilestoneName] = useState('');
  const [newMilestoneSaving, setNewMilestoneSaving] = useState(false);

  const { can: canPlatform } = usePermissions({ scope: 'platform' });
  const { can } = usePermissions(project ? { scope: 'project', id: project.id } : null);
  const canManageAllProjects = canPlatform('platform.projects.manage_all');
  const canManage = can('project.update');
  const canDeleteProject = can('project.delete');
  const canCreateTask = can('task.create');
  const [hasAccess, setHasAccess] = useState(false);
  const [accessRequest, setAccessRequest] = useState<{ status: string } | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);

  const fetchProject = useCallback(async () => {
    if (!user) return;

    const { data: projectData } = await platform
      .from('projects')
      .select('*, team:teams(*)')
      .eq('slug', projectSlug)
      .maybeSingle();
    const projectRow = projectData as Project | null;
    setProject(projectRow);
    if (!projectRow) {
      setLoading(false);
      return;
    }
    const pid = projectRow.id;

    const [membersRes, workstreamsRes, milestonesRes, docsRes, teamRes, permissionRes] = await Promise.all([
      platform
        .from('project_members')
        .select('*, profile:profiles(*)')
        .eq('project_id', pid)
        .order('created_at', { ascending: true }),
      platform.from('workstreams').select('*').eq('project_id', pid).order('position', { ascending: true }),
      platform
        .from('milestones')
        .select('*')
        .eq('project_id', pid)
        .is('archived_at', null)
        .order('position', { ascending: true }),
      platform
        .from('project_docs')
        .select('*')
        .eq('project_id', pid)
        .is('archived_at', null)
        .order('title', { ascending: true }),
      canManageAllProjects
        ? platform.from('teams').select('*').order('name', { ascending: true })
        : Promise.resolve({ data: [] as Team[] }),
      platform.permissions.forScope({ scope: 'project', id: pid }),
    ]);

    const visibleStreams = ((workstreamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at);
    setWorkstreams(visibleStreams);
    setMilestones((milestonesRes.data as Milestone[]) ?? []);
    setProjectDocs((docsRes.data as ProjectDoc[]) ?? []);
    setMembers((membersRes.data as unknown as ProjectMember[]) ?? []);

    if (canManageAllProjects) {
      setTeams((teamRes.data as Team[]) ?? []);
    }

    const hasAccessNow = (permissionRes.data ?? []).includes('project.view');
    setHasAccess(hasAccessNow);

    if (!hasAccessNow) {
      const { data: requestRow } = await platform
        .from('project_access_requests')
        .select('status')
        .eq('project_id', pid)
        .eq('user_id', user.id)
        .maybeSingle();
      setAccessRequest((requestRow as { status: string } | null) ?? null);
    }

    setLoading(false);
  }, [user, profile, projectSlug, canManageAllProjects]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  useEffect(() => {
    void loadTrackerConfig().then(() => setKindLabel(getProjectKindLabel(project?.kind_key)));
  }, [project?.kind_key]);

  const requestAccess = async () => {
    if (!project || !user) return;
    setRequestLoading(true);
    const { error } = await platform.from('project_access_requests').insert({
      project_id: project.id,
      user_id: user.id,
    });
    setRequestLoading(false);
    if (error && !/duplicate|conflict|unique/i.test(error.message)) {
      toast.error(error.message);
      return;
    }
    setAccessRequest({ status: 'pending' });
    toast.success('Access request sent to the team admin');

    // Best-effort notification to the team admins and owner.
    try {
      const recipients = new Set<string>();
      if (project.team_id) {
        const [{ data: teamAdmins }, { data: teamRow }] = await Promise.all([
          platform.from('team_members').select('user_id, role').eq('team_id', project.team_id),
          platform.from('teams').select('owner_id').eq('id', project.team_id).maybeSingle(),
        ]);
        for (const row of (teamAdmins ?? []) as Array<{ user_id: string; role: string }>) {
          if (row.role === 'team_admin') recipients.add(row.user_id);
        }
        const ownerId = (teamRow as { owner_id?: string } | null)?.owner_id;
        if (ownerId) recipients.add(ownerId);
      }
      recipients.delete(user.id);
      if (recipients.size) {
        const ids = [...recipients];
        const { data: people } = await platform
          .from('profiles')
          .select('id, email, full_name')
          .in('id', ids);
        for (const id of ids) {
          await platform.from('notifications').insert({
            user_id: id,
            actor_id: user.id,
            project_id: project.id,
            type: 'access_request',
            title: `Access request for ${project.name}`,
            body: `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access`,
            link: `/app/projects/${project.slug}`,
          });
        }
        for (const person of (people ?? []) as Array<{ id: string; email: string }>) {
          sendNotificationEmail(
            person.email,
            `Access request for ${project.name}`,
            `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access to ${project.name}`,
            `${window.location.origin}/app/projects/${project.slug}`
          );
          sendPushToUser(
            person.id,
            `Access request for ${project.name}`,
            `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access`,
            `/app/projects/${project.slug}`
          );
        }
      }
    } catch {
      // The request is saved; notifications are best-effort.
    }
  };

  const deleteProject = async () => {
    const { error } = await platform.from('projects').delete().eq('id', project?.id);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Project deleted');
      router.push(project?.team?.slug ? `/app/teams/${project.team.slug}` : '/app/teams');
    }
  };

  const confirmDeleteProject = async () => {
    setDeleteProjectLoading(true);
    await deleteProject();
    setDeleteProjectLoading(false);
    setDeleteProjectOpen(false);
  };

  const saveProject = async () => {
    if (!editName.trim()) {
      toast.error('Project name is required');
      return;
    }
    setSaving(true);
    const patch: Record<string, unknown> = {
      name: editName.trim(),
      description: editDescription.trim() || null,
      client_name: editClientName.trim() || null,
    };
    if (canManageAllProjects) {
      patch.team_id = editTeamId || null;
      patch.kind_key = editKindKey;
      patch.workflow_template_id = getWorkflowTemplateForKind(editKindKey)?.id ?? null;
    }
    const { error } = await platform
      .from('projects')
      .update(patch)
      .eq('id', project?.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
    } else {
      await fetchProject();
      setSettingsOpen(false);
      toast.success('Project updated');
    }
  };

  const openTaskDialog = () => {
    setTaskTitle('');
    setTaskWorkstreamId('none');
    setTaskMilestoneId('none');
    setTaskType('task');
    setTaskPriority('medium');
    setTaskAssignee('none');
    setTaskCcIds([]);
    setTaskDueDate('');
    setTaskDocIds([]);
    setNewWorkstreamOpen(false);
    setNewWorkstreamName('');
    setNewWorkstreamKind(
      project?.kind_key === 'marketing'
        ? 'marketing'
        : project?.kind_key === 'software'
          ? 'development'
          : 'general'
    );
    setNewMilestoneOpen(false);
    setNewMilestoneName('');
    setTaskDialogOpen(true);
  };

  const createTask = async () => {
    if (!project || !user) return;
    if (!taskTitle.trim()) {
      toast.error('Title is required');
      return;
    }
    if (taskWorkstreamId === 'none') {
      toast.error('Workstream is required');
      return;
    }
    if (taskMilestoneId === 'none') {
      toast.error('Milestone is required');
      return;
    }
    if (taskAssignee === 'none') {
      toast.error('Owner is required');
      return;
    }
    setTaskSaving(true);
    const { data, error } = await platform
      .from('tasks')
      .insert({
        project_id: project.id,
        workstream_id: taskWorkstreamId === 'none' ? null : taskWorkstreamId,
        milestone_id: taskMilestoneId === 'none' ? null : taskMilestoneId,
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
    if (error || !data) {
      setTaskSaving(false);
      toast.error(error?.message ?? 'Could not create task');
      return;
    }
    const created = data as Task;
    if (taskDocIds.length) {
      const results = await Promise.all(
        taskDocIds.map((docId) =>
          platform.from('task_docs').insert({ task_id: created.id, doc_id: docId })
        )
      );
      if (results.some((result) => result.error)) {
        toast.error('Task created, but some documents could not be linked');
      }
    }
    if (taskCcIds.length) {
      const results = await Promise.all(
        taskCcIds.map((userId) =>
          platform.from('task_cc').insert({ task_id: created.id, user_id: userId })
        )
      );
      if (results.some((result) => result.error)) {
        toast.error('Task created, but some CC recipients could not be added');
      }
      try {
        const projectSuffix = project.name ? ` · ${project.name}` : '';
        for (const userId of taskCcIds) {
          if (userId === user.id) continue;
          const person = taskAssignees.find((entry) => entry.id === userId);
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
          if (person) {
            sendNotificationEmail(
              person.email,
              title,
              created.title,
              `${window.location.origin}/app/tasks/${created.number}`
            );
          }
          sendPushToUser(userId, title, created.title, `/app/tasks/${created.number}`);
        }
      } catch {
        // Task and CC list are saved; notifications are best-effort.
      }
    }
    setTaskSaving(false);
    setTaskDialogOpen(false);
    setTaskListVersion((version) => version + 1);
    toast.success('Task created');
  };

  const createInlineWorkstream = async () => {
    if (!project || !newWorkstreamName.trim()) {
      toast.error('Workstream name is required');
      return;
    }
    setNewWorkstreamSaving(true);
    const config = await loadTrackerConfig();
    const slug = `${newWorkstreamName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stream'}-${Date.now().toString(36).slice(-4)}`;
    const { data, error } = await platform
      .from('workstreams')
      .insert({
        project_id: project.id,
        parent_id: null,
        kind_key: newWorkstreamKind,
        name: newWorkstreamName.trim(),
        slug,
        description: null,
        owner_id: null,
        status: 'planned',
        workflow_template_id:
          config.workflowTemplates.find(
            (template) =>
              template.applies_to === 'workstream' &&
              (template.project_kind_key === project.kind_key || !template.project_kind_key)
          )?.id ?? null,
        start_date: null,
        due_date: null,
        position: workstreams.length,
      })
      .select()
      .single();
    setNewWorkstreamSaving(false);
    if (error || !data) {
      toast.error(error?.message ?? 'Could not create workstream');
      return;
    }
    const created = data as Workstream;
    setWorkstreams((prev) => [...prev, created]);
    setTaskWorkstreamId(created.id);
    setTaskMilestoneId('none');
    setNewWorkstreamOpen(false);
    setNewWorkstreamName('');
    toast.success('Workstream created');
  };

  const createInlineMilestone = async () => {
    if (!project || taskWorkstreamId === 'none' || !newMilestoneName.trim()) {
      toast.error('Select a workstream and enter a milestone name');
      return;
    }
    setNewMilestoneSaving(true);
    const position = milestones.filter(
      (milestone) => milestone.workstream_id === taskWorkstreamId
    ).length;
    const { data, error } = await platform
      .from('milestones')
      .insert({
        project_id: project.id,
        workstream_id: taskWorkstreamId,
        name: newMilestoneName.trim(),
        kind: 'milestone',
        status: 'planned',
        start_date: null,
        due_date: null,
        position,
      })
      .select()
      .single();
    setNewMilestoneSaving(false);
    if (error || !data) {
      toast.error(error?.message ?? 'Could not create milestone');
      return;
    }
    const created = data as Milestone;
    setMilestones((prev) => [...prev, created]);
    setTaskMilestoneId(created.id);
    setNewMilestoneOpen(false);
    setNewMilestoneName('');
    toast.success('Milestone created');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Project not found or you don&apos;t have access.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  const statusMeta = getProjectStatusMeta(project.status);
  const workstreamKindById = new Map(workstreams.map((stream) => [stream.id, stream.kind_key]));
  const taskMilestoneOptions = milestones.filter(
    (milestone) => taskWorkstreamId !== 'none' && milestone.workstream_id === taskWorkstreamId
  );
  const memberAssignees = members
    .map((member) => member.profile)
    .filter((person): person is NonNullable<ProjectMember['profile']> => !!person);
  const taskAssignees =
    profile && !memberAssignees.some((person) => person.id === profile.id)
      ? [...memberAssignees, profile]
      : memberAssignees;
  const taskAssigneeOptions = taskAssignees.map((person) => ({
    value: person.id,
    label: person.full_name ?? person.email,
    urlValue: userUrlHandle(person),
  }));
  const canSubmitTask =
    !!taskTitle.trim() &&
    taskWorkstreamId !== 'none' &&
    taskMilestoneId !== 'none' &&
    taskAssignee !== 'none';
  if (!hasAccess) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start gap-2 animate-fade-in-up sm:items-center sm:gap-3">
          <BackButton fallbackHref={project.team?.slug ? `/app/teams/${project.team.slug}` : '/app/teams'} />
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderKanban className="h-[18px] w-[18px]" />
            </div>
            <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">{project.name}</h1>
            <Badge variant="outline" className="text-xs">{statusMeta.label}</Badge>
          </div>
        </div>
        <Card className="animate-fade-in-up">
          <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">You don&apos;t have access to this project</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                {accessRequest?.status === 'pending'
                  ? 'Your access request is pending approval from a team admin.'
                  : 'You can see this project because you are in its team, but you need a project role to open it.'}
              </p>
            </div>
            {accessRequest?.status === 'pending' ? (
              <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                Request pending
              </Badge>
            ) : (
              <Button onClick={requestAccess} disabled={requestLoading}>
                {requestLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                Request access
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 animate-fade-in-up">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {project.kind_key && (
            <Badge variant="outline" className="text-xs">{kindLabel || getProjectKindLabel(project.kind_key)}</Badge>
          )}
          {project.team?.name && project.team.slug && (
            <Link
              href={`/app/teams/${project.team.slug}`}
              className="hidden shrink-0 sm:inline-flex"
              aria-label={`Open team ${project.team.name}`}
            >
              <Badge variant="secondary" className="text-xs transition-colors hover:bg-secondary/80">
                {project.team.name}
              </Badge>
            </Link>
          )}
          {project.client_name && (
            <span className="truncate text-sm text-muted-foreground">Client: {project.client_name}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canManage && (
            <Dialog open={settingsOpen} onOpenChange={(open) => {
              setSettingsOpen(open);
              if (open) {
                setEditName(project.name);
                setEditDescription(project.description ?? '');
                setEditClientName(project.client_name ?? '');
                setEditTeamId(project.team_id ?? '');
                setEditKindKey(project.kind_key ?? 'software');
              }
            }}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="px-2.5 sm:px-3">
                  <Settings className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Settings</span>
                </Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Project Settings</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Name</label>
                  <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Description</label>
                  <Textarea
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    rows={4}
                    placeholder="Brief description of the project..."
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Client Name</label>
                  <Input value={editClientName} onChange={(e) => setEditClientName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Team</label>
                  {canManageAllProjects ? (
                    <Select value={editTeamId || 'none'} onValueChange={(value) => setEditTeamId(value === 'none' ? '' : value)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No team</SelectItem>
                        {teams.map((team) => (
                          <SelectItem key={team.id} value={team.id}>{team.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground flex items-center h-9">
                      {project.team?.name ?? 'No team'}
                    </p>
                  )}
                </div>
                {canManageAllProjects && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Project Type</label>
                    <Select value={editKindKey} onValueChange={setEditKindKey}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="software">Software</SelectItem>
                        <SelectItem value="marketing">Marketing</SelectItem>
                        <SelectItem value="general">General</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Changing the type also switches the task workflow template.
                    </p>
                  </div>
                )}
                <div className="space-y-2">
                  <label className="text-sm font-medium">Status</label>
                  <Select
                    value={project.status}
                    onValueChange={async (v) => {
                      await platform.from('projects').update({ status: v }).eq('id', project?.id);
                      await fetchProject();
                      toast.success('Project updated');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button onClick={saveProject} disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Save Changes
                  </Button>
                </div>
                {canDeleteProject && (
                  <div className="pt-4 border-t">
                    <Button variant="destructive" size="sm" onClick={() => setDeleteProjectOpen(true)}>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete Project
                    </Button>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        )}
        </div>
      </div>

      {project.description && (
        <p className="text-sm text-muted-foreground break-words whitespace-pre-wrap">{project.description}</p>
      )}

      <div className="grid sm:grid-cols-3 gap-4 animate-fade-in-up stagger-1">
        <Card className="card-hover group">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-500 transition-transform duration-200 group-hover:scale-110">
                <Calendar className="h-3.5 w-3.5" />
              </div>
              <span className="text-xs">Created</span>
            </div>
            <p className="text-sm font-medium mt-1">{formatDate(project.created_at)}</p>
          </CardContent>
        </Card>
        <Link href={`/app/projects/${projectSlug}/workstreams`} className="block">
          <Card className="card-hover group h-full">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 transition-transform duration-200 group-hover:scale-110">
                  <Layers3 className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs">Workstreams</span>
              </div>
              <p className="text-sm font-medium mt-1">{workstreams.length}</p>
            </CardContent>
          </Card>
        </Link>
        <Link href={`/app/projects/${projectSlug}/members`} className="block">
          <Card className="card-hover group h-full">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-green-500/10 text-green-500 transition-transform duration-200 group-hover:scale-110">
                  <Users className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs">Members</span>
              </div>
              <p className="text-sm font-medium mt-1">{members.length}</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      <div className="animate-fade-in-up stagger-1">
        <ProjectTaskList
          projectId={project.id}
          remote
          refreshKey={taskListVersion}
          workstreams={workstreams}
          assigneeOptions={taskAssigneeOptions}
          projectSlug={projectSlug}
          title="All Tasks"
          showWorkstreamFilter
          showWorkstreamBadge
          statusLabelFor={(task) =>
            getTaskStatusLabelForWorkstream(task.status, workstreamKindById.get(task.workstream_id ?? ''))
          }
          emptyTitle="No tasks yet"
          emptyDescription="Tasks created in this project appear here, including tasks outside workstreams."
          action={
            canCreateTask ? (
              <Button size="sm" onClick={openTaskDialog}>
                <Plus className="h-4 w-4 mr-1.5" />
                New Task
              </Button>
            ) : undefined
          }
        />
      </div>

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="Task title"
                autoFocus
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Workstream *</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => setNewWorkstreamOpen((open) => !open)}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    New
                  </Button>
                </div>
                <Select
                  value={taskWorkstreamId}
                  onValueChange={(value) => {
                    setTaskWorkstreamId(value);
                    setTaskMilestoneId('none');
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No workstream</SelectItem>
                    {workstreams.map((stream) => (
                      <SelectItem key={stream.id} value={stream.id}>{stream.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {newWorkstreamOpen && (
                  <div className="space-y-2 rounded-md border border-border/70 p-2">
                    <Input
                      value={newWorkstreamName}
                      onChange={(event) => setNewWorkstreamName(event.target.value)}
                      placeholder="New workstream name"
                      className="h-8"
                      autoFocus
                    />
                    <Select value={newWorkstreamKind} onValueChange={setNewWorkstreamKind}>
                      <SelectTrigger className="h-8 w-full text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKSTREAM_KIND_KEYS.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {getWorkstreamKindLabel(kind)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        onClick={() => {
                          setNewWorkstreamOpen(false);
                          setNewWorkstreamName('');
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8"
                        onClick={createInlineWorkstream}
                        disabled={newWorkstreamSaving || !newWorkstreamName.trim()}
                      >
                        {newWorkstreamSaving && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                        Create
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Milestone *</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => setNewMilestoneOpen((open) => !open)}
                    disabled={taskWorkstreamId === 'none'}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    New
                  </Button>
                </div>
                <Select
                  value={taskMilestoneId}
                  onValueChange={setTaskMilestoneId}
                  disabled={taskWorkstreamId === 'none' || taskMilestoneOptions.length === 0}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No milestone</SelectItem>
                    {taskMilestoneOptions.map((milestone) => (
                      <SelectItem key={milestone.id} value={milestone.id}>{milestone.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {newMilestoneOpen && taskWorkstreamId !== 'none' && (
                  <div className="space-y-2 rounded-md border border-border/70 p-2">
                    <Input
                      value={newMilestoneName}
                      onChange={(event) => setNewMilestoneName(event.target.value)}
                      placeholder="New milestone name"
                      className="h-8"
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-8"
                        onClick={createInlineMilestone}
                        disabled={newMilestoneSaving || !newMilestoneName.trim()}
                      >
                        {newMilestoneSaving && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                        Create
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        onClick={() => {
                          setNewMilestoneOpen(false);
                          setNewMilestoneName('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Type *</label>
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
                <label className="text-sm font-medium">Priority</label>
                <Select
                  value={taskPriority}
                  onValueChange={(value) => setTaskPriority(value as Task['priority'])}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((priority) => (
                      <SelectItem key={priority.value} value={priority.value}>{priority.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Owner *</label>
                <Select value={taskAssignee} onValueChange={setTaskAssignee}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {taskAssignees.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.full_name ?? person.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Due date</label>
                <DatePicker value={taskDueDate} onChange={setTaskDueDate} placeholder="No due date" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">CC</label>
              <MultiSelect
                options={taskAssignees.map((person) => ({
                  value: person.id,
                  label: person.full_name ?? person.email,
                }))}
                selected={taskCcIds}
                onChange={setTaskCcIds}
                placeholder="Add teammates to CC..."
                searchPlaceholder="Search members..."
                emptyText="No members found."
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Linked Docs</label>
              <MultiSelect
                options={projectDocs.map((doc) => ({ value: doc.id, label: doc.title }))}
                selected={taskDocIds}
                onChange={setTaskDocIds}
                placeholder={projectDocs.length ? 'Link documents...' : 'No project docs yet'}
                searchPlaceholder="Search documents..."
                emptyText="No documents found."
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={createTask} disabled={taskSaving || !canSubmitTask}>
              {taskSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete project confirmation */}
      <ConfirmDeleteDialog
        open={deleteProjectOpen}
        onOpenChange={setDeleteProjectOpen}
        title="Delete Project"
        description={`This will permanently delete "${project?.name}" and all its versions, tasks, comments and members. This action cannot be undone.`}
        confirmText={project?.name ?? ''}
        onConfirm={confirmDeleteProject}
        loading={deleteProjectLoading}
      />

    </div>
  );
}
