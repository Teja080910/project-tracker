'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bell, CheckCheck, CheckCircle2, Trash2, FolderKanban, Sparkles, MessageSquare, UserPlus, Tag, AlertCircle, Search } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/shared/empty-state';
import { PaginationControls } from '@/components/shared/pagination';
import { UserAvatar } from '@/components/shared/user-avatar';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { PriorityBadge } from '@/components/shared/badges';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { formatRelativeTime } from '@/lib/utils';
import { toast } from 'sonner';
import type { Notification } from '@/lib/types';

const TYPE_META: Record<string, { icon: typeof Bell; color: string }> = {
  welcome: { icon: Sparkles, color: 'text-violet-500 bg-violet-500/10' },
  mention: { icon: MessageSquare, color: 'text-blue-500 bg-blue-500/10' },
  comment_added: { icon: MessageSquare, color: 'text-blue-500 bg-blue-500/10' },
  task_assigned: { icon: Tag, color: 'text-amber-500 bg-amber-500/10' },
  cc_added: { icon: UserPlus, color: 'text-cyan-500 bg-cyan-500/10' },
  status_changed: { icon: AlertCircle, color: 'text-green-500 bg-green-500/10' },
  member_added: { icon: UserPlus, color: 'text-emerald-500 bg-emerald-500/10' },
};

export default function NotificationsPage() {
  return (
    <Suspense fallback={null}>
      <NotificationsContent />
    </Suspense>
  );
}

function NotificationsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const PAGE_SIZE = 10;
  const pageParam = Number(searchParams.get('page') ?? '1');
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const [deleteTarget, setDeleteTarget] = useState<Notification | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState<string>(() => searchParams.get('priority') ?? 'all');
  const [typeFilter, setTypeFilter] = useState<string>(() => searchParams.get('type') ?? 'all');
  const [readFilter, setReadFilter] = useState<string>(() => searchParams.get('read') ?? 'all');
  const [search, setSearch] = useState<string>(() => searchParams.get('q') ?? '');

  const updateParams = useCallback(
    (updates: Record<string, string>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === 'all') sp.delete(key);
        else sp.set(key, value);
      }
      sp.delete('page');
      const qs = sp.toString();
      router.replace(`${window.location.pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [searchParams, router]
  );

  const setPageInUrl = useCallback(
    (nextPage: number, replace = false) => {
      const sp = new URLSearchParams(searchParams.toString());
      if (nextPage <= 1) sp.delete('page');
      else sp.set('page', String(nextPage));
      const qs = sp.toString();
      const url = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [searchParams, router]
  );

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    const { data } = await platform
      .from('notifications')
      .select('*, actor:profiles!actor_id(*), project:projects(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    setNotifications((data as unknown as Notification[]) ?? []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Realtime: notifications appear, update and disappear instantly
  useEffect(() => {
    if (!user) return;
    const filter = `user_id=eq.${user.id}`;
    const channel = platform
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter },
        async (payload) => {
          const n = payload.new as unknown as unknown as Notification;
          const { data: actor } = await platform.from('profiles').select('*').eq('id', n.actor_id ?? '').maybeSingle();
          const { data: project } = await platform.from('projects').select('*').eq('id', n.project_id ?? '').maybeSingle();
          setNotifications((prev) => {
            if (prev.some((x: any) => x.id === n.id)) return prev;
            return [{ ...n, actor: (actor as never) ?? null, project: (project as never) ?? null }, ...prev];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const n = payload.new as unknown as Notification;
          setNotifications((prev) => prev.map((item: any) => (item.id === n.id ? { ...item, ...n } : item)));
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const old = payload.old as { id?: string };
          if (old?.id) setNotifications((prev) => prev.filter((item: any) => item.id !== old.id));
        }
      )
      .subscribe();
    return () => {
      platform.removeChannel(channel);
    };
  }, [user]);

  const markAllRead = async () => {
    if (!user) return;
    await platform.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
    await fetchNotifications();
    toast.success('All marked as read');
  };

  const markRead = async (id: string) => {
    if (!user) return;
    await platform.from('notifications').update({ read: true }).eq('id', id).eq('user_id', user.id);
    fetchNotifications();
  };

  const markReviewed = async (id: string) => {
    if (!user) return;
    await platform.from('notifications').update({ read: true, reviewed: true }).eq('id', id).eq('user_id', user.id);
    fetchNotifications();
    toast.success('Marked as reviewed');
  };

  const deleteNotification = async (id: string) => {
    if (!user) return;
    await platform.from('notifications').delete().eq('id', id).eq('user_id', user.id);
    fetchNotifications();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (!deleteTarget.reviewed) {
      toast.error('Mark the notification as Reviewed before deleting');
      return;
    }
    setDeleteLoading(true);
    await deleteNotification(deleteTarget.id);
    setDeleteLoading(false);
    setDeleteTarget(null);
  };

  const totalPages = Math.max(1, Math.ceil(notifications.length / PAGE_SIZE));
  useEffect(() => {
    if (!loading && page > totalPages) setPageInUrl(1, true);
  }, [loading, page, totalPages, setPageInUrl]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-32" />
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n: any) => !n.read).length;
  const filtered = notifications.filter((n: any) => {
    if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
    if (typeFilter !== 'all' && n.type !== typeFilter) return false;
    if (readFilter === 'unread' && n.read) return false;
    if (readFilter === 'read' && (!n.read || n.reviewed)) return false;
    if (readFilter === 'reviewed' && !n.reviewed) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const haystack = [
        n.title,
        n.body,
        n.actor?.full_name,
        n.actor?.email,
        n.project?.name,
        n.type.replace(/_/g, ' '),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const priorityOptions = ['all', 'low', 'medium', 'high', 'critical'];
  const typeOptions = ['all', 'mention', 'comment_added', 'task_assigned', 'cc_added', 'status_changed', 'member_added', 'welcome'];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
            <button
              type="button"
              onClick={() => {
                setReadFilter('all');
                updateParams({ read: 'all' });
              }}
              className={
                readFilter === 'all'
                  ? 'font-medium text-foreground'
                  : 'transition-colors hover:text-foreground'
              }
            >
              <span className="font-semibold text-foreground">{notifications.length}</span> total
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                setReadFilter('unread');
                updateParams({ read: 'unread' });
              }}
              className={
                readFilter === 'unread'
                  ? 'font-medium text-blue-500'
                  : 'transition-colors hover:text-foreground'
              }
            >
              <span className="font-semibold">{unreadCount}</span> unread
            </button>
          </div>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead} className="hover:shadow-soft transition-all duration-200">
            <CheckCheck className="h-4 w-4 mr-2" />
            Mark all read
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 animate-fade-in-up">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search notifications..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              updateParams({ q: e.target.value });
            }}
            className="pl-9 h-9"
          />
        </div>
        <Select
          value={readFilter}
          onValueChange={(v) => {
            setReadFilter(v);
            updateParams({ read: v });
          }}
        >
          <SelectTrigger className="w-full sm:w-36 h-9 text-sm">
            <SelectValue placeholder="Read status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All messages</SelectItem>
            <SelectItem value="unread">Unread only</SelectItem>
            <SelectItem value="read">Read only</SelectItem>
            <SelectItem value="reviewed">Reviewed</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={priorityFilter}
          onValueChange={(v) => {
            setPriorityFilter(v);
            updateParams({ priority: v });
          }}
        >
          <SelectTrigger className="w-full sm:w-36 h-9 text-sm">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            {priorityOptions.map((p: any) => (
              <SelectItem key={p} value={p}>
                {p === 'all' ? 'All priorities' : p.charAt(0).toUpperCase() + p.slice(1)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={typeFilter}
          onValueChange={(v) => {
            setTypeFilter(v);
            updateParams({ type: v });
          }}
        >
          <SelectTrigger className="w-full sm:w-40 h-9 text-sm">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            {typeOptions.map((t: any) => (
              <SelectItem key={t} value={t}>
                {t === 'all' ? 'All types' : t.replace(/_/g, ' ')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(priorityFilter !== 'all' || typeFilter !== 'all' || readFilter !== 'all' || search.trim()) && (
          <Button
            variant="ghost"
            size="sm"
            className="h-9 text-xs"
            onClick={() => {
              setPriorityFilter('all');
              setTypeFilter('all');
              setReadFilter('all');
              setSearch('');
              updateParams({ priority: 'all', type: 'all', read: 'all', q: '' });
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Bell}
              title={search.trim() || priorityFilter !== 'all' || typeFilter !== 'all' ? 'No notifications match' : 'No notifications'}
              description={
                search.trim() || priorityFilter !== 'all' || typeFilter !== 'all'
                  ? 'Try adjusting your search or filters'
                  : "You're all caught up!"
              }
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {pageItems.map((n, i) => {
            const meta = TYPE_META[n.type] ?? { icon: Bell, color: 'text-muted-foreground bg-secondary' };
            const Icon = meta.icon;
            return (
              <div
                key={n.id}
                className={`flex flex-wrap items-start gap-3 px-4 py-3 rounded-lg border transition-all duration-200 hover:shadow-soft animate-fade-in-up stagger-${Math.min(i + 1, 7)} ${
                  n.read ? 'border-border bg-transparent hover:bg-secondary/30' : 'border-border bg-secondary/30 hover:bg-secondary/50'
                }`}
              >
                {!n.read && <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-500 shrink-0 animate-pulse-glow" />}
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ${meta.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.priority && (
                      <PriorityBadge priority={n.priority} className="text-[10px] px-1.5 py-0" />
                    )}
                    {n.reviewed && (
                      <Badge variant="secondary" className="text-[10px]">Reviewed</Badge>
                    )}
                  </div>
                  {n.body && <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>}
                  <div className="flex items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                    {n.actor && (
                      <span className="flex items-center gap-1 min-w-0">
                        <UserAvatar profile={n.actor} className="h-4 w-4" />
                        <span className="truncate">{n.actor.full_name ?? n.actor.email}</span>
                      </span>
                    )}
                    {n.project && (
                      <span className="flex items-center gap-1 min-w-0">
                        <FolderKanban className="h-3 w-3 shrink-0" />
                        <span className="truncate">{n.project.name}</span>
                      </span>
                    )}
                    <span>{formatRelativeTime(n.created_at)}</span>
                  </div>
                </div>
                <div className="flex w-full items-center justify-end gap-1 pl-12 sm:w-auto sm:shrink-0 sm:pl-0">
                  {n.link && (
                    <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
                      <Link
                        href={n.link}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          if (!n.read) markRead(n.id);
                        }}
                      >
                        View
                      </Link>
                    </Button>
                  )}
                  {!n.read && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => markRead(n.id)}>
                      <CheckCheck className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {!n.reviewed && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => markReviewed(n.id)}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Reviewed
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={!n.reviewed}
                    title={n.reviewed ? 'Delete notification' : 'Mark as Reviewed before deleting'}
                    onClick={() => setDeleteTarget(n)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <PaginationControls
        page={page}
        pageSize={PAGE_SIZE}
        total={filtered.length}
        onPageChange={setPageInUrl}
      />

      {/* Delete notification confirmation */}
      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete Notification"
        description={`Delete "${deleteTarget?.title}"? This cannot be undone.`}
        requireText={false}
        onConfirm={confirmDelete}
        loading={deleteLoading}
      />
    </div>
  );
}
