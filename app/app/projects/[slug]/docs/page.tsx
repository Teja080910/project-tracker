'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DocsWorkspace } from '@/components/shared/docs-workspace';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import type { Project, Workstream } from '@/lib/types';

export default function ProjectDocsPage() {
  const params = useParams();
  const projectSlug = params.slug as string;
  const { user } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [workstreams, setWorkstreams] = useState<Array<Pick<Workstream, 'id' | 'name' | 'slug'>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const { data: projectData } = await platform
        .from('projects')
        .select('*')
        .eq('slug', projectSlug)
        .maybeSingle();
      const projectRow = (projectData as Project | null) ?? null;
      if (cancelled) return;
      setProject(projectRow);
      if (projectRow) {
        const { data: streamData } = await platform
          .from('workstreams')
          .select('id, name, slug')
          .eq('project_id', projectRow.id)
          .is('archived_at', null)
          .order('position', { ascending: true });
        if (!cancelled) {
          setWorkstreams(
            ((streamData as Array<Pick<Workstream, 'id' | 'name' | 'slug'>>) ?? [])
          );
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, projectSlug]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          <Skeleton className="h-64" />
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Project not found.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  return (
    <DocsWorkspace
      scope="project"
      ownerId={project.id}
      uploadProjectId={project.id}
      workstreams={workstreams}
      title="Docs"
    />
  );
}
