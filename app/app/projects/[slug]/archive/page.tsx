'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArchiveRestore,
  FileText,
  Layers3,
  Loader2,
  Package,
  RotateCcw,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BackButton } from '@/components/shared/back-button';
import { EmptyState } from '@/components/shared/empty-state';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { isGlobalAdmin, loadTeamAccess } from '@/lib/access';
import { getAssetKindLabel, getWorkstreamKindLabel } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import type { Project, ProjectAsset, ProjectDoc, Task, Workstream } from '@/lib/types';

interface ArchiveRow {
  id: string;
  title: string;
  subtitle?: string;
  archived_at: string;
  href?: string;
  badge?: string;
}

export default function ArchivePage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [groups, setGroups] = useState<Record<string, ArchiveRow[]>>({
    workstreams: [],
    tasks: [],
    docs: [],
    assets: [],
  });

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

    const [streamsRes, tasksRes, docsRes, assetsRes] = await Promise.all([
      platform.from('workstreams').select('*').eq('project_id', projectRow.id),
      platform.from('tasks').select('id, number, title, status, archived_at').eq('project_id', projectRow.id),
      platform.from('project_docs').select('id, title, archived_at').eq('project_id', projectRow.id),
      platform.from('project_assets').select('id, title, kind, archived_at').eq('project_id', projectRow.id),
    ]);

    setGroups({
      workstreams: ((streamsRes.data as Workstream[]) ?? [])
        .filter((row) => !!row.archived_at)
        .map((row) => ({
          id: row.id,
          title: row.name,
          subtitle: getWorkstreamKindLabel(row.kind_key),
          archived_at: row.archived_at!,
          href: `/app/projects/${projectSlug}/workstreams/${row.slug}`,
          badge: row.status,
        })),
      tasks: ((tasksRes.data as Task[]) ?? [])
        .filter((row) => !!row.archived_at)
        .map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: row.status,
          archived_at: row.archived_at!,
          href: `/app/tasks/${row.number}`,
        })),
      docs: ((docsRes.data as ProjectDoc[]) ?? [])
        .filter((row) => !!row.archived_at)
        .map((row) => ({
          id: row.id,
          title: row.title,
          archived_at: row.archived_at!,
          href: `/app/projects/${projectSlug}/docs?doc=${row.id}`,
        })),
      assets: ((assetsRes.data as ProjectAsset[]) ?? [])
        .filter((row) => !!row.archived_at)
        .map((row) => ({
          id: row.id,
          title: row.title,
          subtitle: getAssetKindLabel(row.kind),
          archived_at: row.archived_at!,
          href: `/app/projects/${projectSlug}/assets`,
          badge: getAssetKindLabel(row.kind),
        })),
    });
    setLoading(false);
  }, [user, profile, projectSlug]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const restore = async (table: string, id: string) => {
    setRestoring(id);
    const { error } = await platform
      .from(table)
      .update({ archived_at: null, archived_by: null })
      .eq('id', id);
    setRestoring(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchData();
    toast.success('Item restored');
  };

  const tabs = [
    { key: 'workstreams', label: 'Workstreams', icon: Layers3 },
    { key: 'tasks', label: 'Tasks', icon: ArchiveRestore },
    { key: 'docs', label: 'Docs', icon: FileText },
    { key: 'assets', label: 'Assets', icon: Package },
  ];
  const total = Object.values(groups).reduce((sum, rows) => sum + rows.length, 0);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10" />
        <Skeleton className="h-64" />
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
      <div className="flex items-center gap-3 animate-fade-in-up">
        <BackButton fallbackHref={`/app/projects/${projectSlug}`} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Archive</h1>
          <p className="truncate text-xs text-muted-foreground sm:text-sm">
            {project.name} · {total} archived item{total === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      <Tabs defaultValue="workstreams">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:flex sm:flex-wrap sm:justify-start">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.key} value={tab.key} className="justify-center text-xs sm:justify-start">
              <tab.icon className="mr-1.5 h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              <Badge variant="secondary" className="ml-1.5 shrink-0 text-[10px]">{groups[tab.key]?.length ?? 0}</Badge>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.key} value={tab.key} className="mt-4">
            <Card>
              <CardContent className="p-2">
                {(groups[tab.key] ?? []).length === 0 ? (
                  <EmptyState icon={tab.icon} title={`No archived ${tab.label.toLowerCase()}`} description="Archived items will appear here." />
                ) : (
                  <div className="divide-y divide-border/60">
                    {(groups[tab.key] ?? []).map((row) => (
                      <div
                        key={`${tab.key}-${row.id}`}
                        className={cn(
                          'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-2 py-2.5 transition-colors sm:flex-nowrap',
                          row.href && 'cursor-pointer hover:bg-accent/40'
                        )}
                        onClick={() => {
                          if (row.href) router.push(row.href);
                        }}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                            <tab.icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{row.title}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {row.subtitle ? `${row.subtitle} · ` : ''}Archived {formatDate(row.archived_at)}
                            </p>
                          </div>
                        </div>
                        {(row.badge || canManage) && (
                          <div className="flex shrink-0 items-center gap-2 pl-11 sm:pl-0">
                            {row.badge && <Badge variant="outline" className={cn('text-[10px]')}>{row.badge}</Badge>}
                            {canManage && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 shrink-0 text-xs"
                                disabled={restoring === row.id}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  restore(tab.key === 'workstreams' ? 'workstreams' : tab.key === 'tasks' ? 'tasks' : tab.key === 'docs' ? 'project_docs' : 'project_assets', row.id);
                                }}
                              >
                                {restoring === row.id ? (
                                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                )}
                                Restore
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
