'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Archive,
  Building2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  ShieldAlert,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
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
import { BackButton } from '@/components/shared/back-button';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { getStakeholderRoleLabel } from '@/lib/constants';
import { formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import type { Profile, Project, ProjectStakeholder } from '@/lib/types';

const ROLE_KEYS = ['investor', 'client', 'vendor', 'partner', 'regulator'];

const emptyForm = {
  name: '',
  email: '',
  organization: '',
  role_key: 'investor',
  amount: '',
  currency: 'USD',
  equity_pct: '',
  notes: '',
  visibility: 'restricted',
  user_id: 'none',
};

export default function StakeholdersPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [rows, setRows] = useState<ProjectStakeholder[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectStakeholder | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(async () => {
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

    const [membershipRes, teamAccess] = await Promise.all([
      platform
        .from('project_members')
        .select('role')
        .eq('project_id', projectRow.id)
        .eq('user_id', user.id)
        .maybeSingle(),
      loadTeamAccess(user.id),
    ]);
    const teamRole = projectRow.team_id ? teamAccess.roles.get(projectRow.team_id) : undefined;
    const isAdmin =
      isGlobalAdmin(profile) ||
      projectRow.owner_id === user.id ||
      (membershipRes.data as { role?: string } | null)?.role === 'project_admin' ||
      teamRole === 'team_admin' ||
      teamRole === 'owner';
    setCanManage(!!isAdmin);

    const [stakeholdersRes, profilesRes] = await Promise.all([
      platform
        .from('project_stakeholders')
        .select('*, profile:profiles(*)')
        .eq('project_id', projectRow.id)
        .order('created_at', { ascending: true }),
      isAdmin ? platform.from('profiles').select('*').eq('disabled', false).limit(1000) : Promise.resolve({ data: [] as Profile[] }),
    ]);
    setRows(
      ((stakeholdersRes.data as ProjectStakeholder[]) ?? []).filter((row) => showArchived || !row.archived_at)
    );
    setProfiles((profilesRes.data as Profile[]) ?? []);
    setLoading(false);
  }, [user, profile, projectSlug, showArchived]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setEditing(null);
    setForm({ ...emptyForm });
    setDialogOpen(true);
  };

  const openEdit = (row: ProjectStakeholder) => {
    setEditing(row);
    setForm({
      name: row.name,
      email: row.email ?? '',
      organization: row.organization ?? '',
      role_key: row.role_key,
      amount: row.amount != null ? String(row.amount) : '',
      currency: row.currency ?? 'USD',
      equity_pct: row.equity_pct != null ? String(row.equity_pct) : '',
      notes: row.notes ?? '',
      visibility: row.visibility ?? 'restricted',
      user_id: row.user_id ?? 'none',
    });
    setDialogOpen(true);
  };

  const save = async () => {
    if (!project || !user || !form.name.trim()) {
      toast.error('Name is required');
      return;
    }
    setSaving(true);
    const payload = {
      project_id: project.id,
      name: form.name.trim(),
      email: form.email.trim() || null,
      organization: form.organization.trim() || null,
      role_key: form.role_key,
      amount: form.amount.trim() ? Number(form.amount) : null,
      currency: form.currency.trim() || null,
      equity_pct: form.equity_pct.trim() ? Number(form.equity_pct) : null,
      notes: form.notes.trim() || null,
      visibility: form.visibility,
      user_id: form.user_id === 'none' ? null : form.user_id,
      updated_at: new Date().toISOString(),
    };
    const { error } = editing
      ? await platform.from('project_stakeholders').update(payload).eq('id', editing.id)
      : await platform.from('project_stakeholders').insert({ ...payload, created_at: new Date().toISOString(), archived_at: null });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDialogOpen(false);
    await fetchData();
    toast.success(editing ? 'Stakeholder updated' : 'Stakeholder added');
  };

  const archive = async (row: ProjectStakeholder) => {
    if (!user) return;
    const { error } = await platform
      .from('project_stakeholders')
      .update({ archived_at: new Date().toISOString() })
      .eq('id', row.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success('Stakeholder archived');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-10" />
        <div className="grid gap-4 sm:grid-cols-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}</div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="py-12 text-center text-sm text-muted-foreground">
        Project not found.
        <div className="mt-4"><Button variant="outline" asChild><Link href="/app/teams">Back to Teams</Link></Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 animate-fade-in-up sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <BackButton fallbackHref={`/app/projects/${projectSlug}`} />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Stakeholders</h1>
            <p className="text-sm text-muted-foreground">{project.name}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Switch checked={showArchived} onCheckedChange={setShowArchived} />
            Show archived
          </label>
          {canManage && <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Add Stakeholder</Button>}
        </div>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={UsersRound}
              title={showArchived ? 'No archived stakeholders' : 'No stakeholders yet'}
              description="Track investors, clients, vendors and partners in one place."
              action={canManage && !showArchived ? <Button size="sm" onClick={openCreate}>Add Stakeholder</Button> : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <Card key={row.id} className="card-hover">
              <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                <div className="flex items-center gap-2">
                  {row.profile ? (
                    <UserAvatar profile={row.profile} className="h-8 w-8" />
                  ) : (
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <UserRound className="h-4 w-4" />
                    </div>
                  )}
                  <div>
                    <CardTitle className="text-sm">{row.name}</CardTitle>
                    <p className="text-[11px] text-muted-foreground">{formatDate(row.created_at)}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-[10px]">{getStakeholderRoleLabel(row.role_key)}</Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {row.email && <p className="flex items-center gap-1.5 text-muted-foreground"><Mail className="h-3.5 w-3.5" />{row.email}</p>}
                {row.organization && <p className="flex items-center gap-1.5 text-muted-foreground"><Building2 className="h-3.5 w-3.5" />{row.organization}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {row.amount != null && (
                    <Badge variant="secondary" className="text-[10px]">
                      {row.currency ?? ''} {row.amount.toLocaleString()}
                    </Badge>
                  )}
                  {row.equity_pct != null && <Badge variant="secondary" className="text-[10px]">{row.equity_pct}% equity</Badge>}
                  {row.visibility === 'restricted' && (
                    <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="mr-1 h-3 w-3" />Restricted
                    </Badge>
                  )}
                  {row.archived_at && <Badge variant="secondary" className="text-[10px]">Archived</Badge>}
                </div>
                {row.notes && canManage && <p className="whitespace-pre-wrap border-t border-border/60 pt-2 text-muted-foreground">{row.notes}</p>}
                {canManage && (
                  <div className="flex gap-1 pt-1">
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => openEdit(row)}>
                      <Pencil className="h-3.5 w-3.5 mr-1" />Edit
                    </Button>
                    {!row.archived_at && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground hover:text-destructive" onClick={() => archive(row)}>
                        <Archive className="h-3.5 w-3.5 mr-1" />Archive
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Stakeholder' : 'Add Stakeholder'}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="st-name">Name *</Label>
              <Input id="st-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} autoFocus />
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-email">Email</Label>
              <Input id="st-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-org">Organization</Label>
              <Input id="st-org" value={form.organization} onChange={(event) => setForm({ ...form, organization: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={form.role_key} onValueChange={(value) => setForm({ ...form, role_key: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLE_KEYS.map((role) => (
                    <SelectItem key={role} value={role}>{getStakeholderRoleLabel(role)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-amount">Amount</Label>
              <Input id="st-amount" type="number" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-currency">Currency</Label>
              <Input id="st-currency" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-equity">Equity %</Label>
              <Input id="st-equity" type="number" step="0.01" value={form.equity_pct} onChange={(event) => setForm({ ...form, equity_pct: event.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Visibility</Label>
              <Select value={form.visibility} onValueChange={(value) => setForm({ ...form, visibility: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="internal">Internal</SelectItem>
                  <SelectItem value="restricted">Restricted</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Linked user (optional)</Label>
              <Select value={form.user_id} onValueChange={(value) => setForm({ ...form, user_id: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No linked user</SelectItem>
                  {profiles.map((person) => (
                    <SelectItem key={person.id} value={person.id}>{person.full_name ?? person.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="st-notes">Notes</Label>
              <Textarea id="st-notes" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? 'Save Changes' : 'Add Stakeholder'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
