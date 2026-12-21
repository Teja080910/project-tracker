'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  Bell,
  Menu,
  LogOut,
  Command,
  User,
  Settings,
  ShieldCheck,
  LayoutDashboard,
  UsersRound,
  CalendarDays,
  BookOpen,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { UserAvatar } from '@/components/shared/user-avatar';
import { PriorityBadge } from '@/components/shared/badges';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/lib/auth-context';
import { platform } from '@/lib/platform/client';
import { formatRelativeTime, cn } from '@/lib/utils';
import { toast } from 'sonner';
import Link from 'next/link';
import type { Notification } from '@/lib/types';
import { groupNotifications, type NotificationGroup } from '@/lib/notification-groups';
import { APP_NAME, APP_LOGO_URL, APP_INITIAL } from '@/lib/app-config';
import { usePermissions } from '@/lib/use-permissions';

export function Topbar() {
  const { profile, signOut } = useAuth();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    projects: { id: string; name: string; slug: string }[];
    tasks: { id: string; number: number; title: string }[];
    users: { id: string; full_name: string | null; email: string }[];
  } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const blurTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const unreadRefreshRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchUnreadCount = useCallback(async () => {
    if (!profile) return;
    const { count } = await platform
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .eq('read', false);
    if (typeof count === 'number') setUnreadCount(count);
  }, [profile]);

  const scheduleUnreadRefresh = useCallback(() => {
    if (unreadRefreshRef.current) clearTimeout(unreadRefreshRef.current);
    unreadRefreshRef.current = setTimeout(() => {
      unreadRefreshRef.current = null;
      void fetchUnreadCount();
    }, 150);
  }, [fetchUnreadCount]);

  const fetchNotifications = useCallback(async () => {
    if (!profile) return;
    const { data } = await platform
      .from('notifications')
      .select('*, actor:profiles!actor_id(*), project:projects(*)')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setNotifications(data as unknown as Notification[]);
    await fetchUnreadCount();
  }, [profile, fetchUnreadCount]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (unreadRefreshRef.current) clearTimeout(unreadRefreshRef.current);
    };
  }, []);

  // Realtime: keep the list and unread badge in sync without a refresh
  useEffect(() => {
    if (!profile) return;
    const filter = `user_id=eq.${profile.id}`;
    const channel = platform
      .channel(`topbar-notifications:${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter },
        async (payload) => {
          const n = payload.new as unknown as Notification;
          const { data: actor } = await platform.from('profiles').select('*').eq('id', n.actor_id ?? '').maybeSingle();
          const { data: project } = await platform.from('projects').select('*').eq('id', n.project_id ?? '').maybeSingle();
          setNotifications((prev) => {
            if (prev.some((x) => x.id === n.id)) return prev;
            return [{ ...n, actor: (actor as never) ?? null, project: (project as never) ?? null }, ...prev].slice(0, 50);
          });
          scheduleUnreadRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const n = payload.new as unknown as Notification;
          setNotifications((prev) => prev.map((item) => (item.id === n.id ? { ...item, ...n } : item)));
          scheduleUnreadRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const old = payload.old as { id?: string };
          if (old?.id) setNotifications((prev) => prev.filter((item) => item.id !== old.id));
          scheduleUnreadRefresh();
        }
      )
      .subscribe();
    return () => {
      platform.removeChannel(channel);
    };
  }, [profile, scheduleUnreadRefresh]);

  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      const [projectsRes, tasksRes, usersRes] = await Promise.all([
        platform
          .from('projects')
          .select('id, name, slug')
          .ilike('name', `%${searchQuery}%`)
          .limit(5),
        platform
          .from('tasks')
          .select('id, number, title')
          .or(`title.ilike.%${searchQuery}%,description.ilike.%${searchQuery}%`)
          .is('deleted_at', null)
          .limit(5),
        platform
          .from('profiles')
          .select('id, full_name, email')
          .or(`full_name.ilike.%${searchQuery}%,email.ilike.%${searchQuery}%`)
          .limit(5),
      ]);
      setSearchResults({
        projects: projectsRes.data ?? [],
        tasks: tasksRes.data ?? [],
        users: usersRes.data ?? [],
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const markAllRead = async () => {
    if (!profile) return;
    const { error } = await platform
      .from('notifications')
      .update({ read: true })
      .eq('user_id', profile.id)
      .eq('read', false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  };

  const markRead = async (group: NotificationGroup) => {
    if (!profile) return;
    const ids = group.items.filter((item) => !item.read).map((item) => item.id);
    if (!ids.length) return;
    setNotifications((prev) =>
      prev.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - ids.length));
    const { error } = await platform
      .from('notifications')
      .update({ read: true })
      .in('id', ids)
      .eq('user_id', profile.id);
    if (error) {
      toast.error(error.message);
      void fetchNotifications();
    }
  };

  const groupedNotifications = groupNotifications(notifications).slice(0, 8);

  const handleSignOut = async () => {
    await signOut();
    router.push('/login');
  };

  return (
    <header className="flex h-[calc(3.5rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-border bg-card/80 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md sticky top-0 z-30 shadow-xs sm:gap-3 sm:px-4">
      {/* Mobile menu */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="md:hidden h-8 w-8 shrink-0" aria-label="Open navigation menu">
            <Menu className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="flex w-64 flex-col p-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        >
          <SheetHeader className="shrink-0 px-4 py-3 border-b border-border">
            <SheetTitle className="flex items-center gap-2">
              {APP_LOGO_URL ? (
                <img src={APP_LOGO_URL} alt={APP_NAME} className="h-7 w-7 rounded-md object-contain" />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-blue text-primary-foreground text-sm font-bold">
                  {APP_INITIAL}
                </div>
              )}
              {APP_NAME}
            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto">
            <MobileNav onNavigate={() => setMobileOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      {/* Search */}
      <div className="relative min-w-0 flex-1 max-w-md">
        <Search className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={searchInputRef}
          placeholder="Search projects, tasks, users..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onFocus={() => { if (blurTimeoutRef.current) { clearTimeout(blurTimeoutRef.current); blurTimeoutRef.current = null; } setSearchOpen(true); }}
          onBlur={() => { blurTimeoutRef.current = setTimeout(() => setSearchOpen(false), 150); }}
          className="pl-8 pr-2.5 sm:pl-9 sm:pr-12 h-9 text-xs sm:text-sm bg-secondary/50 border-border/60 focus-visible:bg-card focus-visible:border-primary/30 transition-all duration-200"
        />
        <div className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-1 text-[10px] text-muted-foreground/50">
          <Command className="h-2.5 w-2.5" />
          <span>K</span>
        </div>
        {searchOpen && searchResults && (searchResults.projects.length || searchResults.tasks.length || searchResults.users.length) > 0 && (
          <div
            className="fixed left-3 right-3 top-[calc(3.5rem+env(safe-area-inset-top)+0.375rem)] rounded-xl border border-border bg-popover shadow-elevated z-50 max-h-80 overflow-y-auto animate-fade-in-scale sm:absolute sm:left-0 sm:right-0 sm:top-full sm:mt-1.5 sm:w-full"
            onMouseDown={(e) => e.preventDefault()}
          >
            {searchResults.projects.length > 0 && (
              <div className="p-1.5">
                <p className="px-2 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Projects</p>
                {searchResults.projects.map((p: any) => (
                  <Link
                    key={p.id}
                    href={`/app/projects/${p.slug}`}
                    onClick={() => { setSearchQuery(''); setSearchOpen(false); setSearchResults(null); }}
                    className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-lg hover:bg-accent transition-colors duration-150"
                  >
                    <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-3 w-3">
                        <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
                      </svg>
                    </div>
                    {p.name}
                  </Link>
                ))}
              </div>
            )}
            {searchResults.tasks.length > 0 && (
              <div className="p-1.5 border-t border-border">
                <p className="px-2 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Tasks</p>
                {searchResults.tasks.map((t: any) => (
                  <Link
                    key={t.id}
                    href={`/app/tasks/${t.number}`}
                    onClick={() => { setSearchQuery(''); setSearchOpen(false); setSearchResults(null); }}
                    className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-lg hover:bg-accent transition-colors duration-150"
                  >
                    <span className="text-[11px] font-mono text-muted-foreground">#{t.number}</span>
                    <span className="truncate">{t.title}</span>
                  </Link>
                ))}
              </div>
            )}
            {searchResults.users.length > 0 && (
              <div className="p-1.5 border-t border-border">
                <p className="px-2 py-1 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Users</p>
                {searchResults.users.map((u: any) => (
                  <div key={u.id} className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-lg">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-secondary text-[10px] font-medium">
                      {(u.full_name ?? u.email).charAt(0).toUpperCase()}
                    </div>
                    {u.full_name ?? u.email}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1 ml-auto">
        <ThemeToggle />

        {/* Notifications */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 relative transition-all duration-200 hover:scale-105 hover:bg-secondary/80">
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary animate-pulse-glow" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[calc(100vw-1.5rem)] max-w-80 sm:w-80 shadow-elevated animate-fade-in-scale p-1.5">
            <div className="flex items-center justify-between px-2 py-1.5">
              <DropdownMenuLabel className="p-0 text-sm font-semibold">Notifications</DropdownMenuLabel>
              {unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="text-xs text-primary font-medium hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>
            <DropdownMenuSeparator />
            {groupedNotifications.length === 0 ? (
              <div className="px-2 py-8 text-center text-sm text-muted-foreground">
                <Bell className="h-8 w-8 mx-auto mb-2 text-muted-foreground/30" />
                You&apos;re all caught up!
              </div>
            ) : (
              groupedNotifications.map((group) => (
                <Link
                  key={group.key}
                  href={group.link ?? '#'}
                  onClick={(e) => {
                    if (!group.allRead && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) void markRead(group);
                  }}
                  className="block px-2 py-2 rounded-lg hover:bg-accent transition-colors duration-150"
                >
                  <div className="flex items-start gap-2.5">
                    {!group.allRead && <span className="mt-1.5 h-2 w-2 rounded-full bg-primary shrink-0" />}
                    <div className={cn('min-w-0 flex-1', group.allRead && 'ml-4')}>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="text-sm font-medium truncate">{group.title}</p>
                        {group.count > 1 && (
                          <Badge variant="secondary" className="h-4 shrink-0 px-1.5 text-[9px]">
                            {group.count}
                          </Badge>
                        )}
                        {group.priority && (
                          <PriorityBadge priority={group.priority} className="text-[9px] px-1 py-0 shrink-0" />
                        )}
                      </div>
                      {group.latest.body && <p className="text-xs text-muted-foreground truncate mt-0.5">{group.latest.body}</p>}
                      <p className="text-[10px] text-muted-foreground/60 mt-1">
                        {group.count > 1 ? `${group.count} updates · ` : ''}
                        {formatRelativeTime(group.created_at)}
                      </p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 transition-all duration-200 hover:scale-105 hover:bg-secondary/80 rounded-full">
              <UserAvatar profile={profile} className="h-7 w-7" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 shadow-elevated animate-fade-in-scale p-1.5">
            <DropdownMenuLabel className="font-normal px-2 py-1.5">
              <div className="flex items-center gap-3">
                <UserAvatar profile={profile} className="h-9 w-9" />
                <div className="flex flex-col">
                  <span className="text-sm font-medium">{profile?.full_name ?? 'User'}</span>
                  <span className="text-xs text-muted-foreground">{profile?.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="rounded-lg">
              <Link href="/app/profile" className="flex items-center gap-2">
                <User className="h-4 w-4" />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="rounded-lg">
              <Link href="/app/settings" className="flex items-center gap-2">
                <Settings className="h-4 w-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="text-destructive rounded-lg focus:text-destructive">
              <LogOut className="h-4 w-4 mr-2" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function MobileNav({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { profile } = useAuth();
  const { can } = usePermissions({ scope: 'platform' });
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const fetchCount = async () => {
      const { count } = await platform
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', profile.id)
        .eq('read', false);
      setUnreadCount(count ?? 0);
    };
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        void fetchCount();
      }, 150);
    };
    fetchCount();
    const filter = `user_id=eq.${profile.id}`;
    const channel = platform
      .channel(`mobilenav-notifications:${profile.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter },
        scheduleRefresh
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'notifications', filter },
        scheduleRefresh
      )
      .subscribe();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      platform.removeChannel(channel);
    };
  }, [profile]);

  const items = [
    { href: '/app', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/app/teams', label: 'Teams', icon: UsersRound },
    { href: '/app/calendar', label: 'Calendar', icon: CalendarDays },
    { href: '/app/notifications', label: 'Notifications', icon: Bell },
    { href: '/app/guide', label: 'Guide', icon: BookOpen },
    ...(can('platform.users.view') ? [{ href: '/app/users', label: 'Users', icon: Users }] : []),
    ...(can('platform.roles.view') ? [{ href: '/app/roles', label: 'Roles & Permissions', icon: ShieldCheck }] : []),
    { href: '/app/profile', label: 'Profile', icon: User },
    { href: '/app/settings', label: 'Settings', icon: Settings },
  ];
  return (
    <nav className="flex flex-col p-2 gap-0.5">
      {items.map((item) => {
        const isActive =
          item.href === '/app'
            ? pathname === '/app'
            : (pathname ?? '').startsWith(item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors duration-150',
              isActive
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
            {item.href === '/app/notifications' && unreadCount > 0 && (
              <span className="ml-auto flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground tabular-nums">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
