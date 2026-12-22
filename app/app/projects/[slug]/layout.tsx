'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { FolderKanban } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { BackButton } from '@/components/shared/back-button';
import { ProjectTabs } from '@/components/shared/project-tabs';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import type { Project } from '@/lib/types';

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const projectSlug = params.slug as string;
  const projectBasePath = `/app/projects/${projectSlug}`;
  const isProjectRoot = (pathname ?? '').replace(/\/$/, '') === projectBasePath;
  const { user } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasAccess, setHasAccess] = useState(false);

  const loadProject = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await platform.from('projects').select('*, team:teams(*)').eq('slug', projectSlug).maybeSingle();
    const projectRow = (data as Project | null) ?? null;
    setProject(projectRow);
    if (projectRow) {
      const { data: permissions } = await platform.permissions.forScope({
        scope: 'project',
        id: projectRow.id,
      });
      setHasAccess((permissions ?? []).includes('project.view'));
    } else {
      setHasAccess(false);
    }
    setLoading(false);
  }, [user, projectSlug]);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  // Sub-routes must not render for users without project access. Send them
  // back to the project overview, which owns the request-access screen.
  useEffect(() => {
    if (loading || !project || hasAccess || isProjectRoot) return;
    router.replace(projectBasePath);
  }, [loading, project, hasAccess, isProjectRoot, router, projectBasePath]);

  const blockSubroute = !isProjectRoot && (loading || !project || !hasAccess);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 animate-fade-in-up">
        <BackButton
          fallbackHref={project?.team?.slug ? `/app/teams/${project.team.slug}` : '/app/teams'}
          className="shrink-0"
        />
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FolderKanban className="h-[18px] w-[18px]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Project</p>
          {loading ? (
            <Skeleton className="mt-1 h-5 w-48" />
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight">
                {project?.name ?? 'Project not found'}
              </h1>
              {project && (
                <Badge variant="outline" className="text-[10px]">
                  {project.status.replace(/_/g, ' ')}
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      {!loading && project && hasAccess && <ProjectTabs slug={projectSlug} />}

      {blockSubroute ? (
        loading ? <Skeleton className="h-64" /> : null
      ) : (
        children
      )}
    </div>
  );
}
