'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Archive,
  BookOpen,
  FolderKanban,
  Layers3,
  Package,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
  { key: '', label: 'Overview', icon: FolderKanban },
  { key: 'workstreams', label: 'Workstreams', icon: Layers3 },
  { key: 'assets', label: 'Assets', icon: Package },
  { key: 'docs', label: 'Docs', icon: BookOpen },
  { key: 'archive', label: 'Archive', icon: Archive },
];

export function ProjectTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/app/projects/${slug}`;

  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-border pb-px animate-fade-in-up stagger-1">
      {tabs.map((tab) => {
        const href = tab.key ? `${base}/${tab.key}` : base;
        const active = tab.key ? pathname.startsWith(href) : pathname === base;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key || 'overview'}
            href={href}
            className={cn(
              'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors',
              active
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
