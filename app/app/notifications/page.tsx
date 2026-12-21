'use client';

import { Suspense, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bell, CheckCheck, CheckCircle2, ChevronDown, ChevronUp, Trash2, FolderKanban, Sparkles, MessageSquare, UserPlus, Tag, AlertCircle, Search } from 'lucide-react';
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
import { groupNotifications, type NotificationGroup } from '@/lib/notification-groups';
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
  const [deleteTarget, setDeleteTarget] = useState<NotificationGroup | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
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

  const markRead = async (group: NotificationGroup) => {
    if (!user) return;
    const ids = group.items.filter((item) => !item.read).map((item) => item.id);
    if (!ids.length) return;
    await platform
      .from('notifications')
      .update({ read: true })
      .in('id', ids)
      .eq('user_id', user.id);
    await fetchNotifications();
  };

  const markReviewed = async (group: NotificationGroup) => {
    if (!user) return;
    const ids = group.items.filter((item) => !item.reviewed).map((item) => item.id);
    if (!ids.length) return;
    await platform
      .from('notifications')
      .update({ read: true, reviewed: true })
      .in('id', ids)
      .eq('user_id', user.id);
    await fetchNotifications();
    toast.success(group.count > 1 ? `Marked ${group.count} updates as reviewed` : 'Marked as reviewed');
  };

  const deleteGroup = async (group: NotificationGroup) => {
    if (!user) return false;
    const ids = group.items.map((item) => item.id);
    const { error } = await platform
      .from('notifications')
      .delete()
      .in('id', ids)
      .eq('user_id', user.id);
    if (error) {
      toast.error(error.message);
      return false;
    }
    await fetchNotifications();
    return true;
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    if (!deleteTarget.allReviewed) {
      toast.error('Mark all updates in this thread as Reviewed before deleting');
      return;
    }
    setDeleteLoading(true);
    const deleted = await deleteGroup(deleteTarget);
    setDeleteLoading(false);
    if (deleted) setDeleteTarget(null);
  };

  const toggleGroupExpanded = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const groupedNotifications = groupNotifications(notifications);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const unreadGroupCount = groupedNotifications.filter((group) => group.unreadCount > 0).length;
  const filtered = notifications.filter((n) => {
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
  const filteredGroups = groupNotifications(filtered);
  const totalPages = Math.max(1, Math.ceil(filteredGroups.length / PAGE_SIZE));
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

  const pageItems = filteredGroups.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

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
              <span className="font-semibold text-foreground">{groupedNotifications.length}</span> total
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
              <span className="font-semibold">{unreadGroupCount}</span> unread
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

      {filteredGroups.length === 0 ? (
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
          {pageItems.map((group, i) => {
            const latest = group.latest;
            const meta = TYPE_META[latest.type] ?? { icon: Bell, color: 'text-muted-foreground bg-secondary' };
            const Icon = meta.icon;
            const isExpanded = expandedGroups.has(group.key);
            return (
              <div
                key={group.key}
                className={`flex flex-wrap items-start gap-3 px-4 py-3 rounded-lg border transition-all duration-200 hover:shadow-soft animate-fade-in-up stagger-${Math.min(i + 1, 7)} ${
                  group.allRead ? 'border-border bg-transparent hover:bg-secondary/30' : 'border-border bg-secondary/30 hover:bg-secondary/50'
                }`}
              >
                {!group.allRead && <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-500 shrink-0 animate-pulse-glow" />}
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg shrink-0 ${meta.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium">{group.title}</p>
                    {group.count > 1 && (
                      <Badge variant="secondary" className="text-[10px]">
                        {group.count} updates
                      </Badge>
                    )}
                    {group.priority && (
                      <PriorityBadge priority={group.priority} className="text-[10px] px-1.5 py-0" />
                    )}
                    {group.allReviewed && (
                      <Badge variant="secondary" className="text-[10px]">Reviewed</Badge>
                    )}
                  </div>
                  {latest.body && <p className="text-xs text-muted-foreground mt-0.5 break-words">{latest.body}</p>}
                  <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-muted-foreground">
                    {group.actors.length > 0 && (
                      <span className="flex items-center gap-1 min-w-0">
                        <span className="flex -space-x-1">
                          {group.actors.slice(0, 2).map((actor) => (
                            <UserAvatar key={actor.id} profile={actor} className="h-4 w-4 ring-1 ring-background" />
                          ))}
                        </span>
                        <span className="truncate">
                          {group.actors.map((actor) => actor.full_name ?? actor.email).join(', ')}
                        </span>
                      </span>
                    )}
                    {group.project && (
                      <span className="flex items-center gap-1 min-w-0">
                        <FolderKanban className="h-3 w-3 shrink-0" />
                        <span className="truncate">{group.project.name}</span>
                      </span>
                    )}
                    <span>{formatRelativeTime(group.created_at)}</span>
                    {group.count > 1 && group.unreadCount > 0 && group.unreadCount < group.count && (
                      <span>· {group.unreadCount} unread</span>
                    )}
                  </div>
                  {group.count > 1 && (
                    <button
                      type="button"
                      onClick={() => toggleGroupExpanded(group.key)}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      {isExpanded ? 'Hide updates' : `Show all ${group.count} updates`}
                    </button>
                  )}
                  {group.count > 1 && isExpanded && (
                    <div className="mt-3 space-y-2.5 border-t border-border/60 pt-3">
                      {group.items.map((item) => {
                        const itemMeta = TYPE_META[item.type] ?? { icon: Bell, color: 'text-muted-foreground bg-secondary' };
                        const ItemIcon = itemMeta.icon;
                        return (
                          <div key={item.id} className="flex items-start gap-2.5">
                            <div className={`flex h-7 w-7 items-center justify-center rounded-md shrink-0 ${itemMeta.color}`}>
                              <ItemIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-xs font-medium">{item.title}</p>
                                {!item.read && <span className="h-1.5 w-1.5 rounded-full bg-blue-500 shrink-0" />}
                                {item.reviewed && <Badge variant="secondary" className="text-[10px]">Reviewed</Badge>}
                              </div>
                              {item.body && <p className="text-xs text-muted-foreground mt-0.5 break-words">{item.body}</p>}
                              <div className="flex items-center gap-2 mt-1 text-[11px] text-muted-foreground">
                                {item.actor && (
                                  <span className="flex items-center gap-1 min-w-0">
                                    <UserAvatar profile={item.actor} className="h-3.5 w-3.5" />
                                    <span className="truncate">{item.actor.full_name ?? item.actor.email}</span>
                                  </span>
                                )}
                                <span>{formatRelativeTime(item.created_at)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex w-full items-center justify-end gap-1 pl-12 sm:w-auto sm:shrink-0 sm:pl-0">
                  {group.link && (
                    <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
                      <Link
                        href={group.link}
                        onClick={(e) => {
                          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                          if (!group.allRead) void markRead(group);
                        }}
                      >
                        View
                      </Link>
                    </Button>
                  )}
                  {!group.allRead && (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => markRead(group)} title="Mark thread read">
                      <CheckCheck className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  {!group.allReviewed && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => markReviewed(group)}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                      Reviewed
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={!group.allReviewed}
                    title={group.allReviewed ? 'Delete thread' : 'Mark all updates as Reviewed before deleting'}
                    onClick={() => setDeleteTarget(group)}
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
        total={filteredGroups.length}
        onPageChange={setPageInUrl}
      />

      {/* Delete notification confirmation */}
      <ConfirmDeleteDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Delete Notifications"
        description={
          deleteTarget
            ? `Delete ${deleteTarget.count} notification${deleteTarget.count === 1 ? '' : 's'} for "${deleteTarget.title}"? This cannot be undone.`
            : ''
        }
        requireText={false}
        onConfirm={confirmDelete}
        loading={deleteLoading}
      />
    </div>
  );
}
