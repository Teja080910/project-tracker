'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  FolderKanban,
  CheckCircle2,
  Circle,
  CircleDot,
  CircleSlash,
  PauseCircle,
  ListTodo,
  ArrowRight,
  Activity,
  TrendingUp,
  Clock,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { StatusBadge, TypeBadge } from '@/components/shared/badges';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { formatRelativeTime } from '@/lib/utils';
import type { Task, Project } from '@/lib/types';

interface DashboardStats {
  totalProjects: number;
  activeProjects: number;
  openTasks: number;
  inProgressTasks: number;
  pausedTasks: number;
  completedTasks: number;
  cancelledTasks: number;
  myTasks: number;
}

export default function DashboardPage() {
  const { user, profile } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [myAssignedTasks, setMyAssignedTasks] = useState<Task[]>([]);
  const [recentTasks, setRecentTasks] = useState<Task[]>([]);
  const [recentProjects, setRecentProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = useCallback(async () => {
    if (!user || !profile) return;

    const { data: projectRows } = await platform
      .from('projects')
      .select('*, team:teams(*)')
      .order('created_at', { ascending: false });
    const visibleProjects = (projectRows as Project[]) ?? [];
    setRecentProjects(visibleProjects.slice(0, 5));

    const projectIds = visibleProjects.map((project) => project.id);
    const fallbackId = '00000000-0000-0000-0000-000000000000';

    const [myTasksRes, recentTasksRes, openRes, inProgressRes, pausedRes, completedRes, cancelledRes] = await Promise.all([
      platform
        .from('tasks')
        .select('*, project:projects(*), assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)')
        .eq('assignee_id', user.id)
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(5),
      platform
        .from('tasks')
        .select('*, project:projects(*), assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)')
        .in('project_id', projectIds.length > 0 ? projectIds : [fallbackId])
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(5),
      platform.from('tasks').select('id', { count: 'exact', head: true }).in('project_id', projectIds.length > 0 ? projectIds : [fallbackId]).eq('status', 'open').is('deleted_at', null),
      platform.from('tasks').select('id', { count: 'exact', head: true }).in('project_id', projectIds.length > 0 ? projectIds : [fallbackId]).eq('status', 'in_progress').is('deleted_at', null),
      platform.from('tasks').select('id', { count: 'exact', head: true }).in('project_id', projectIds.length > 0 ? projectIds : [fallbackId]).eq('status', 'paused').is('deleted_at', null),
      platform.from('tasks').select('id', { count: 'exact', head: true }).in('project_id', projectIds.length > 0 ? projectIds : [fallbackId]).eq('status', 'completed').is('deleted_at', null),
      platform.from('tasks').select('id', { count: 'exact', head: true }).in('project_id', projectIds.length > 0 ? projectIds : [fallbackId]).eq('status', 'cancelled').is('deleted_at', null),
    ]);

    const myTasksData = (myTasksRes.data ?? []) as unknown as Task[];
    setMyAssignedTasks(myTasksData);
    setRecentTasks((recentTasksRes.data ?? []) as unknown as Task[]);
    setStats({
      totalProjects: visibleProjects.length,
      activeProjects: visibleProjects.filter((project) => project.status === 'active').length,
      openTasks: openRes.count ?? 0,
      inProgressTasks: inProgressRes.count ?? 0,
      pausedTasks: pausedRes.count ?? 0,
      completedTasks: completedRes.count ?? 0,
      cancelledTasks: cancelledRes.count ?? 0,
      myTasks: myTasksData.length,
    });

    setLoading(false);
  }, [user, profile]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  const statCards = [
    { label: 'Total Projects', value: stats?.totalProjects ?? 0, icon: FolderKanban, gradient: 'from-blue-500/20 to-blue-600/10', iconBg: 'bg-blue-500/10 text-blue-500', ring: 'ring-blue-500/20' },
    { label: 'Active Projects', value: stats?.activeProjects ?? 0, icon: TrendingUp, gradient: 'from-green-500/20 to-green-600/10', iconBg: 'bg-green-500/10 text-green-500', ring: 'ring-green-500/20' },
    { label: 'My Tasks', value: stats?.myTasks ?? 0, icon: ListTodo, gradient: 'from-amber-500/20 to-amber-600/10', iconBg: 'bg-amber-500/10 text-amber-500', ring: 'ring-amber-500/20' },
    { label: 'Open', value: stats?.openTasks ?? 0, icon: Circle, gradient: 'from-gray-500/20 to-gray-600/10', iconBg: 'bg-gray-500/10 text-gray-500', ring: 'ring-gray-500/20' },
    { label: 'In Progress', value: stats?.inProgressTasks ?? 0, icon: CircleDot, gradient: 'from-blue-500/20 to-indigo-600/10', iconBg: 'bg-blue-500/10 text-blue-500', ring: 'ring-blue-500/20' },
    { label: 'Paused', value: stats?.pausedTasks ?? 0, icon: PauseCircle, gradient: 'from-amber-500/20 to-orange-600/10', iconBg: 'bg-amber-500/10 text-amber-500', ring: 'ring-amber-500/20' },
    { label: 'Dev Completed', value: stats?.completedTasks ?? 0, icon: CheckCircle2, gradient: 'from-green-500/20 to-emerald-600/10', iconBg: 'bg-green-500/10 text-green-500', ring: 'ring-green-500/20' },
    { label: 'Cancelled', value: stats?.cancelledTasks ?? 0, icon: CircleSlash, gradient: 'from-red-500/20 to-rose-600/10', iconBg: 'bg-red-500/10 text-red-500', ring: 'ring-red-500/20' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between animate-fade-in-up">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Welcome back, <span className="font-medium text-foreground">{profile?.full_name?.split(' ')[0] ?? profile?.email}</span>
          </p>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-4 2xl:grid-cols-8">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.label}
              className={`card-hover animate-fade-in-up stagger-${Math.min(i + 1, 7)} relative min-w-0 overflow-hidden group border-border/60`}
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${card.gradient} opacity-0 group-hover:opacity-100 transition-opacity duration-500`} />
              <CardHeader className="flex flex-row items-center justify-between gap-2 px-3 pb-2 pt-3 space-y-0 sm:px-4 sm:pt-4">
                <CardTitle className="min-w-0 truncate text-[11px] font-medium text-muted-foreground group-hover:text-foreground/80 transition-colors sm:text-xs">{card.label}</CardTitle>
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${card.iconBg} transition-all duration-200 group-hover:scale-110 group-hover:shadow-glow`}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </CardHeader>
              <CardContent className="px-3 pb-3 sm:px-4 sm:pb-4">
                <div className="text-xl font-bold tabular-nums tracking-tight sm:text-2xl">{card.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Task Lists */}
      <div className="grid md:grid-cols-2 gap-5">
        {/* My assigned tasks */}
        <Card className="animate-fade-in-up stagger-5 min-w-0 border-border/60">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Activity className="h-3.5 w-3.5" />
              </div>
              My Assigned Tasks
            </CardTitle>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">{myAssignedTasks.length} tasks</span>
              <Button variant="ghost" size="sm" asChild className="h-8 gap-1">
                <Link href="/app/teams">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-0.5">
            {myAssignedTasks.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No assigned tasks"
                description="Tasks assigned to you will appear here"
              />
            ) : (
              myAssignedTasks.map((task: any) => (
                <Link
                  key={task.id}
                  href={`/app/tasks/${task.number}`}
                  className="flex min-w-0 flex-col gap-1.5 rounded-lg px-2 py-2.5 transition-all duration-200 hover:bg-accent/50 group row-hover sm:flex-row sm:items-center sm:gap-3 sm:px-3"
                >
                  <div className="flex min-w-0 items-center gap-2 sm:flex-1">
                    <span className="shrink-0 text-xs text-muted-foreground font-mono">#{task.number}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{task.title}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                    <TypeBadge type={task.type} className="shrink-0" />
                    <StatusBadge status={task.status} className="shrink-0" />
                  </div>
                  <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100 sm:block" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recently updated tasks */}
        <Card className="animate-fade-in-up stagger-6 min-w-0 border-border/60">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-500/10 text-amber-500">
                <Clock className="h-3.5 w-3.5" />
              </div>
              Recently Updated
            </CardTitle>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">{recentTasks.length} tasks</span>
              <Button variant="ghost" size="sm" asChild className="h-8 gap-1">
                <Link href="/app/teams">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-0.5">
            {recentTasks.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No recent activity"
                description="Recently updated tasks will appear here"
              />
            ) : (
              recentTasks.map((task: any) => (
                <Link
                  key={task.id}
                  href={`/app/tasks/${task.number}`}
                  className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-2.5 transition-all duration-200 hover:bg-accent/50 group row-hover sm:gap-3 sm:px-3"
                >
                  <TypeBadge type={task.type} className="hidden shrink-0 sm:inline-flex" />
                  <span className="shrink-0 text-xs text-muted-foreground font-mono">#{task.number}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{task.title}</span>
                  <span className="hidden shrink-0 text-xs text-muted-foreground/60 sm:inline">{formatRelativeTime(task.updated_at)}</span>
                  <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100 sm:block" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Projects */}
      <Card className="animate-fade-in-up stagger-7 min-w-0 border-border/60">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
              <FolderKanban className="h-3.5 w-3.5" />
            </div>
            Recent Projects
          </CardTitle>
          <Button variant="ghost" size="sm" asChild className="h-8 shrink-0 gap-1">
            <Link href="/app/teams">
              View all
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {recentProjects.length === 0 ? (
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              description="Create your first project to get started"
              action={
                <Button size="sm" asChild>
                  <Link href="/app/teams">New Project</Link>
                </Button>
              }
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentProjects.map((project: any) => (
                <Link
                  key={project.id}
                  href={`/app/projects/${project.slug}`}
                  className="block min-w-0 rounded-xl border border-border/60 p-4 transition-all duration-200 hover:border-primary/20 group card-hover bg-card/50"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary transition-all duration-200 group-hover:scale-110 group-hover:shadow-glow">
                      <FolderKanban className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="font-semibold text-sm group-hover:text-foreground block truncate">{project.name}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {project.team?.name ?? project.client_name ?? 'No team'}
                      </span>
                    </div>
                  </div>
                  {project.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">{project.description}</p>
                  )}
                  <div className="flex items-center gap-2 mt-3 text-[10px] text-muted-foreground/60">
                    <Clock className="h-3 w-3" />
                    {formatRelativeTime(project.created_at)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
