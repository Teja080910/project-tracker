'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  Check,
  FolderKanban,
  Loader2,
  Layers3,
  Megaphone,
  Search,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { BackButton } from '@/components/shared/back-button';
import { UserAvatar } from '@/components/shared/user-avatar';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import {
  PROJECT_ROLES,
  getProjectKindLabel,
  getWorkflowTemplateForKind,
  getStatusesForWorkflow,
  loadTrackerConfig,
  type TrackerConfig,
} from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type { Profile, WorkflowTemplate } from '@/lib/types';

const FALLBACK_KINDS = [
  { key: 'software', name: 'Software', description: 'Apps, releases and engineering work', icon: Layers3 },
  { key: 'marketing', name: 'Marketing', description: 'Campaigns, content and creatives', icon: Megaphone },
  { key: 'general', name: 'General', description: 'Any other business initiative', icon: BriefcaseBusiness },
];

const DEFAULT_WORKSTREAMS = [
  { key: 'development', name: 'Development' },
  { key: 'deployment', name: 'Deployment' },
  { key: 'marketing', name: 'Marketing' },
  { key: 'finance', name: 'Finance' },
  { key: 'operations', name: 'Operations' },
];

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'workstream';
}

const STEPS = ['Project', 'Template', 'People'];

export default function NewProjectPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const { can: canPlatform } = usePermissions({ scope: 'platform' });
  const canManageAllProjects = canPlatform('platform.projects.manage_all');
  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<TrackerConfig | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [clientName, setClientName] = useState('');
  const [kindKey, setKindKey] = useState('software');

  const [streamNames, setStreamNames] = useState<Record<string, string>>(
    Object.fromEntries(DEFAULT_WORKSTREAMS.map((stream) => [stream.key, stream.name]))
  );

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [invites, setInvites] = useState<Record<string, string>>({});
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void loadTrackerConfig().then(setConfig);
  }, []);

  useEffect(() => {
    if (!user) return;
    void platform
      .from('profiles')
      .select('*')
      .eq('disabled', false)
      .limit(1000)
      .then(({ data }) => setProfiles((data as Profile[]) ?? []));
  }, [user]);

  const kindOptions = useMemo(() => {
    if (config?.projectKinds.length) {
      return config.projectKinds.map((kind) => ({
        key: kind.key,
        name: kind.name,
        description: kind.description ?? '',
        icon: FALLBACK_KINDS.find((fallback) => fallback.key === kind.key)?.icon ?? BriefcaseBusiness,
      }));
    }
    return FALLBACK_KINDS;
  }, [config]);

  const template: WorkflowTemplate | null = config ? getWorkflowTemplateForKind(kindKey) : null;
  const statuses = useMemo(() => {
    void config; // helpers read the memoized config cache
    return getStatusesForWorkflow(template?.id ?? '');
  }, [template?.id, config]);
  const workstreamTemplate = config?.workflowTemplates.find(
    (candidate) => candidate.applies_to === 'workstream' && (candidate.project_kind_key === kindKey || !candidate.project_kind_key)
  );

  const searchedProfiles = profiles.filter((person) => {
    const query = memberSearch.toLowerCase();
    return (
      person.email.toLowerCase().includes(query) ||
      (person.full_name ?? '').toLowerCase().includes(query)
    );
  });

  const canContinue = step === 1 ? !!name.trim() && !!kindKey : true;

  const submit = async () => {
    if (!user) return;
    if (!name.trim()) {
      toast.error('Project name is required');
      setStep(1);
      return;
    }
    setCreating(true);
    const projectSlug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await platform
      .from('projects')
      .insert({
        name: name.trim(),
        slug: projectSlug,
        description: description.trim() || null,
        client_name: clientName.trim() || null,
        status: 'active',
        owner_id: user.id,
        team_id: null,
        kind_key: kindKey,
        workflow_template_id: template?.id ?? null,
      })
      .select()
      .single();

    if (error || !data) {
      toast.error(error?.message ?? 'Could not create project');
      setCreating(false);
      return;
    }

    const projectRow = data as { id: string; slug?: string };
    const finalSlug = projectRow.slug || projectSlug;

    for (const [index, stream] of DEFAULT_WORKSTREAMS.entries()) {
      const { error: streamError } = await platform.from('workstreams').insert({
        project_id: projectRow.id,
        parent_id: null,
        kind_key: stream.key,
        name: streamNames[stream.key]?.trim() || stream.name,
        slug: `${slugify(streamNames[stream.key] || stream.name)}-${index}`,
        description: null,
        owner_id: null,
        status: 'planned',
        workflow_template_id: workstreamTemplate?.id ?? null,
        start_date: null,
        due_date: null,
        position: index,
      });
      if (streamError) toast.error(streamError.message);
    }

    const memberships: Array<{ project_id: string; user_id: string; role: string }> = [];
    if (!canManageAllProjects) {
      memberships.push({ project_id: projectRow.id, user_id: user.id, role: 'project_admin' });
    }
    for (const [userId, role] of Object.entries(invites)) {
      if (userId === user.id) continue;
      memberships.push({ project_id: projectRow.id, user_id: userId, role });
    }
    for (const membership of memberships) {
      const { error: memberError } = await platform.from('project_members').insert(membership);
      if (memberError) toast.error(memberError.message);
    }

    toast.success('Project created');
    router.push(`/app/projects/${finalSlug}`);
  };

  if (authLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  if (!user) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Please sign in to create a project.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 animate-fade-in-up">
        <BackButton fallbackHref="/app/teams" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">New Project</h1>
          <p className="text-sm text-muted-foreground mt-1">Set up a project in three quick steps.</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {STEPS.map((label, index) => {
          const number = index + 1;
          return (
            <div key={label} className="flex flex-1 items-center gap-2">
              <button
                type="button"
                onClick={() => number < step && setStep(number)}
                className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
                  number === step
                    ? 'border-primary bg-primary text-primary-foreground'
                    : number < step
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground'
                )}
              >
                {number < step ? <Check className="h-3.5 w-3.5" /> : number}
              </button>
              <span className={cn('text-xs', number === step ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                {label}
              </span>
              {index < STEPS.length - 1 && <span className="ml-auto hidden h-px flex-1 bg-border sm:block" />}
            </div>
          );
        })}
      </div>

      <Card className="card-hover animate-fade-in-up stagger-1">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" />
            Step {step} of 3 — {STEPS[step - 1]}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {step === 1 && (
            <>
              <div className="space-y-2">
                <Label htmlFor="project-name">Project name *</Label>
                <Input
                  id="project-name"
                  placeholder="e.g. Mobile App Launch"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoFocus
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-description">Description</Label>
                <Textarea
                  id="project-description"
                  rows={3}
                  placeholder="What is this project about?"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="project-client">Client</Label>
                <Input
                  id="project-client"
                  placeholder="Optional client name"
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>Project type *</Label>
                <div className="grid gap-3 sm:grid-cols-3">
                  {kindOptions.map((kind) => {
                    const Icon = kind.icon;
                    const selected = kindKey === kind.key;
                    return (
                      <button
                        type="button"
                        key={kind.key}
                        onClick={() => setKindKey(kind.key)}
                        className={cn(
                          'rounded-xl border p-4 text-left transition-all',
                          selected
                            ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                            : 'border-border hover:border-primary/40 hover:bg-accent/40'
                        )}
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Icon className="h-4 w-4" />
                          </div>
                          {selected && <Check className="h-4 w-4 text-primary" />}
                        </div>
                        <p className="text-sm font-medium">{kind.name}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{kind.description}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Template preview</p>
                  <p className="text-xs text-muted-foreground">
                    {template?.name ?? `${getProjectKindLabel(kindKey)} task workflow`}
                  </p>
                </div>
                <Badge variant="outline">{statuses.length} statuses</Badge>
              </div>
              <div className="rounded-lg border border-border/70 bg-secondary/20 p-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Status flow</p>
                <div className="flex flex-wrap items-center gap-2">
                  {statuses.map((status, index) => (
                    <div key={status.id} className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">{status.label}</Badge>
                      {index < statuses.length - 1 && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Workstreams</p>
                <p className="text-xs text-muted-foreground">Edit names to fit this project.</p>
                <div className="space-y-2">
                  {DEFAULT_WORKSTREAMS.map((stream, index) => (
                    <div key={stream.key} className="flex items-center gap-2 rounded-lg border border-border/70 p-2">
                      <Badge variant="secondary" className="w-7 shrink-0 justify-center text-[10px]">{index + 1}</Badge>
                      <Input
                        value={streamNames[stream.key] ?? stream.name}
                        onChange={(event) =>
                          setStreamNames((prev) => ({ ...prev, [stream.key]: event.target.value }))
                        }
                        className="h-8"
                        aria-label={`${stream.name} workstream name`}
                      />
                      <span className="hidden shrink-0 text-[11px] text-muted-foreground sm:block">
                        {stream.key}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Invite members</p>
                  <p className="text-xs text-muted-foreground">Optional — you can add people later.</p>
                </div>
                {!canManageAllProjects && (
                  <Badge variant="outline" className="gap-1">
                    <Shield className="h-3 w-3" /> You will be Project Admin
                  </Badge>
                )}
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by name or email..."
                  value={memberSearch}
                  onChange={(event) => setMemberSearch(event.target.value)}
                  className="pl-9"
                />
              </div>
              {profiles.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border py-6 text-center text-xs text-muted-foreground">
                  No users available to invite. Skip this step to continue.
                </p>
              ) : (
                <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-border/70 p-1">
                  {searchedProfiles.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">No user found.</p>
                  ) : (
                    searchedProfiles.map((person) => {
                      const selected = invites[person.id];
                      return (
                        <div key={person.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent/40">
                          <UserAvatar profile={person} className="h-7 w-7" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">{person.full_name ?? person.email}</p>
                            <p className="truncate text-[11px] text-muted-foreground">{person.email}</p>
                          </div>
                          {selected ? (
                            <>
                              <Select
                                value={selected}
                                onValueChange={(value) =>
                                  setInvites((prev) => ({ ...prev, [person.id]: value }))
                                }
                              >
                                <SelectTrigger className="h-8 w-32 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {PROJECT_ROLES.filter((role) => role.value !== 'project_admin').map((role) => (
                                    <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() =>
                                  setInvites((prev) => {
                                    const next = { ...prev };
                                    delete next[person.id];
                                    return next;
                                  })
                                }
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => setInvites((prev) => ({ ...prev, [person.id]: 'developer' }))}
                            >
                              Invite
                            </Button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
              {Object.keys(invites).length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {Object.keys(invites).length} member{Object.keys(invites).length === 1 ? '' : 's'} selected
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between gap-3">
        {step > 1 ? (
          <Button variant="outline" onClick={() => setStep(step - 1)} disabled={creating}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
        ) : (
          <Button variant="outline" asChild>
            <Link href="/app/teams">Cancel</Link>
          </Button>
        )}
        {step < 3 ? (
          <Button onClick={() => setStep(step + 1)} disabled={!canContinue}>
            Continue
            <ArrowRight className="h-4 w-4 ml-2" />
          </Button>
        ) : (
          <Button onClick={submit} disabled={creating || !name.trim()}>
            {creating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            <FolderKanban className="h-4 w-4 mr-2" />
            Create Project
          </Button>
        )}
      </div>

      {step === 3 && (
        <p className="text-center text-[11px] text-muted-foreground">
          Creation date: {formatDate(new Date().toISOString())} · You can change the workflow later in Settings.
        </p>
      )}
    </div>
  );
}
