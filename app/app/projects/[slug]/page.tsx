'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FolderKanban,
  Plus,
  Users,
  Layers3,
  Calendar,
  Trash2,
  Settings,
  Loader2,
  BookOpen,
  Lock,
  Send,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { ProjectTaskList } from '@/components/shared/project-task-list';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import {
  getProjectKindLabel,
  getProjectStatusMeta,
  getTaskStatusLabelForWorkstream,
  getWorkflowTemplateForKind,
  loadTrackerConfig,
} from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import type { Project, ProjectMember, Profile, Task, Team, Workstream } from '@/lib/types';

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workstreamOwners, setWorkstreamOwners] = useState<Record<string, Profile>>({});
  const [kindLabel, setKindLabel] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamRole, setTeamRole] = useState<string | null>(null);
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

  const globalAdmin = isGlobalAdmin(profile);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [accessRequest, setAccessRequest] = useState<{ status: string } | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const canManage =
    globalAdmin || myRole === 'project_admin' || teamRole === 'team_admin' || project?.owner_id === user?.id;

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

    const [membersRes, workstreamsRes, teamAccess, teamRes, tasksRes] = await Promise.all([
      platform
        .from('project_members')
        .select('*, profile:profiles(*)')
        .eq('project_id', pid)
        .order('created_at', { ascending: true }),
      platform.from('workstreams').select('*').eq('project_id', pid).order('position', { ascending: true }),
      loadTeamAccess(user.id),
      isGlobalAdmin(profile)
        ? platform.from('teams').select('*').order('name', { ascending: true })
        : Promise.resolve({ data: [] as Team[] }),
      platform
        .from('tasks')
        .select('*, assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)')
        .eq('project_id', pid)
        .is('deleted_at', null)
        .is('archived_at', null)
        .order('updated_at', { ascending: false }),
    ]);

    const visibleStreams = ((workstreamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at);
    const visibleStreamIds = new Set(visibleStreams.map((stream) => stream.id));
    setWorkstreams(visibleStreams);
    setTasks(
      ((tasksRes.data as Task[]) ?? []).filter(
        (task) => !task.workstream_id || visibleStreamIds.has(task.workstream_id)
      )
    );
    const ownerIds = [...new Set(visibleStreams.map((stream) => stream.owner_id).filter(Boolean))] as string[];
    if (ownerIds.length) {
      const { data: ownerData } = await platform.from('profiles').select('*').in('id', ownerIds);
      setWorkstreamOwners(
        Object.fromEntries(((ownerData as Profile[]) ?? []).map((person) => [person.id, person]))
      );
    } else {
      setWorkstreamOwners({});
    }
    setMembers((membersRes.data as unknown as ProjectMember[]) ?? []);

    const myMembership = (membersRes.data as unknown as ProjectMember[])?.find((m: any) => m.user_id === user.id);
    setMyRole(myMembership?.role ?? null);
    const myTeamRole = projectRow.team_id ? teamAccess.roles.get(projectRow.team_id) ?? null : null;
    setTeamRole(myTeamRole);

    if (isGlobalAdmin(profile)) {
      setTeams((teamRes.data as Team[]) ?? []);
    }

    const hasAccessNow =
      isGlobalAdmin(profile) ||
      !!myMembership ||
      myTeamRole === 'team_admin' ||
      myTeamRole === 'owner' ||
      projectRow.owner_id === user.id;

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
  }, [user, profile, projectSlug]);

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
    if (globalAdmin) {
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
  const hasAccess =
    globalAdmin ||
    myRole !== null ||
    teamRole === 'team_admin' ||
    teamRole === 'owner' ||
    project.owner_id === user?.id;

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
      <div className="flex flex-wrap items-start gap-2 animate-fade-in-up sm:items-center sm:gap-3">
        <BackButton fallbackHref={project.team?.slug ? `/app/teams/${project.team.slug}` : '/app/teams'} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderKanban className="h-[18px] w-[18px]" />
            </div>
            <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">{project.name}</h1>
            <Badge
              variant="outline"
              className={`text-xs bg-${statusMeta.color}-500/10 text-${statusMeta.color}-600 dark:text-${statusMeta.color}-400 border-${statusMeta.color}-500/20`}
            >
              {statusMeta.label}
            </Badge>
            {project.kind_key && (
              <Badge variant="outline" className="hidden text-xs sm:inline-flex">{kindLabel || getProjectKindLabel(project.kind_key)}</Badge>
            )}
            {project.team?.name && (
              <Badge variant="secondary" className="hidden text-xs sm:inline-flex">{project.team.name}</Badge>
            )}
          </div>
          {project.client_name && (
            <p className="mt-1 truncate text-sm text-muted-foreground">Client: {project.client_name}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" className="px-2.5 sm:px-3" asChild>
            <Link href={`/app/projects/${projectSlug}/docs`}>
              <BookOpen className="h-4 w-4 sm:mr-2" />
              <span className="hidden sm:inline">Docs</span>
            </Link>
          </Button>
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
                  {globalAdmin ? (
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
                {globalAdmin && (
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
                {canManage && (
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

      {/* Workstreams */}
      <div className="space-y-4 animate-fade-in-up stagger-1">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Workstreams ({workstreams.length})</h3>
          <Button size="sm" variant="outline" asChild>
            <Link href={`/app/projects/${projectSlug}/workstreams`}>
              <Plus className="h-4 w-4 mr-2" />
              {canManage ? 'New Workstream' : 'View Workstreams'}
            </Link>
          </Button>
        </div>
        {workstreams.length === 0 ? (
          <Card>
            <CardContent className="py-6">
              <EmptyState
                icon={Layers3}
                title="No workstreams yet"
                description="Workstreams organize tasks, docs and assets by area of work."
                action={
                  canManage ? (
                    <Button size="sm" asChild>
                      <Link href={`/app/projects/${projectSlug}/workstreams`}>New Workstream</Link>
                    </Button>
                  ) : undefined
                }
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {workstreams.map((stream) => {
              const owner = workstreamOwners[stream.owner_id ?? ''];
              return (
                <Link key={stream.id} href={`/app/projects/${projectSlug}/workstreams/${stream.slug}`}>
                  <Card className="card-hover cursor-pointer group">
                    <CardContent className="flex items-center gap-3 p-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary transition-transform duration-200 group-hover:scale-110">
                        <Layers3 className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="truncate font-medium text-sm">{stream.name}</h4>
                        <p className="text-xs text-muted-foreground">
                          {stream.kind_key.replace(/_/g, ' ')}
                          {owner ? ` · ${owner.full_name ?? owner.email}` : ''}
                          {stream.due_date ? ` · Due ${formatDate(stream.due_date)}` : ''}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <div className="animate-fade-in-up stagger-1">
        <ProjectTaskList
          tasks={tasks}
          workstreams={workstreams}
          title="All Tasks"
          showWorkstreamFilter
          showWorkstreamBadge
          statusLabelFor={(task) =>
            getTaskStatusLabelForWorkstream(task.status, workstreamKindById.get(task.workstream_id ?? ''))
          }
          emptyTitle="No tasks yet"
          emptyDescription="Tasks created in this project appear here, including tasks outside workstreams."
        />
      </div>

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
