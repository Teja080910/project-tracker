'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Check, Loader2, Lock, Search, UserPlus, Users, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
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
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import { PROJECT_ROLES, getRoleLabel } from '@/lib/constants';
import { cn, formatRelativeTime } from '@/lib/utils';
import { toast } from 'sonner';
import type { Profile, Project, ProjectMember } from '@/lib/types';

const MEMBER_PAGE_SIZE = 10;

type AccessRequest = {
  id: string;
  user_id: string;
  created_at: string;
  profile?: Profile;
};

export default function ProjectMembersPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [hasAccess, setHasAccess] = useState(false);
  const [loading, setLoading] = useState(true);

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('developer');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberPage, setMemberPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [requestActionId, setRequestActionId] = useState<string | null>(null);
  const [removeMemberTarget, setRemoveMemberTarget] = useState<ProjectMember | null>(null);
  const [removeMemberLoading, setRemoveMemberLoading] = useState(false);

  const fetchMembers = useCallback(async () => {
    if (!user || !profile) return;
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

    const [myMembershipRes, teamAccess] = await Promise.all([
      platform
        .from('project_members')
        .select('role')
        .eq('project_id', projectRow.id)
        .eq('user_id', user.id)
        .maybeSingle(),
      loadTeamAccess(user.id),
    ]);

    const myMembership = myMembershipRes.data as { role?: string } | null;
    const teamRole = projectRow.team_id ? teamAccess.roles.get(projectRow.team_id) : null;
    const access =
      isGlobalAdmin(profile) ||
      !!myMembership ||
      teamRole === 'team_admin' ||
      teamRole === 'owner' ||
      projectRow.owner_id === user.id;
    setHasAccess(access);

    if (!access) {
      setMembers([]);
      setAllProfiles([]);
      setAccessRequests([]);
      setLoading(false);
      return;
    }

    const membersRes = await platform
      .from('project_members')
      .select('*, profile:profiles(*)')
      .eq('project_id', projectRow.id)
      .order('created_at', { ascending: true });
    setMembers((membersRes.data as unknown as ProjectMember[]) ?? []);

    const manage =
      isGlobalAdmin(profile) ||
      myMembership?.role === 'project_admin' ||
      teamRole === 'team_admin' ||
      teamRole === 'owner' ||
      projectRow.owner_id === user.id;
    setCanManage(manage);

    if (!manage) {
      setAllProfiles([]);
      setAccessRequests([]);
      setLoading(false);
      return;
    }

    const [profilesRes, requestsRes] = await Promise.all([
      platform.from('profiles').select('*').eq('disabled', false),
      platform
        .from('project_access_requests')
        .select('*')
        .eq('project_id', projectRow.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: true }),
    ]);

    setAllProfiles((profilesRes.data as Profile[]) ?? []);

    const requestRows = (requestsRes.data as Array<{ id: string; user_id: string; created_at: string }>) ?? [];
    const requesterIds = [...new Set(requestRows.map((row) => row.user_id))];
    const requestProfiles = new Map<string, Profile>();
    if (requesterIds.length) {
      const { data: people } = await platform.from('profiles').select('*').in('id', requesterIds);
      for (const person of (people as Profile[]) ?? []) requestProfiles.set(person.id, person);
    }
    setAccessRequests(requestRows.map((row) => ({ ...row, profile: requestProfiles.get(row.user_id) })));

    setLoading(false);
  }, [user, profile, projectSlug]);

  useEffect(() => {
    void fetchMembers();
  }, [fetchMembers]);

  const availableProfiles = useMemo(
    () => allProfiles.filter((person) => !members.some((member) => member.user_id === person.id)),
    [allProfiles, members]
  );

  const availableProfilesFiltered = useMemo(() => {
    const query = memberSearch.trim().toLowerCase();
    if (!query) return availableProfiles;
    return availableProfiles.filter(
      (person) =>
        (person.full_name ?? '').toLowerCase().includes(query) ||
        person.email.toLowerCase().includes(query)
    );
  }, [availableProfiles, memberSearch]);

  const memberTotalPages = Math.max(1, Math.ceil(availableProfilesFiltered.length / MEMBER_PAGE_SIZE));
  const memberPageItems = availableProfilesFiltered.slice(
    (memberPage - 1) * MEMBER_PAGE_SIZE,
    memberPage * MEMBER_PAGE_SIZE
  );

  useEffect(() => {
    setMemberPage(1);
  }, [memberSearch]);

  useEffect(() => {
    if (memberPage > memberTotalPages) setMemberPage(1);
  }, [memberPage, memberTotalPages]);

  const addMember = async () => {
    if (!project || !user) return;
    if (!newMemberId) {
      toast.error('Please select a user');
      return;
    }
    setSaving(true);
    const { error } = await platform
      .from('project_members')
      .insert({ project_id: project.id, user_id: newMemberId, role: newMemberRole });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }

    await platform.from('notifications').insert({
      user_id: newMemberId,
      actor_id: user.id,
      project_id: project.id,
      type: 'member_added',
      title: `You were added to ${project.name}`,
      body: `Role: ${getRoleLabel(newMemberRole)}`,
      link: `/app/projects/${project.slug}/members`,
    });

    const newMember = allProfiles.find((person) => person.id === newMemberId);
    if (newMember) {
      sendNotificationEmail(
        newMember.email,
        `You were added to ${project.name}`,
        `Role: ${getRoleLabel(newMemberRole)}`,
        `${window.location.origin}/app/projects/${project.slug}/members`
      );
    }
    sendPushToUser(
      newMemberId,
      `You were added to ${project.name}`,
      `Role: ${getRoleLabel(newMemberRole)}`,
      `/app/projects/${project.slug}/members`
    );

    setAddMemberOpen(false);
    setNewMemberId('');
    setMemberSearch('');
    await fetchMembers();
    toast.success('Member added');
  };

  const removeMember = async () => {
    if (!removeMemberTarget) return;
    setRemoveMemberLoading(true);
    const { error } = await platform.from('project_members').delete().eq('id', removeMemberTarget.id);
    setRemoveMemberLoading(false);
    setRemoveMemberTarget(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchMembers();
    toast.success('Member removed');
  };

  const updateMemberRole = async (memberId: string, role: string) => {
    const { error } = await platform.from('project_members').update({ role }).eq('id', memberId);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchMembers();
    toast.success('Role updated');
  };

  const resolveAccessRequest = async (request: AccessRequest, status: 'approved' | 'rejected') => {
    if (!project || !user) return;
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

    const title =
      status === 'approved'
        ? `Access granted: ${project.name}`
        : `Access request declined: ${project.name}`;
    const body =
      status === 'approved' ? 'You can now open this project.' : 'Ask a team admin if you still need access.';

    try {
      await platform.from('notifications').insert({
        user_id: request.user_id,
        actor_id: user.id,
        project_id: project.id,
        type: status === 'approved' ? 'access_approved' : 'access_rejected',
        title,
        body,
        link: `/app/projects/${project.slug}`,
      });
      if (request.profile?.email) {
        sendNotificationEmail(request.profile.email, title, body, `${window.location.origin}/app/projects/${project.slug}`);
      }
      sendPushToUser(request.user_id, title, body, `/app/projects/${project.slug}`);
    } catch {
      // best effort
    }

    setRequestActionId(null);
    await fetchMembers();
    toast.success(status === 'approved' ? 'Access granted' : 'Request rejected');
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!project) {
    return <p className="py-12 text-center text-sm text-muted-foreground">Project not found.</p>;
  }

  if (!hasAccess) {
    return <p className="py-12 text-center text-sm text-muted-foreground">You don&apos;t have access to this project.</p>;
  }

  return (
    <div className="space-y-4">
      {canManage && accessRequests.length > 0 && (
        <Card className="animate-fade-in-up">
          <CardHeader className="pb-3">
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
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or email..."
                      value={memberSearch}
                      onChange={(event) => setMemberSearch(event.target.value)}
                      className="h-9 pl-8"
                    />
                  </div>
                  <div className="rounded-lg border border-border">
                    {availableProfilesFiltered.length === 0 ? (
                      <p className="py-6 text-center text-sm text-muted-foreground">No user found.</p>
                    ) : (
                      <>
                        <div className="max-h-64 divide-y divide-border/50 overflow-y-auto">
                          {memberPageItems.map((person) => (
                            <button
                              key={person.id}
                              type="button"
                              onClick={() => setNewMemberId(person.id)}
                              className={cn(
                                'flex w-full items-center gap-2.5 rounded-none px-2.5 py-2 text-left transition-colors',
                                newMemberId === person.id ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50'
                              )}
                            >
                              <Check
                                className={cn(
                                  'h-4 w-4 shrink-0',
                                  newMemberId === person.id ? 'opacity-100' : 'opacity-0'
                                )}
                              />
                              <UserAvatar profile={person} className="h-7 w-7 shrink-0" />
                              <span className="flex min-w-0 flex-col">
                                <span className="truncate text-sm">{person.full_name ?? person.email}</span>
                                {person.full_name && (
                                  <span className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                    {person.email}
                                  </span>
                                )}
                              </span>
                            </button>
                          ))}
                        </div>
                        {availableProfilesFiltered.length > MEMBER_PAGE_SIZE && (
                          <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-secondary/30 px-2 py-1.5">
                            <p className="text-[11px] text-muted-foreground">
                              {availableProfilesFiltered.length} users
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
                              <span className="px-1 text-[11px] text-muted-foreground">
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
                        <SelectItem key={role.value} value={role.value}>
                          {role.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">Cancel</Button>
                </DialogClose>
                <Button onClick={addMember} disabled={saving || !newMemberId}>
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Add
                </Button>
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
          {members.map((member) => (
            <div
              key={member.id}
              className="flex flex-col gap-2.5 rounded-md border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3 sm:py-2"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <UserAvatar profile={member.profile} className="h-8 w-8 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {member.profile?.full_name ?? member.profile?.email}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{member.profile?.email}</p>
                </div>
              </div>
              {canManage ? (
                <div className="flex items-center gap-2 sm:shrink-0">
                  <Select value={member.role} onValueChange={(value) => updateMemberRole(member.id, value)}>
                    <SelectTrigger className="h-8 flex-1 text-xs sm:w-36 sm:flex-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PROJECT_ROLES.map((role) => (
                        <SelectItem key={role.value} value={role.value}>
                          {role.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    onClick={() => setRemoveMemberTarget(member)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <Badge variant="outline" className="self-start text-xs sm:self-auto">
                  {getRoleLabel(member.role)}
                </Badge>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDeleteDialog
        open={!!removeMemberTarget}
        onOpenChange={(open) => {
          if (!open) setRemoveMemberTarget(null);
        }}
        title="Remove Member"
        description={`Remove ${
          removeMemberTarget?.profile?.full_name ?? removeMemberTarget?.profile?.email ?? 'this member'
        } from this project?`}
        confirmText={removeMemberTarget?.profile?.full_name ?? removeMemberTarget?.profile?.email ?? ''}
        onConfirm={removeMember}
        loading={removeMemberLoading}
      />
    </div>
  );
}
