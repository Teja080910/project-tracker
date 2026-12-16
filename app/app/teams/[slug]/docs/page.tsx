'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DocsWorkspace } from '@/components/shared/docs-workspace';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import type { Team } from '@/lib/types';

export default function TeamDocsPage() {
  const params = useParams();
  const slug = params.slug as string;
  const { user } = useAuth();
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const { data } = await platform.from('teams').select('*').eq('slug', slug).maybeSingle();
      if (cancelled) return;
      setTeam((data as Team | null) ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user, slug]);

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

  if (!team) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Team not found or you don&apos;t have access.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  return (
    <DocsWorkspace
      scope="team"
      ownerId={team.id}
      uploadProjectId={team.id}
      title="Team Docs"
      subtitle={team.name}
      backHref={`/app/teams/${team.slug ?? slug}`}
    />
  );
}
