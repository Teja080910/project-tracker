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

export default function WorkstreamDocsPage() {
  const params = useParams();
  const projectSlug = params.slug as string;
  const wsSlug = params.wsSlug as string;
  const { user } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [workstream, setWorkstream] = useState<Workstream | null>(null);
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
        const { data: wsData } = await platform
          .from('workstreams')
          .select('*')
          .eq('project_id', projectRow.id)
          .eq('slug', wsSlug)
          .maybeSingle();
        if (!cancelled) setWorkstream((wsData as Workstream | null) ?? null);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, projectSlug, wsSlug]);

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

  if (!project || !workstream) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Workstream not found.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href={`/app/projects/${projectSlug}/workstreams`}>Back to Workstreams</Link>
        </Button>
      </div>
    );
  }

  return (
    <DocsWorkspace
      scope="workstream"
      ownerId={project.id}
      uploadProjectId={project.id}
      workstreamId={workstream.id}
      title="Docs"
      subtitle={workstream.name}
      backHref={`/app/projects/${projectSlug}/workstreams/${wsSlug}`}
    />
  );
}
