'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Archive,
  BookOpen,
  FolderKanban,
  Layers3,
  Package,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
  { key: '', label: 'Overview', icon: FolderKanban },
  { key: 'workstreams', label: 'Workstreams', icon: Layers3 },
  { key: 'members', label: 'Members', icon: Users },
  { key: 'assets', label: 'Assets', icon: Package },
  { key: 'docs', label: 'Docs', icon: BookOpen },
  { key: 'archive', label: 'Archive', icon: Archive },
];

export function ProjectTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/app/projects/${slug}`;

  return (
    <nav className="scrollbar-none flex w-full min-w-0 gap-1 overflow-x-auto overscroll-x-contain border-b border-border bg-background pb-px animate-fade-in-up stagger-1">
      {tabs.map((tab) => {
        const href = tab.key ? `${base}/${tab.key}` : base;
        const active = tab.key ? pathname.startsWith(href) : pathname === base;
        const Icon = tab.icon;
        return (
          <Link
            key={tab.key || 'overview'}
            href={href}
            className={cn(
              'flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2 text-[10px] font-medium transition-colors sm:gap-1.5 sm:px-3 sm:text-xs',
              active
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            )}
          >
            <Icon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
