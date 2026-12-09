'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  Check,
  FileText,
  Flag,
  FolderKanban,
  Layers3,
  Loader2,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  User,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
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
import { EmptyState } from '@/components/shared/empty-state';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { MultiSelect } from '@/components/shared/multi-select';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import {
  WORKSTREAM_PRESETS,
  getWorkstreamKindLabel,
  loadTrackerConfig,
  type TrackerConfig,
} from '@/lib/constants';
import { cn, formatDate, userLabel } from '@/lib/utils';
import { useUrlArray, useUrlString } from '@/lib/use-url-state';
import { toast } from 'sonner';
import type { Profile, Project, Workstream } from '@/lib/types';

interface Counts {
  tasks: Record<string, number>;
  docs: Record<string, number>;
  assets: Record<string, number>;
}

export default function WorkstreamsPage() {
  const params = useParams();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [counts, setCounts] = useState<Counts>({ tasks: {}, docs: {}, assets: {} });
  const [milestoneCounts, setMilestoneCounts] = useState<Record<string, { total: number; completed: number }>>({});
  const [config, setConfig] = useState<TrackerConfig | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useUrlString('q');
  const [kindFilters, setKindFilters] = useUrlArray('kinds');
  const [ownerFilters, setOwnerFilters] = useUrlArray('owners');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [newPreset, setNewPreset] = useState('custom');
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState('general');
  const [newOwner, setNewOwner] = useState('none');
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<Workstream | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editOwner, setEditOwner] = useState('none');
  const [editKind, setEditKind] = useState('general');
  const [editPreset, setEditPreset] = useState('custom');
  const [editSaving, setEditSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<Workstream | null>(null);
  const [archiveSaving, setArchiveSaving] = useState(false);

  useEffect(() => {
    void loadTrackerConfig().then(setConfig);
  }, []);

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

    const [streamsRes, profilesRes, milestonesRes] = await Promise.all([
      platform
        .from('workstreams')
        .select('*')
        .eq('project_id', projectRow.id)
        .order('position', { ascending: true }),
      isAdmin
        ? platform.from('profiles').select('*').eq('disabled', false).limit(1000)
        : Promise.resolve({ data: [] as Profile[] }),
      platform
        .from('milestones')
        .select('workstream_id, status, archived_at')
        .eq('project_id', projectRow.id),
    ]);
    const streams = ((streamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at);
    setWorkstreams(streams);
    setProfiles((profilesRes.data as Profile[]) ?? []);
    const nextMilestoneCounts: Record<string, { total: number; completed: number }> = {};
    for (const milestone of (milestonesRes.data as Array<{ workstream_id: string; status: string; archived_at: string | null }>) ?? []) {
      if (milestone.archived_at) continue;
      const entry = nextMilestoneCounts[milestone.workstream_id] ?? { total: 0, completed: 0 };
      entry.total += 1;
      if (milestone.status === 'completed') entry.completed += 1;
      nextMilestoneCounts[milestone.workstream_id] = entry;
    }
    setMilestoneCounts(nextMilestoneCounts);

    const ids = streams.map((stream) => stream.id);
    if (ids.length) {
      const [tasksRes, docsRes, assetsRes] = await Promise.all([
        platform.from('tasks').select('workstream_id, archived_at, deleted_at').in('workstream_id', ids),
        platform.from('project_docs').select('workstream_id, archived_at').in('workstream_id', ids),
        platform.from('project_assets').select('workstream_id, archived_at').in('workstream_id', ids),
      ]);
      const tally = (rows: Array<Record<string, unknown>>, key: string) => {
        const result: Record<string, number> = {};
        for (const row of rows) {
          if (row.archived_at || row.deleted_at) continue;
          const id = row[key] as string | null;
          if (id) result[id] = (result[id] ?? 0) + 1;
        }
        return result;
      };
      setCounts({
        tasks: tally((tasksRes.data ?? []) as Array<Record<string, unknown>>, 'workstream_id'),
        docs: tally((docsRes.data ?? []) as Array<Record<string, unknown>>, 'workstream_id'),
        assets: tally((assetsRes.data ?? []) as Array<Record<string, unknown>>, 'workstream_id'),
      });
    } else {
      setCounts({ tasks: {}, docs: {}, assets: {} });
    }
    setLoading(false);
  }, [user, profile, projectSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const availablePresets = WORKSTREAM_PRESETS.filter(
    (preset) => !workstreams.some((stream) => stream.name.toLowerCase() === preset.name.toLowerCase())
  );

  const applyPreset = (value: string) => {
    setNewPreset(value);
    const preset = WORKSTREAM_PRESETS.find((item) => item.value === value);
    if (preset) {
      setNewName(preset.name);
      setNewKind(preset.kind);
    } else {
      setNewName('');
      setNewKind('general');
    }
  };

  const applyEditPreset = (value: string) => {
    setEditPreset(value);
    const preset = WORKSTREAM_PRESETS.find((item) => item.value === value);
    if (preset) {
      setEditKind(preset.kind);
      setEditName(preset.name);
    }
  };

  const openEdit = (stream: Workstream) => {
    setEditTarget(stream);
    setEditName(stream.name);
    setEditDescription(stream.description ?? '');
    setEditOwner(stream.owner_id ?? 'none');
    setEditKind(stream.kind_key);
    const preset = WORKSTREAM_PRESETS.find(
      (item) => item.name.toLowerCase() === stream.name.trim().toLowerCase()
    );
    setEditPreset(preset?.value ?? 'custom');
  };

  const saveWorkstreamEdit = async () => {
    if (!editTarget || !editName.trim()) {
      toast.error('Workstream name is required');
      return;
    }
    setEditSaving(true);
    const { error } = await platform
      .from('workstreams')
      .update({
        name: editName.trim(),
        description: editDescription.trim() || null,
        owner_id: editOwner === 'none' ? null : editOwner,
        kind_key: editKind,
      })
      .eq('id', editTarget.id);
    setEditSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditTarget(null);
    await fetchData();
    toast.success('Workstream updated');
  };

  const setWorkstreamArchived = async (archived: boolean) => {
    if (!archiveTarget || !user) return;
    setArchiveSaving(true);
    const { error } = await platform
      .from('workstreams')
      .update({
        archived_at: archived ? new Date().toISOString() : null,
        archived_by: archived ? user.id : null,
      })
      .eq('id', archiveTarget.id);
    setArchiveSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setArchiveTarget(null);
    await fetchData();
    toast.success(archived ? 'Workstream archived' : 'Workstream restored');
  };

  const createWorkstream = async () => {
    if (!project || !user || !newName.trim()) {
      toast.error('Workstream name is required');
      return;
    }
    setSaving(true);
    const { error } = await platform.from('workstreams').insert({
      project_id: project.id,
      parent_id: null,
      kind_key: newKind,
      name: newName.trim(),
      slug: `${newName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stream'}-${Date.now().toString(36).slice(-4)}`,
      description: null,
      owner_id: newOwner === 'none' ? null : newOwner,
      status: 'planned',
      workflow_template_id:
        config?.workflowTemplates.find(
          (template) => template.applies_to === 'workstream' && (template.project_kind_key === project.kind_key || !template.project_kind_key)
        )?.id ?? null,
      start_date: null,
      due_date: null,
      position: workstreams.length,
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDialogOpen(false);
    setNewPreset('custom');
    setNewName('');
    setNewKind('general');
    setNewOwner('none');
    await fetchData();
    toast.success('Workstream created');
  };

  const kindOptions = [...new Set(workstreams.map((stream) => stream.kind_key))].map((kind) => ({
    value: kind,
    label: getWorkstreamKindLabel(kind),
  }));
  const ownerOptions = profiles
    .filter((person) => workstreams.some((stream) => stream.owner_id === person.id))
    .map((person) => ({ value: person.id, label: userLabel(person) }));

  const filtered = workstreams.filter((stream) => {
    const matchesSearch = `${stream.name} ${getWorkstreamKindLabel(stream.kind_key)}`
      .toLowerCase()
      .includes(search.toLowerCase());
    if (!matchesSearch) return false;
    if (kindFilters.length > 0 && !kindFilters.includes(stream.kind_key)) return false;
    if (ownerFilters.length > 0 && !ownerFilters.includes(stream.owner_id ?? '')) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-10" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-40" />)}
        </div>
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
            <h1 className="text-2xl font-semibold tracking-tight">Workstreams</h1>
            <p className="text-sm text-muted-foreground">{project.name}</p>
          </div>
        </div>
        {canManage && (
          <Button onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New Workstream
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        <div className="relative col-span-2 w-full sm:w-auto sm:min-w-[13rem] sm:flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search workstreams..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-9 pl-9"
          />
        </div>
        <MultiSelect
          options={kindOptions}
          selected={kindFilters}
          onChange={setKindFilters}
          placeholder="All kinds"
          searchPlaceholder="Search kinds..."
          className="w-full sm:w-40"
        />
        <MultiSelect
          options={ownerOptions}
          selected={ownerFilters}
          onChange={setOwnerFilters}
          placeholder="All owners"
          searchPlaceholder="Search owners..."
          className="w-full sm:w-44"
        />
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Layers3}
              title={search || kindFilters.length > 0 || ownerFilters.length > 0 ? 'No workstreams found' : 'No workstreams yet'}
              description={search || kindFilters.length > 0 || ownerFilters.length > 0 ? 'Try adjusting the filters' : 'Create a workstream to organize work in this project'}
              action={canManage && !search && kindFilters.length === 0 && ownerFilters.length === 0 ? <Button size="sm" onClick={() => setDialogOpen(true)}>New Workstream</Button> : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((stream, index) => {
            const owner = profiles.find((person) => person.id === stream.owner_id);
            const milestoneCount = milestoneCounts[stream.id] ?? { total: 0, completed: 0 };
            return (
              <Card
                key={stream.id}
                className={cn('card-hover relative h-full animate-fade-in-up', `stagger-${Math.min(index + 1, 7)}`)}
              >
                  <Link
                    href={`/app/projects/${projectSlug}/workstreams/${stream.slug}`}
                    className="absolute inset-0 z-0 rounded-xl"
                    aria-label={`Open ${stream.name}`}
                  />
                  <CardContent className="pointer-events-none relative z-10 flex h-full flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Layers3 className="h-4 w-4" />
                      </div>
                      <div className="pointer-events-auto flex items-center gap-1">
                        {canManage && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEdit(stream)}>
                                <Pencil className="mr-2 h-4 w-4" />
                                Edit workstream
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setArchiveTarget(stream)}>
                                {stream.archived_at ? (
                                  <ArchiveRestore className="mr-2 h-4 w-4" />
                                ) : (
                                  <Archive className="mr-2 h-4 w-4" />
                                )}
                                {stream.archived_at ? 'Restore workstream' : 'Archive workstream'}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold">{stream.name}</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {getWorkstreamKindLabel(stream.kind_key)}
                      </p>
                      {stream.description && (
                        <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{stream.description}</p>
                      )}
                    </div>
                    <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <User className="h-3 w-3" />
                        {owner ? owner.full_name ?? owner.email : 'Unassigned'}
                      </span>
                      <span className="flex items-center gap-1"><FolderKanban className="h-3 w-3" />{counts.tasks[stream.id] ?? 0}</span>
                      <span className="flex items-center gap-1"><FileText className="h-3 w-3" />{counts.docs[stream.id] ?? 0}</span>
                      <span className="flex items-center gap-1"><Package className="h-3 w-3" />{counts.assets[stream.id] ?? 0}</span>
                      <span
                        className="flex items-center gap-1"
                        title={`${milestoneCount.completed} of ${milestoneCount.total} milestones completed`}
                      >
                        <Flag className="h-3 w-3" />
                        {milestoneCount.completed}/{milestoneCount.total} milestones
                      </span>
                      {stream.due_date && (
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{formatDate(stream.due_date)}</span>
                      )}
                      {stream.archived_at && <Badge variant="secondary" className="text-[10px]">Archived</Badge>}
                    </div>
                  </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open) setEditTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Workstream</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Workstream</Label>
              <Select value={editPreset} onValueChange={applyEditPreset}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Custom workstream</SelectItem>
                  {WORKSTREAM_PRESETS.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Selecting a standard workstream updates its name, kind and workflow. Choose Custom to rename it freely.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-ws-name">Name *</Label>
              <Input
                id="edit-ws-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-ws-description">Description</Label>
              <Textarea
                id="edit-ws-description"
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                rows={3}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Owner</Label>
                <Select value={editOwner} onValueChange={setEditOwner}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {profiles.map((person) => (
                      <SelectItem key={person.id} value={person.id}>{userLabel(person)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={saveWorkstreamEdit} disabled={editSaving || !editName.trim()}>
              {editSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={!!archiveTarget}
        onOpenChange={(open) => { if (!open) setArchiveTarget(null); }}
        title={archiveTarget?.archived_at ? 'Restore Workstream' : 'Archive Workstream'}
        description={
          archiveTarget?.archived_at
            ? `Restore "${archiveTarget.name}"? It will appear in the workstream list again.`
            : `Archive "${archiveTarget?.name ?? ''}"? It will be hidden from the workstream list. Milestones and tasks stay in the database.`
        }
        confirmText={archiveTarget?.name ?? ''}
        onConfirm={() => setWorkstreamArchived(!archiveTarget?.archived_at)}
        loading={archiveSaving}
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New Workstream</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Workstream</Label>
              <Select value={newPreset} onValueChange={applyPreset}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Custom workstream</SelectItem>
                  {availablePresets.map((preset) => (
                    <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Pick a standard company stream, or create your own.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ws-name">Name *</Label>
              <Input id="ws-name" value={newName} onChange={(event) => setNewName(event.target.value)} autoFocus />
            </div>
            <div className="space-y-2">
              <Label>Owner</Label>
              <Select value={newOwner} onValueChange={setNewOwner}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {profiles.map((person) => (
                    <SelectItem key={person.id} value={person.id}>{userLabel(person)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
            <Button onClick={createWorkstream} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              <Check className="h-4 w-4 mr-2" />
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
