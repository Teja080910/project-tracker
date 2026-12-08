'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  FolderKanban,
  Plus,
  Users,
  Layers3,
  Calendar,
  Trash2,
  UserPlus,
  X,
  Settings,
  Check,
  Loader2,
  Search,
  Package,
  Copy,
  Upload,
  BookOpen,
  Lock,
  Send,
  ListTodo,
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
import { PriorityBadge, StatusBadge, TypeBadge } from '@/components/shared/badges';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import {
  PROJECT_ROLES,
  getProjectKindLabel,
  getProjectStatusMeta,
  getRoleLabel,
  getWorkflowTemplateForKind,
  loadTrackerConfig,
} from '@/lib/constants';
import { formatDate, formatRelativeTime, cn } from '@/lib/utils';
import { toast } from 'sonner';
import type { Project, ProjectMember, Profile, ProjectApk, Task, Team, Workstream } from '@/lib/types';

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [outsideTasks, setOutsideTasks] = useState<Task[]>([]);
  const [workstreamOwners, setWorkstreamOwners] = useState<Record<string, Profile>>({});
  const [kindLabel, setKindLabel] = useState('');
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamRole, setTeamRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('developer');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberPage, setMemberPage] = useState(1);
  const MEMBER_PAGE_SIZE = 10;
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editTeamId, setEditTeamId] = useState('');
  const [editKindKey, setEditKindKey] = useState('software');
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deleteProjectLoading, setDeleteProjectLoading] = useState(false);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<ProjectMember | null>(null);
  const [removeMemberLoading, setRemoveMemberLoading] = useState(false);

  // APK builds
  const [apks, setApks] = useState<ProjectApk[]>([]);
  const [apkUploading, setApkUploading] = useState(false);
  const apkInputRef = useRef<HTMLInputElement>(null);

  const globalAdmin = isGlobalAdmin(profile);
  const [myRole, setMyRole] = useState<string | null>(null);
  const [accessRequest, setAccessRequest] = useState<{ status: string } | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);
  const [accessRequests, setAccessRequests] = useState<
    Array<{ id: string; user_id: string; created_at: string; profile?: Profile }>
  >([]);
  const [requestActionId, setRequestActionId] = useState<string | null>(null);
  const canManage =
    globalAdmin || myRole === 'project_admin' || teamRole === 'team_admin' || project?.owner_id === user?.id;
  const canUploadApk = canManage || myRole === 'developer' || teamRole === 'developer';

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

    const [membersRes, workstreamsRes, teamAccess, teamRes, outsideTasksRes] = await Promise.all([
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
        .select('*, assignee:profiles!assignee_id(*)')
        .eq('project_id', pid)
        .is('workstream_id', null)
        .is('deleted_at', null)
        .is('archived_at', null)
        .order('updated_at', { ascending: false })
        .limit(50),
    ]);

    const visibleStreams = ((workstreamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at);
    setWorkstreams(visibleStreams);
    setOutsideTasks((outsideTasksRes.data as Task[]) ?? []);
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

    const isAdminNow =
      isGlobalAdmin(profile) ||
      myMembership?.role === 'project_admin' ||
      myTeamRole === 'team_admin' ||
      myTeamRole === 'owner' ||
      projectRow.owner_id === user.id;

    if (isAdminNow) {
      const { data: requestRows } = await platform
        .from('project_access_requests')
        .select('*')
        .eq('project_id', pid)
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      const rows = (requestRows as Array<{ id: string; user_id: string; created_at: string }>) ?? [];
      const userIds = [...new Set(rows.map((row) => row.user_id))];
      const people = new Map<string, Profile>();
      if (userIds.length) {
        const { data: profilesData } = await platform
          .from('profiles')
          .select('*')
          .in('id', userIds);
        for (const person of (profilesData as Profile[]) ?? []) people.set(person.id, person);
      }
      setAccessRequests(rows.map((row) => ({ ...row, profile: people.get(row.user_id) })));
    } else {
      setAccessRequests([]);
    }

    if (
      isGlobalAdmin(profile) ||
      myMembership?.role === 'project_admin' ||
      myTeamRole === 'team_admin' ||
      myTeamRole === 'owner' ||
      projectRow.owner_id === user.id
    ) {
      const { data: profilesData } = await platform.from('profiles').select('*').eq('disabled', false);
      setAllProfiles((profilesData as Profile[]) ?? []);
    }

    setLoading(false);
  }, [user, profile, projectSlug]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  useEffect(() => {
    void loadTrackerConfig().then(() => setKindLabel(getProjectKindLabel(project?.kind_key)));
  }, [project?.kind_key]);

  const getPublicApkUrl = (storagePath: string) =>
    platform.storage.from('apks').getPublicUrl(storagePath).data.publicUrl;

  const fetchApks = useCallback(async () => {
    if (!project) return;
    const { data } = await platform
      .from('project_apks')
      .select('*, uploader:profiles(*)')
      .eq('project_id', project.id)
      .order('created_at', { ascending: false });
    setApks((data as unknown as ProjectApk[]) ?? []);
  }, [project]);

  useEffect(() => {
    fetchApks();
  }, [fetchApks]);

  const handleApkUpload = async (file: File) => {
    if (!user || !project) return;
    setApkUploading(true);
    try {
      const { data: sessionData } = await platform.auth.getSession();
      const token = sessionData.session?.access_token;
      const form = new FormData();
      form.append('file', file);
      form.append('projectId', project.id);
      const res = await fetch('/api/apk/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: form,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Upload failed');
      toast.success('APK uploaded');
      fetchApks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setApkUploading(false);
      if (apkInputRef.current) apkInputRef.current.value = '';
    }
  };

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

  const resolveAccessRequest = async (
    request: { id: string; user_id: string; profile?: Profile },
    status: 'approved' | 'rejected'
  ) => {
    if (!project) return;
    setRequestActionId(request.id);
    const { error } = await platform
      .from('project_access_requests')
      .update({ status })
      .eq('id', request.id);
    if (error) {
      toast.error(error.message);
      setRequestActionId(null);
      return;
    }
    if (status === 'approved') {
      const { error: memberError } = await platform.from('project_members').insert({
        project_id: project.id,
        user_id: request.user_id,
        role: 'developer',
      });
      if (memberError && !/duplicate|conflict|unique/i.test(memberError.message)) {
        toast.error(memberError.message);
      }
    }
    try {
      const title =
        status === 'approved'
          ? `Access granted: ${project.name}`
          : `Access request declined: ${project.name}`;
      const body =
        status === 'approved'
          ? 'You can now open this project.'
          : 'Ask a team admin if you still need access.';
      await platform.from('notifications').insert({
        user_id: request.user_id,
        actor_id: user?.id,
        project_id: project.id,
        type: status === 'approved' ? 'access_approved' : 'access_rejected',
        title,
        body,
        link: `/app/projects/${project.slug}`,
      });
      if (request.profile?.email) {
        sendNotificationEmail(
          request.profile.email,
          title,
          body,
          `${window.location.origin}/app/projects/${project.slug}`
        );
      }
      sendPushToUser(request.user_id, title, body, `/app/projects/${project.slug}`);
    } catch {
      // best effort
    }
    setAccessRequests((prev) => prev.filter((row) => row.id !== request.id));
    setRequestActionId(null);
    if (status === 'approved') await fetchProject();
    toast.success(status === 'approved' ? 'Access granted' : 'Request rejected');
  };

  const addMember = async () => {
    if (!newMemberId) {
      toast.error('Please select a user');
      return;
    }
    const { error } = await platform
      .from('project_members')
      .insert({ project_id: project?.id, user_id: newMemberId, role: newMemberRole });
    if (error) {
      toast.error(error.message);
    } else {
      await platform.from('notifications').insert({
        user_id: newMemberId,
        actor_id: user?.id,
        project_id: project?.id,
        type: 'member_added',
        title: `You were added to ${project?.name}`,
        body: `Role: ${getRoleLabel(newMemberRole)}`,
        link: `/app/projects/${projectSlug}`,
      });
      const newMember = allProfiles.find((p: any) => p.id === newMemberId);
      if (newMember) {
        sendNotificationEmail(
          newMember.email,
          `You were added to ${project?.name}`,
          `Role: ${getRoleLabel(newMemberRole)}`,
          `${window.location.origin}/app/projects/${projectSlug}`
        );
      }
      sendPushToUser(
        newMemberId,
        `You were added to ${project?.name}`,
        `Role: ${getRoleLabel(newMemberRole)}`,
        `/app/projects/${projectSlug}`
      );
      setNewMemberId('');
      setAddMemberOpen(false);
      await fetchProject();
      toast.success('Member added');
    }
  };

  const removeMember = async (memberId: string) => {
    const { error } = await platform.from('project_members').delete().eq('id', memberId);
    if (error) {
      toast.error(error.message);
    } else {
      await fetchProject();
      toast.success('Member removed');
    }
  };

  const confirmRemoveMember = async () => {
    if (!removeMemberTarget) return;
    setRemoveMemberLoading(true);
    await removeMember(removeMemberTarget.id);
    setRemoveMemberLoading(false);
    setRemoveMemberTarget(null);
  };

  const updateMemberRole = async (memberId: string, role: string) => {
    const { error } = await platform.from('project_members').update({ role }).eq('id', memberId);
    if (error) {
      toast.error(error.message);
    } else {
      await fetchProject();
      toast.success('Role updated');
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

  const availableProfiles = allProfiles.filter(
    (p) => !members.some((m: any) => m.user_id === p.id)
  );

  const memberSearchResults = availableProfiles.filter((p: any) => {
    const q = memberSearch.toLowerCase();
    return (
      (p.full_name ?? '').toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q)
    );
  });

  const memberPageItems = memberSearchResults.slice((memberPage - 1) * MEMBER_PAGE_SIZE, memberPage * MEMBER_PAGE_SIZE);
  const memberTotalPages = Math.max(1, Math.ceil(memberSearchResults.length / MEMBER_PAGE_SIZE));
  useEffect(() => {
    if (memberPage > memberTotalPages) setMemberPage(1);
  }, [memberPage, memberTotalPages, memberSearch]);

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
              <FolderKanban className="h-4.5 w-4.5" />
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
              <FolderKanban className="h-4.5 w-4.5" />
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
        <Card className="card-hover group">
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
        <Card className="card-hover group">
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
      </div>

      {/* Access requests */}
      {canManage && accessRequests.length > 0 && (
        <Card className="animate-fade-in-up">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Lock className="h-4 w-4" />
              Access requests ({accessRequests.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {accessRequests.map((request) => (
              <div
                key={request.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-border/60 px-3 py-2"
              >
                <UserAvatar profile={request.profile} className="h-7 w-7" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {request.profile?.full_name ?? request.profile?.email ?? 'User'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatRelativeTime(request.created_at)} · Developer access
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    className="h-8"
                    onClick={() => resolveAccessRequest(request, 'approved')}
                    disabled={requestActionId === request.id}
                  >
                    {requestActionId === request.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Approve'
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => resolveAccessRequest(request, 'rejected')}
                    disabled={requestActionId === request.id}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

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

      {outsideTasks.length > 0 && (
        <div className="space-y-3 animate-fade-in-up stagger-1">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <ListTodo className="h-4 w-4" />
            Tasks outside workstreams ({outsideTasks.length})
          </h3>
          <Card>
            <CardContent className="space-y-1 pt-4">
              <p className="pb-1 text-xs text-muted-foreground">
                These tasks are not in a workstream yet. Open one to move it into a workstream and milestone.
              </p>
              {outsideTasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/app/tasks/${task.number}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-transparent px-3 py-2.5 transition-all duration-200 hover:border-border hover:bg-secondary/50 hover:shadow-soft sm:gap-3 sm:py-2"
                >
                  <TypeBadge type={task.type} />
                  <span className="shrink-0 text-xs text-muted-foreground">#{task.number}</span>
                  <span className="order-first basis-full truncate text-sm sm:order-none sm:flex-1 sm:basis-auto">
                    {task.title}
                  </span>
                  <PriorityBadge priority={task.priority} />
                  {task.assignee && <UserAvatar profile={task.assignee} className="hidden h-6 w-6 sm:block" />}
                  <StatusBadge status={task.status} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Members */}
      <div className="space-y-4 animate-fade-in-up stagger-1">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Project Members ({members.length})</h3>
          {canManage && (
            <Dialog open={addMemberOpen} onOpenChange={setAddMemberOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <UserPlus className="h-4 w-4 mr-2" />
                  Add Member
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Add Member</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">User</label>
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        placeholder="Search by name or email..."
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                        className="pl-8 h-9"
                      />
                    </div>
                    <div className="border border-border rounded-lg">
                      {memberSearchResults.length === 0 ? (
                        <p className="py-6 text-center text-sm text-muted-foreground">No user found.</p>
                      ) : (
                        <>
                          <div className="max-h-64 overflow-y-auto divide-y divide-border/50">
                            {memberPageItems.map((p: any) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  setNewMemberId(p.id);
                                }}
                                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-none text-left transition-colors ${
                                  newMemberId === p.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                                }`}
                              >
                                <Check
                                  className={cn(
                                    'h-4 w-4 shrink-0',
                                    newMemberId === p.id ? 'opacity-100' : 'opacity-0'
                                  )}
                                />
                                <UserAvatar profile={p} className="h-7 w-7 shrink-0" />
                                <span className="flex flex-col min-w-0">
                                  <span className="truncate text-sm">{p.full_name ?? p.email}</span>
                                  {p.full_name && (
                                    <span className="text-[11px] text-muted-foreground truncate mt-0.5">{p.email}</span>
                                  )}
                                </span>
                              </button>
                            ))}
                          </div>
                          {memberSearchResults.length > MEMBER_PAGE_SIZE && (
                            <div className="flex items-center justify-between gap-2 px-2 py-1.5 border-t border-border/60 bg-secondary/30">
                              <p className="text-[11px] text-muted-foreground">
                                {memberSearchResults.length} users
                              </p>
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  disabled={memberPage <= 1}
                                  onClick={() => setMemberPage(memberPage - 1)}
                                >
                                  Prev
                                </Button>
                                <span className="text-[11px] text-muted-foreground px-1">
                                  {memberPage} / {memberTotalPages}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  disabled={memberPage >= memberTotalPages}
                                  onClick={() => setMemberPage(memberPage + 1)}
                                >
                                  Next
                                </Button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Role</label>
                    <Select value={newMemberRole} onValueChange={setNewMemberRole}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PROJECT_ROLES.map((role) => (
                          <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">Cancel</Button>
                  </DialogClose>
                  <Button onClick={addMember}>Add</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
        {members.length === 0 ? (
          <Card>
            <CardContent className="py-6">
              <EmptyState icon={Users} title="No members yet" />
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-1">
            {members.map((member: any) => (
              <div
                key={member.id}
                className="flex items-center gap-3 px-3 py-2 rounded-md border border-border"
              >
                <UserAvatar profile={member.profile} className="h-8 w-8" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {member.profile?.full_name ?? member.profile?.email}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">{member.profile?.email}</p>
                </div>
                {canManage ? (
                  <div className="flex items-center gap-2">
                    <Select
                      value={member.role}
                      onValueChange={(v) => updateMemberRole(member.id, v)}
                    >
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PROJECT_ROLES.map((role) => (
                          <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() => setRemoveMemberTarget(member)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline" className="text-xs">
                    {getRoleLabel(member.role)}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* APK Builds */}
      <div className="space-y-3 animate-fade-in-up">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium flex items-center gap-2">
            <Package className="h-4 w-4" />
            APK Builds (legacy)
            <Badge variant="secondary" className="text-xs">{apks.length}/5</Badge>
            <Link
              href={`/app/projects/${projectSlug}/assets`}
              className="ml-1 text-[11px] font-normal text-primary hover:underline"
            >
              View all assets →
            </Link>
          </h3>
          {canUploadApk && (
            <>
              <input
                ref={apkInputRef}
                type="file"
                accept=".apk"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleApkUpload(f);
                }}
              />
              <Button size="sm" onClick={() => apkInputRef.current?.click()} disabled={apkUploading}>
                {apkUploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                Upload APK
              </Button>
            </>
          )}
        </div>

        {apks.length === 0 ? (
          <Card>
            <CardContent className="py-6">
              <EmptyState icon={Package} title="No APK builds yet" description="Uploaded builds appear here (max 5 kept)" />
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-1">
            {apks.map((apk: any) => (
              <div key={apk.id} className="flex items-center gap-3 px-3 py-2 rounded-md border border-border">
                <Package className="h-5 w-5 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    <span className="text-xs text-muted-foreground font-mono mr-1.5">#{apk.number}</span>
                    {apk.file_name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {(apk.size_bytes / (1024 * 1024)).toFixed(1)} MB · {formatDate(apk.created_at)}
                    {apk.uploader ? ` · by ${apk.uploader.full_name ?? apk.uploader.email}` : ''}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs shrink-0"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/apk/${projectSlug}/${apk.number}/${encodeURIComponent(apk.file_name)}`);
                    toast.success('Download link copied');
                  }}
                >
                  <Copy className="h-3.5 w-3.5 mr-1" />
                  Copy Link
                </Button>
                <a href={getPublicApkUrl(apk.storage_path)} download={apk.file_name} className="shrink-0">
                  <Button variant="outline" size="sm" className="h-8 text-xs">
                    Download
                  </Button>
                </a>
              </div>
            ))}
          </div>
        )}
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

      {/* Remove member confirmation */}
      <ConfirmDeleteDialog
        open={!!removeMemberTarget}
        onOpenChange={(open) => { if (!open) setRemoveMemberTarget(null); }}
        title="Remove Member"
        description={`Remove ${removeMemberTarget?.profile?.full_name ?? removeMemberTarget?.profile?.email ?? 'this member'} from this project?`}
        confirmText={removeMemberTarget?.profile?.full_name ?? removeMemberTarget?.profile?.email ?? ''}
        onConfirm={confirmRemoveMember}
        loading={removeMemberLoading}
      />
    </div>
  );
}
