'use client';

import { Suspense, useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Tag, Plus, Calendar, Search, Settings, Loader2, Check, ChevronsUpDown, File as FileIcon, X, RotateCcw, ListFilter, List, ListTree, ChevronRight, ChevronDown } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { BackButton } from '@/components/shared/back-button';
import { UserAvatar } from '@/components/shared/user-avatar';
import { EmptyState } from '@/components/shared/empty-state';
import { MultiSelect } from '@/components/shared/multi-select';
import { MessageFormatToolbar } from '@/components/shared/message-format-toolbar';
import { PaginationControls } from '@/components/shared/pagination';
import { DatePicker } from '@/components/shared/date-picker';
import { StatusBadge, TypeBadge, PriorityBadge } from '@/components/shared/badges';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { usePermissions } from '@/lib/use-permissions';
import { sendPushToUser } from '@/lib/push';
import { sendNotificationEmail } from '@/lib/email-client';
import {
  getVersionStatusMeta,
  getTaskStatusMeta,
  getDefaultTaskStatuses,
  TASK_STATUSES,
  TASK_TYPES,
  TASK_PRIORITIES,
} from '@/lib/constants';
import { formatDate, cn, userLabel } from '@/lib/utils';
import {
  applyMessageFormat,
  continueMessageListOnEnter,
  getMessageFormatShortcut,
  type MessageFormat,
} from '@/lib/message-format';
import { toast } from 'sonner';
import type { Version, Task, Project, Profile, TaskStatus } from '@/lib/types';

const ALL_TASK_STATUSES = TASK_STATUSES.map((s) => s.value as TaskStatus);

function parseStatusFilter(raw: string | null, defaults: TaskStatus[] | null): TaskStatus[] {
  if (!raw || raw === 'all' || raw === 'default') return defaults ?? ALL_TASK_STATUSES;
  const values = raw
    .split(',')
    .filter((value): value is TaskStatus => ALL_TASK_STATUSES.includes(value as TaskStatus));
  return values.length ? values : ALL_TASK_STATUSES;
}

export default function VersionDetailPage() {
  return (
    <Suspense fallback={null}>
      <VersionDetailContent />
    </Suspense>
  );
}

function VersionDetailContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile } = useAuth();
  const { can: canPlatform } = usePermissions({ scope: 'platform' });
  const projectSlug = params.slug as string;
  const versionSlug = params.versionSlug as string;

  const [version, setVersion] = useState<Version | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [selectedStatuses, setSelectedStatuses] = useState<TaskStatus[]>(() =>
    parseStatusFilter(searchParams.get('status'), getDefaultTaskStatuses(profile?.role))
  );
  const [statusDefaults, setStatusDefaults] = useState<TaskStatus[] | null>(() =>
    getDefaultTaskStatuses(profile?.role)
  );
  const initialStatusParamRef = useRef(searchParams.get('status'));
  const filterTouchedRef = useRef(false);
  const [filterType, setFilterType] = useState<string>(() => searchParams.get('type') ?? 'all');
  const [filterPriority, setFilterPriority] = useState<string>(() => searchParams.get('priority') ?? 'all');
  const [filterAssignee, setFilterAssignee] = useState<string>(() => searchParams.get('assignee') ?? 'all');
  const [taskView, setTaskView] = useState<'active' | 'deleted'>(() => (searchParams.get('view') === 'deleted' ? 'deleted' : 'active'));
  const [taskLayout, setTaskLayout] = useState<'flat' | 'structured'>(() => (searchParams.get('layout') === 'flat' ? 'flat' : 'structured'));
  const [collapsedTasks, setCollapsedTasks] = useState<Set<string>>(new Set());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editReleaseDate, setEditReleaseDate] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(() => {
    const p = Number.parseInt(searchParams.get('page') ?? '1', 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });
  const PAGE_SIZE = 10;

  const updateParams = useCallback(
    (updates: Record<string, string>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === 'all') sp.delete(key);
        else sp.set(key, value);
      }
      const qs = sp.toString();
      router.replace(`${window.location.pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [searchParams, router]
  );

  const applyStatuses = useCallback(
    (next: TaskStatus[]) => {
      filterTouchedRef.current = true;
      const ordered = ALL_TASK_STATUSES.filter((status) => next.includes(status));
      const values = ordered.length ? ordered : ALL_TASK_STATUSES;
      setSelectedStatuses(values);
      setPage(1);
      updateParams({
        status: values.length === ALL_TASK_STATUSES.length ? '' : values.join(','),
        page: '',
      });
    },
    [updateParams]
  );

  const toggleStatus = (status: TaskStatus) => {
    applyStatuses(
      selectedStatuses.includes(status)
        ? selectedStatuses.filter((s) => s !== status)
        : [...selectedStatuses, status]
    );
  };

  const changePage = useCallback(
    (next: number) => {
      const safe = Math.max(1, next);
      setPage(safe);
      updateParams({ page: safe > 1 ? String(safe) : '' });
    },
    [updateParams]
  );

  // Keep local page and layout in sync when the URL changes (back/forward, direct link)
  useEffect(() => {
    const p = Number.parseInt(searchParams.get('page') ?? '1', 10);
    const next = Number.isFinite(p) && p > 0 ? p : 1;
    setPage((prev) => (prev === next ? prev : next));
    setTaskLayout(searchParams.get('layout') === 'flat' ? 'flat' : 'structured');
  }, [searchParams]);

  // New task modal state
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskComment, setTaskComment] = useState('');
  const [taskType, setTaskType] = useState('task');
  const [taskPriority, setTaskPriority] = useState('medium');
  const [taskAssigneeId, setTaskAssigneeId] = useState('none');
  const [taskCcIds, setTaskCcIds] = useState<string[]>([]);
  const [taskAssigneeOpen, setTaskAssigneeOpen] = useState(false);
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskCreating, setTaskCreating] = useState(false);
  const [taskCommentFiles, setTaskCommentFiles] = useState<{ file: File; url: string }[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionOpen, setMentionOpen] = useState(false);
  const taskCommentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const taskCommentFileInputRef = useRef<HTMLInputElement>(null);
  const [members, setMembers] = useState<Profile[]>([]);

  const fetchData = useCallback(async () => {
    if (!user) return;

    const { data: projectData } = await platform
      .from('projects')
      .select('*')
      .eq('slug', projectSlug)
      .maybeSingle();
    setProject(projectData as Project | null);
    if (!projectData) {
      setLoading(false);
      return;
    }

    const { data: versionData } = await platform
      .from('versions')
      .select('*')
      .eq('project_id', projectData.id)
      .eq('slug', versionSlug)
      .maybeSingle();
    setVersion(versionData as Version | null);
    if (!versionData) {
      setLoading(false);
      return;
    }

    const taskSelect = '*, project:projects(*), version:versions(*), assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)';
    const [{ data: activeTasksData }, { data: deletedTasksData }] = await Promise.all([
      platform
        .from('tasks')
        .select(taskSelect)
        .eq('version_id', versionData.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false }),
      platform
        .from('tasks')
        .select(taskSelect)
        .eq('version_id', versionData.id)
        .not('deleted_at', 'is', null)
        .order('created_at', { ascending: false }),
    ]);

    setTasks([
      ...((activeTasksData as unknown as Task[]) ?? []),
      ...((deletedTasksData as unknown as Task[]) ?? []),
    ]);

    // Fetch project members for the assignee picker (includes owner)
    const { data: membersData } = await platform
      .from('project_members')
      .select('role, profile:profiles(*)')
      .eq('project_id', projectData.id);
    const memberProfiles = (membersData?.map((m: any) => m.profile) as unknown as Profile[]) ?? [];
    const projectRole = (membersData as Array<{ role?: string; profile?: Profile }> | null)?.find(
      (m) => m.profile?.id === user.id
    )?.role ?? null;

    let teamRole: string | null = null;
    if (projectData.team_id) {
      const { data: teamMembersData } = await platform
        .from('team_members')
        .select('role, profile:profiles(*)')
        .eq('team_id', projectData.team_id);
      for (const row of (teamMembersData ?? []) as Array<{ role?: string; profile?: Profile }>) {
        if (row.profile?.id === user.id) teamRole = row.role ?? null;
        if (row.profile && !memberProfiles.some((p) => p.id === row.profile!.id)) {
          memberProfiles.push(row.profile);
        }
      }
    }

    // Project role wins, then team role, then the user's global role.
    setStatusDefaults(getDefaultTaskStatuses(projectRole ?? teamRole ?? profile?.role));
    const { data: ownerData } = await platform.from('profiles').select('*').eq('id', projectData.owner_id).maybeSingle();
    if (ownerData && !memberProfiles.some((p: any) => p.id === ownerData.id)) {
      memberProfiles.push(ownerData as Profile);
    }
    setMembers(memberProfiles);

    setLoading(false);
  }, [user, profile?.role, projectSlug, versionSlug]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Apply the role-based default only until the user picks statuses themselves.
  useEffect(() => {
    if (filterTouchedRef.current) return;
    const raw = initialStatusParamRef.current;
    if (raw && raw !== 'all' && raw !== 'default') return;
    setSelectedStatuses(raw === 'all' ? ALL_TASK_STATUSES : statusDefaults ?? ALL_TASK_STATUSES);
  }, [statusDefaults]);

  const isSuperAdmin = canPlatform('task.restore');
  const showDeleted = isSuperAdmin && taskView === 'deleted';
  const pool = showDeleted ? tasks.filter((t: any) => t.deleted_at) : tasks.filter((t: any) => !t.deleted_at);

  const statusLabel =
    selectedStatuses.length === ALL_TASK_STATUSES.length
      ? 'All Statuses'
      : selectedStatuses.length <= 2
        ? selectedStatuses.map((s) => getTaskStatusMeta(s).label).join(', ')
        : `${selectedStatuses.length} statuses`;

  const filtered = pool.filter((t: any) => {
    const matchesSearch = t.title.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = selectedStatuses.includes(t.status as TaskStatus);
    const matchesType = filterType === 'all' || t.type === filterType;
    const matchesPriority = filterPriority === 'all' || t.priority === filterPriority;
    const matchesAssignee =
      filterAssignee === 'all' ||
      (filterAssignee === 'unassigned' && !t.assignee_id) ||
      t.assignee?.email === filterAssignee;
    return matchesSearch && matchesStatus && matchesType && matchesPriority && matchesAssignee;
  });

  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  // Structured view: Story -> Task -> Subtask using task.parent_id.
  const filteredIds = new Set(filtered.map((t: any) => t.id as string));
  const childrenByParent = new Map<string, any[]>();
  const treeRoots: any[] = [];
  for (const task of filtered as any[]) {
    const parentId = task.parent_id && filteredIds.has(task.parent_id) ? task.parent_id : null;
    if (parentId) {
      const list = childrenByParent.get(parentId) ?? [];
      list.push(task);
      childrenByParent.set(parentId, list);
    } else {
      treeRoots.push(task);
    }
  }
  const toggleTaskCollapsed = (id: string) => {
    setCollapsedTasks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  useEffect(() => {
    // Wait for the task list to load; otherwise an empty list would
    // immediately clamp page 2+ back to page 1 and wipe the URL param.
    if (!loading && page > totalPages) changePage(1);
  }, [loading, page, totalPages, changePage]);

  // Assignees derived from the actual task list (includes non-member assignees)
  const assignees = Array.from(
    new Map(
      tasks
        .filter((t: any) => t.assignee)
        .map((t: any) => [t.assignee!.id, t.assignee!])
    ).values()
  );

  const restoreTask = async (id: string) => {
    const { error } = await platform
      .from('tasks')
      .update({ deleted_at: null, deleted_by: null })
      .eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success('Task restored');
    setTasks((prev) => prev.map((t: any) => (t.id === id ? { ...t, deleted_at: null, deleted_by: null } : t)));
  };

  const renderStructuredTask = (task: any, depth: number) => {
    const children = childrenByParent.get(task.id) ?? [];
    const collapsed = collapsedTasks.has(task.id);
    const rowContent = (
      <>
        <TypeBadge type={task.type} />
        <span className="shrink-0 text-xs text-muted-foreground">#{task.number}</span>
        <span
          className={`text-sm order-first basis-full truncate sm:order-none sm:basis-auto sm:flex-1 ${
            task.deleted_at ? 'line-through text-muted-foreground' : ''
          }`}
        >
          {task.title}
        </span>
        <PriorityBadge priority={task.priority} />
        {task.assignee && <UserAvatar profile={task.assignee} className="hidden h-6 w-6 sm:block" />}
        <StatusBadge status={task.status} />
      </>
    );

    return (
      <div key={task.id} className="space-y-1">
        <div
          className={`flex items-center gap-1 rounded-lg border border-transparent hover:border-border hover:bg-secondary/40 hover:shadow-soft ${
            depth > 0 ? 'border-l border-border/60 py-0.5 pl-2' : ''
          }`}
          style={depth > 0 ? { marginLeft: `${depth * 16}px` } : undefined}
        >
          {children.length > 0 ? (
            <button
              type="button"
              className="flex h-7 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
              aria-label={collapsed ? `Expand ${task.title}` : `Collapse ${task.title}`}
              onClick={() => toggleTaskCollapsed(task.id)}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <Link
            href={`/app/tasks/${task.number}`}
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2 px-2 py-2.5 transition-colors sm:gap-3"
          >
            {rowContent}
          </Link>
          {showDeleted && (
            <Button
              variant="ghost"
              size="sm"
              className="mr-2 shrink-0 text-muted-foreground"
              onClick={() => restoreTask(task.id)}
            >
              <RotateCcw className="mr-1 h-4 w-4" />
              Restore
            </Button>
          )}
        </div>
        {!collapsed && children.length > 0 && (
          <div className="space-y-1">
            {children.map((child: any) => renderStructuredTask(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const saveVersion = async () => {
    if (!editName.trim()) {
      toast.error('Version name is required');
      return;
    }
    setSaving(true);
    const { error } = await platform
      .from('versions')
      .update({
        name: editName.trim(),
        description: editDescription.trim() || null,
        release_date: editReleaseDate || null,
        status: editStatus,
      })
      .eq('id', version?.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
    } else {
      setSettingsOpen(false);
      await fetchData();
      toast.success('Version updated');
    }
  };

  const isImageAttachment = (t: string) => t.startsWith('image/');
  const isVideoAttachment = (t: string) => t.startsWith('video/');
  const isMarkdownAttachment = (t: string, name: string) =>
    t === 'text/markdown' || t === 'text/x-markdown' || t === 'application/markdown' || /\.(md|markdown)$/i.test(name);

  const applyTaskCommentFiles = (files: File[]) => {
    const accepted: { file: File; url: string }[] = [];
    for (const file of files) {
      const ok =
        file.type.startsWith('image/') ||
        file.type.startsWith('video/') ||
        file.type === 'application/pdf' ||
        isMarkdownAttachment(file.type, file.name);
      if (!ok) {
        toast.error(`${file.name}: only images, videos, PDF and Markdown (.md) files are allowed`);
        continue;
      }
      if (file.size > 50 * 1024 * 1024) {
        toast.error(`${file.name} is too large (max 50 MB)`);
        continue;
      }
      accepted.push({ file, url: URL.createObjectURL(file) });
    }
    if (accepted.length) setTaskCommentFiles((prev) => [...prev, ...accepted]);
  };

  const removeTaskCommentFile = (index: number) => {
    const target = taskCommentFiles[index];
    if (target) URL.revokeObjectURL(target.url);
    setTaskCommentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const clearTaskCommentFiles = () => {
    taskCommentFiles.forEach((attachment) => URL.revokeObjectURL(attachment.url));
    setTaskCommentFiles([]);
  };

  const handleTaskCommentPaste = (e: React.ClipboardEvent<HTMLElement>) => {
    let files = Array.from(e.clipboardData.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (!files.length) {
      files = Array.from(e.clipboardData.items)
        .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter((f): f is File => !!f);
    }
    if (!files.length) return;
    e.preventDefault();
    const named = files.map((file, index) => {
      if (/\.[a-z0-9]+$/i.test(file.name)) return file;
      const ext = (file.type.split('/')[1] ?? 'png').replace('jpeg', 'jpg');
      return new File([file], `pasted-image-${Date.now()}-${index}.${ext}`, { type: file.type });
    });
    applyTaskCommentFiles(named);
  };

  const taskMentionCandidates = members.filter((m: any) => {
    const q = (mentionQuery ?? '').toLowerCase();
    return (m.full_name ?? '').toLowerCase().includes(q) || m.email.toLowerCase().includes(q);
  });

  const handleTaskCommentChange = (value: string) => {
    setTaskComment(value);
    const caret = taskCommentTextareaRef.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const atIdx = before.lastIndexOf('@');
    if (atIdx !== -1 && atIdx === before.length - 1) {
      setMentionQuery('');
      setMentionIndex(0);
      setMentionOpen(true);
    } else if (atIdx !== -1 && /^[a-zA-Z0-9._-]*$/.test(before.slice(atIdx + 1))) {
      setMentionQuery(before.slice(atIdx + 1));
      setMentionIndex(0);
      setMentionOpen(true);
    } else {
      setMentionOpen(false);
    }
  };

  const insertTaskMention = (m: Profile) => {
    const el = taskCommentTextareaRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? taskComment.length;
    const before = taskComment.slice(0, caret);
    const atIdx = before.lastIndexOf('@');
    const after = taskComment.slice(caret);
    const name = m.full_name ?? m.email;
    const next = `${before.slice(0, atIdx)}@${name} ${after}`;
    setTaskComment(next);
    setMentionOpen(false);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      const pos = atIdx + name.length + 2;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  };

  const applyTaskCommentFormatting = (format: MessageFormat, linkUrl?: string) => {
    const el = taskCommentTextareaRef.current;
    if (!el) return;
    let resolvedLink = linkUrl;
    if (format === 'link' && !resolvedLink) {
      const entered = window.prompt('Link URL (https://...)', 'https://');
      if (!entered?.trim()) return;
      resolvedLink = entered.trim();
    }
    const result = applyMessageFormat(
      taskComment,
      el.selectionStart ?? taskComment.length,
      el.selectionEnd ?? taskComment.length,
      format,
      resolvedLink
    );
    setTaskComment(result.value);
    requestAnimationFrame(() => {
      const current = taskCommentTextareaRef.current;
      if (!current) return;
      current.focus();
      current.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  const handleTaskCommentKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex(Math.min(mentionIndex + 1, taskMentionCandidates.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex(Math.max(mentionIndex - 1, 0));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (taskMentionCandidates[mentionIndex]) {
          e.preventDefault();
          insertTaskMention(taskMentionCandidates[mentionIndex]);
        }
      } else if (e.key === 'Escape') {
        setMentionOpen(false);
      }
      return;
    }
    const format = getMessageFormatShortcut(e);
    if (format) {
      e.preventDefault();
      applyTaskCommentFormatting(format);
      return;
    }
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      const el = taskCommentTextareaRef.current;
      if (el) {
        const result = continueMessageListOnEnter(
          taskComment,
          el.selectionStart ?? taskComment.length,
          el.selectionEnd ?? taskComment.length
        );
        if (result) {
          e.preventDefault();
          setTaskComment(result.value);
          requestAnimationFrame(() => {
            const current = taskCommentTextareaRef.current;
            if (!current) return;
            current.focus();
            current.setSelectionRange(result.selectionStart, result.selectionEnd);
          });
          return;
        }
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      createTask();
    }
  };

  const createTask = async () => {
    if (!user || !project || !version) return;
    if (!taskTitle.trim()) {
      toast.error('Task title is required');
      return;
    }
    setTaskCreating(true);

    // number is assigned by the tasks_number_seq sequence
    const { data, error } = await platform
      .from('tasks')
      .insert({
        title: taskTitle.trim(),
        project_id: project.id,
        version_id: version.id,
        type: taskType,
        priority: taskPriority,
        assignee_id: taskAssigneeId === 'none' ? null : taskAssigneeId,
        reporter_id: user.id,
        due_date: taskDueDate || null,
      })
      .select()
      .single();

    if (error) {
      toast.error(error.message);
      setTaskCreating(false);
      return;
    }

    try {
      const commentText = taskComment.trim();
      const attachments = taskCommentFiles.map((attachment) => attachment.file);
      const attachmentLabel = attachments.length > 1 ? 'Sent attachments' : 'Sent an attachment';
      if (commentText || attachments.length > 0) {
        const uploaded: { path: string; type: string | null; name: string }[] = [];
        for (const file of attachments) {
          const ext = file.name.split('.').pop() ?? 'png';
          const fileType = file.type || (isMarkdownAttachment('', file.name) ? 'text/markdown' : null);
          const storageName = `${project.id}/${data.id}/comments/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
          const { error: uploadError } = await platform.storage
            .from('task-screenshots')
            .upload(storageName, file, {
              contentType: fileType ?? undefined,
              cacheControl: '3600',
            });
          if (uploadError) throw uploadError;
          uploaded.push({ path: storageName, type: fileType, name: file.name });
        }

        const singleAttachment = uploaded.length === 1 ? uploaded[0] : null;
        const { error: commentErr } = await platform.from('comments').insert({
          task_id: data.id,
          user_id: user.id,
          message: uploaded.length === 0 ? commentText : commentText || 'Attachment',
          image_path:
            uploaded.length === 0
              ? null
              : uploaded.length === 1
                ? uploaded[0].path
                : JSON.stringify(uploaded),
          file_type: singleAttachment?.type ?? null,
          file_name: singleAttachment?.name ?? null,
        });
        if (commentErr) throw commentErr;

        const projectSuffix = ` · ${project.name}`;
        const mentioned = members.filter(
          (m) => m.id !== user.id && commentText.includes(`@${m.full_name ?? m.email}`)
        );
        for (const m of mentioned) {
          const title = `${profile?.full_name ?? profile?.email} mentioned you in #${data.number}${projectSuffix}`;
          await platform.from('notifications').insert({
            user_id: m.id,
            actor_id: user.id,
            project_id: project.id,
            type: 'mention',
            title,
            body: commentText.slice(0, 100) || attachmentLabel,
            link: `/app/tasks/${data.number}`,
            priority: taskPriority,
          });
          sendNotificationEmail(
            m.email,
            title,
            commentText.slice(0, 200) || attachmentLabel,
            `${window.location.origin}/app/tasks/${data.number}`
          );
          sendPushToUser(m.id, title, commentText.slice(0, 100) || attachmentLabel, `/app/tasks/${data.number}`);
        }
      }

      await platform.from('activity_logs').insert({
        project_id: project.id,
        task_id: data.id,
        user_id: user.id,
        action: `created ${taskType}`,
        entity_type: 'task',
        entity_id: data.id,
      });

      if (taskAssigneeId !== 'none' && taskAssigneeId !== user.id) {
        await platform.from('notifications').insert({
          user_id: taskAssigneeId,
          actor_id: user.id,
          project_id: project.id,
          type: 'task_assigned',
          title: `New ${taskType} assigned: #${data.number} · ${project.name}`,
          body: taskTitle.trim(),
          link: `/app/tasks/${data.number}`,
          priority: taskPriority,
        });
        sendPushToUser(
          taskAssigneeId,
          `New ${taskType} assigned: #${data.number} · ${project.name}`,
          taskTitle.trim(),
          `/app/tasks/${data.number}`
        );
      }

      if (taskCcIds.length) {
        const ccResults = await Promise.all(
          taskCcIds.map((userId) =>
            platform.from('task_cc').insert({ task_id: data.id, user_id: userId })
          )
        );
        if (ccResults.some((result) => result.error)) {
          toast.error('Task created, but some CC recipients could not be added');
        }
        try {
          for (const userId of taskCcIds) {
            if (userId === user.id) continue;
            const person = members.find((member) => member.id === userId);
            const title = `Added as CC: #${data.number} · ${project.name}`;
            await platform.from('notifications').insert({
              user_id: userId,
              actor_id: user.id,
              project_id: project.id,
              type: 'cc_added',
              title,
              body: taskTitle.trim(),
              link: `/app/tasks/${data.number}`,
              priority: taskPriority,
            });
            if (person) {
              sendNotificationEmail(
                person.email,
                title,
                taskTitle.trim(),
                `${window.location.origin}/app/tasks/${data.number}`
              );
            }
            sendPushToUser(userId, title, taskTitle.trim(), `/app/tasks/${data.number}`);
          }
        } catch {
          // Task and CC list are saved; notifications are best-effort.
        }
      }

      setTaskModalOpen(false);
      setTaskTitle('');
      setTaskComment('');
      clearTaskCommentFiles();
      setMentionOpen(false);
      setMentionQuery(null);
      setTaskType('task');
      setTaskPriority('medium');
      setTaskAssigneeId('none');
      setTaskCcIds([]);
      setTaskDueDate('');
      await fetchData();
      toast.success('Task created');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Task created but setup failed');
    }
    setTaskCreating(false);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!version) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Version not found.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href={`/app/projects/${projectSlug}`}>Back to Project</Link>
        </Button>
      </div>
    );
  }

  const vMeta = getVersionStatusMeta(version.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 animate-fade-in-up sm:flex-row sm:items-center">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <BackButton fallbackHref={`/app/projects/${projectSlug}`} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Tag className="h-[18px] w-[18px]" />
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight truncate">{version.name}</h1>
              <Badge
                variant="outline"
                className={`text-xs shrink-0 bg-${vMeta.color}-500/10 text-${vMeta.color}-600 dark:text-${vMeta.color}-400 border-${vMeta.color}-500/20`}
              >
                {vMeta.label}
              </Badge>
            </div>
            {project && (
              <p className="text-sm text-muted-foreground mt-1 truncate">
                <Link href={`/app/projects/${projectSlug}`} className="hover:underline">
                  {project.name}
                </Link>
              </p>
            )}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => {
            setEditName(version.name);
            setEditDescription(version.description ?? '');
            setEditReleaseDate(version.release_date ?? '');
            setEditStatus(version.status);
            setSettingsOpen(true);
          }}>
            <Settings className="h-4 w-4 mr-2" />
            Settings
          </Button>
          <Button className="w-full sm:w-auto" onClick={() => setTaskModalOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            New Task
          </Button>
        </div>
      </div>

      {/* New Task modal */}
      <Dialog open={taskModalOpen} onOpenChange={setTaskModalOpen}>
        <DialogContent
          className="max-w-lg max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
          onPaste={handleTaskCommentPaste}
        >
          <DialogHeader>
            <DialogTitle>New Task in {version.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 min-w-0 overflow-y-auto min-h-0">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Fix login page styling"
                autoFocus
              />
            </div>
            <div className="space-y-2 min-w-0">
              <label className="text-sm font-medium block">Comment</label>
              {taskCommentFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {taskCommentFiles.map((attachment, index) => (
                    <div key={`${attachment.file.name}-${index}`} className="relative max-w-full">
                      {isImageAttachment(attachment.file.type) ? (
                        <img
                          src={attachment.url}
                          alt={attachment.file.name}
                          className="h-24 w-24 object-cover rounded-lg border border-border"
                        />
                      ) : isVideoAttachment(attachment.file.type) ? (
                        <video
                          src={attachment.url}
                          className="h-28 rounded-lg border border-border"
                          controls
                          muted
                        />
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2">
                          <FileIcon className="h-8 w-8 text-muted-foreground shrink-0" />
                          <span className="text-sm font-medium truncate min-w-0 max-w-[200px]">{attachment.file.name}</span>
                        </div>
                      )}
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute -top-2 -right-2 h-6 w-6"
                        onClick={() => removeTaskCommentFile(index)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <div className="relative">
                <MessageFormatToolbar
                  className="mb-1.5"
                  value={taskComment}
                  onChange={setTaskComment}
                  textareaRef={taskCommentTextareaRef}
                  aiProjectId={project?.id}
                  onFormat={(format, linkUrl) => applyTaskCommentFormatting(format, linkUrl)}
                />
                <Textarea
                  ref={taskCommentTextareaRef}
                  value={taskComment}
                  onChange={(e) => handleTaskCommentChange(e.target.value)}
                  onKeyDown={handleTaskCommentKeyDown}
                  rows={3}
                  placeholder="Add a comment... use @ to mention, Ctrl+B bold, Ctrl+I italic"
                />
                {mentionOpen && taskMentionCandidates.length > 0 && (
                  <div className="absolute bottom-full mb-2 w-72 rounded-xl border border-border bg-popover shadow-elevated z-20 overflow-hidden animate-fade-in-scale">
                    <p className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider border-b border-border/60">
                      Mention someone
                    </p>
                    <div className="max-h-48 overflow-y-auto p-1">
                      {taskMentionCandidates.map((m, i) => (
                        <button
                          key={m.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertTaskMention(m);
                          }}
                          onMouseEnter={() => setMentionIndex(i)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${
                            i === mentionIndex ? 'bg-accent text-accent-foreground' : ''
                          }`}
                        >
                          <UserAvatar profile={m} className="h-6 w-6 shrink-0" />
                          <span className="flex flex-col min-w-0">
                            <span className="truncate">{m.full_name ?? m.email}</span>
                            {m.full_name && (
                              <span className="text-[11px] text-muted-foreground truncate">{m.email}</span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={taskCommentFileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*,application/pdf,.md,.markdown,text/markdown"
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length) applyTaskCommentFiles(files);
                    if (taskCommentFileInputRef.current) taskCommentFileInputRef.current.value = '';
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => taskCommentFileInputRef.current?.click()}
                >
                  <FileIcon className="h-4 w-4 mr-2" />
                  Attach
                </Button>
                {taskCommentFiles.length > 0 && (
                  <span className="text-xs text-muted-foreground truncate min-w-0 flex-1">
                    {taskCommentFiles.length} file{taskCommentFiles.length === 1 ? '' : 's'} attached
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Type</label>
                <Select value={taskType} onValueChange={setTaskType}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((t: any) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Priority</label>
                <Select value={taskPriority} onValueChange={setTaskPriority}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((p: any) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Owner</label>
                <Popover open={taskAssigneeOpen} onOpenChange={setTaskAssigneeOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={taskAssigneeOpen}
                      className="w-full justify-between font-normal"
                    >
                      {taskAssigneeId !== 'none'
                        ? members.find((m: any) => m.id === taskAssigneeId)?.full_name ??
                          members.find((m: any) => m.id === taskAssigneeId)?.email
                        : 'Unassigned'}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Search members..." />
                      <CommandList className="max-h-56 overflow-y-auto">
                        <CommandEmpty>No member found.</CommandEmpty>
                        <CommandGroup>
                          <CommandItem
                            value="unassigned"
                            onSelect={() => {
                              setTaskAssigneeId('none');
                              setTaskAssigneeOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                taskAssigneeId === 'none' ? 'opacity-100' : 'opacity-0'
                              )}
                            />
                            Unassigned
                          </CommandItem>
                          {members.map((m: any) => (
                            <CommandItem
                              key={m.id}
                              value={`${m.full_name ?? ''} ${m.email}`}
                              onSelect={() => {
                                setTaskAssigneeId(m.id);
                                setTaskAssigneeOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  taskAssigneeId === m.id ? 'opacity-100' : 'opacity-0'
                                )}
                              />
                              <UserAvatar profile={m} className="h-6 w-6 mr-2" />
                              <span className="flex flex-col min-w-0">
                                <span className="truncate text-sm">{m.full_name ?? m.email}</span>
                                {m.full_name && (
                                  <span className="text-[11px] text-muted-foreground truncate">{m.email}</span>
                                )}
                              </span>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Due Date</label>
                <DatePicker
                  value={taskDueDate}
                  onChange={setTaskDueDate}
                  placeholder="No due date"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">CC</label>
              <MultiSelect
                options={members.map((member) => ({
                  value: member.id,
                  label: userLabel(member),
                }))}
                selected={taskCcIds}
                onChange={setTaskCcIds}
                placeholder="Add teammates to CC..."
                searchPlaceholder="Search members..."
                emptyText="No members found."
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={createTask} disabled={taskCreating}>
              {taskCreating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Version Settings</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                rows={4}
                placeholder="What's in this version..."
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Release Date</label>
                <DatePicker
                  value={editReleaseDate}
                  onChange={setEditReleaseDate}
                  placeholder="No release date"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Status</label>
                <Select value={editStatus} onValueChange={setEditStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="released">Released</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setSettingsOpen(false)}>Cancel</Button>
              <Button onClick={saveVersion} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Save Changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {version.description && (
        <p className="text-sm text-muted-foreground">{version.description}</p>
      )}

      {version.release_date && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Calendar className="h-4 w-4" />
          Release date: {formatDate(version.release_date)}
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center animate-fade-in-up stagger-1">
        <div className="relative col-span-2 sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search tasks..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
              updateParams({ q: e.target.value, page: '' });
            }}
            className="pl-9 h-9"
          />
        </div>
        <div className="col-span-2 inline-flex w-fit items-center rounded-lg border border-border bg-muted/30 p-0.5">
          <Button
            type="button"
            variant={taskLayout === 'flat' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              setTaskLayout('flat');
              updateParams({ layout: 'flat' });
            }}
          >
            <List className="h-3.5 w-3.5" />
            Unstructured
          </Button>
          <Button
            type="button"
            variant={taskLayout === 'structured' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-8 gap-1.5 px-2.5 text-xs"
            onClick={() => {
              setTaskLayout('structured');
              updateParams({ layout: '' });
            }}
          >
            <ListTree className="h-3.5 w-3.5" />
            Structured
          </Button>
        </div>
        {isSuperAdmin && (
          <Select
            value={showDeleted ? 'deleted' : 'active'}
            onValueChange={(v) => {
              setTaskView(v as 'active' | 'deleted');
              setPage(1);
              updateParams({ view: v === 'deleted' ? 'deleted' : '', page: '' });
            }}
          >
            <SelectTrigger className="h-9 w-full sm:w-36">
              <SelectValue placeholder="View" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active Tasks</SelectItem>
              <SelectItem value="deleted">Deleted Tasks</SelectItem>
            </SelectContent>
          </Select>
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" className="h-9 w-full justify-between gap-2 sm:w-40">
              <span className="truncate">{statusLabel}</span>
              <ListFilter className="h-3.5 w-3.5 shrink-0 opacity-60" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 p-2">
            <div className="flex items-center justify-between px-1 pb-1.5">
              <span className="text-xs font-medium">Statuses</span>
              <div className="flex gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-1.5 text-[11px]"
                  onClick={() => applyStatuses(ALL_TASK_STATUSES)}
                >
                  All
                </Button>
                {statusDefaults && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => applyStatuses(statusDefaults)}
                  >
                    My role
                  </Button>
                )}
              </div>
            </div>
            <div className="space-y-0.5">
              {TASK_STATUSES.map((s: any) => (
                <div key={s.value} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-accent">
                  <Checkbox
                    checked={selectedStatuses.includes(s.value as TaskStatus)}
                    onCheckedChange={() => toggleStatus(s.value as TaskStatus)}
                    aria-label={`Filter by ${s.label}`}
                  />
                  <button
                    type="button"
                    className="flex-1 text-left text-sm"
                    onClick={() => toggleStatus(s.value as TaskStatus)}
                  >
                    {s.label}
                  </button>
                </div>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Select
          value={filterType}
          onValueChange={(v) => {
            setFilterType(v);
            setPage(1);
            updateParams({ type: v, page: '' });
          }}
        >
          <SelectTrigger className="h-9 w-full sm:w-32">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            {TASK_TYPES.map((t: any) => (
              <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filterPriority}
          onValueChange={(v) => {
            setFilterPriority(v);
            setPage(1);
            updateParams({ priority: v, page: '' });
          }}
        >
          <SelectTrigger className="h-9 w-full sm:w-36">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Priorities</SelectItem>
            {TASK_PRIORITIES.map((p: any) => (
              <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={filterAssignee}
          onValueChange={(v) => {
            setFilterAssignee(v);
            setPage(1);
            updateParams({ assignee: v, page: '' });
          }}
        >
          <SelectTrigger className="h-9 w-full sm:w-40">
            <SelectValue placeholder="Owner" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Owners</SelectItem>
            <SelectItem value="unassigned">Unassigned</SelectItem>
            {assignees.map((m: any) => (
              <SelectItem key={m.id} value={m.email}>{userLabel(m)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Task list */}
      {filtered.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <EmptyState
              icon={Tag}
              title={
                showDeleted
                  ? 'No deleted tasks'
                  : tasks.filter((t: any) => !t.deleted_at).length === 0
                    ? 'No tasks yet'
                    : 'No tasks match filters'
              }
              description={
                showDeleted
                  ? 'Deleted tasks from this version will appear here for Super Admin'
                  : tasks.filter((t: any) => !t.deleted_at).length === 0
                    ? 'Create a task for this version'
                    : 'Try adjusting your filters'
              }
              action={
                !showDeleted && tasks.filter((t: any) => !t.deleted_at).length === 0 ? (
                  <Button size="sm" onClick={() => setTaskModalOpen(true)}>
                    New Task
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        </Card>
      ) : taskLayout === 'structured' ? (
        <div className="space-y-1">
          {treeRoots.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No tasks match filters</p>
          ) : (
            treeRoots.map((task: any) => renderStructuredTask(task, 0))
          )}
        </div>
      ) : (
        <div className="space-y-1">
          {pageItems.map((task: any) => {
            const row = (
              <>
                <TypeBadge type={task.type} />
                <span className="text-xs text-muted-foreground shrink-0">#{task.number}</span>
                <span
                  className={`text-sm order-first basis-full truncate sm:order-none sm:basis-auto sm:flex-1 ${
                    task.deleted_at ? 'line-through text-muted-foreground' : ''
                  }`}
                >
                  {task.title}
                </span>
                <PriorityBadge priority={task.priority} />
                {task.assignee && <UserAvatar profile={task.assignee} className="hidden sm:block h-6 w-6" />}
                <StatusBadge status={task.status} />
              </>
            );
            if (showDeleted) {
              return (
                <div
                  key={task.id}
                  className="flex items-center gap-2 px-3 py-2.5 sm:py-2 rounded-lg hover:bg-secondary/50 transition-all duration-200 border border-transparent hover:border-border hover:shadow-soft"
                >
                  <Link href={`/app/tasks/${task.number}`} className="flex flex-wrap items-center gap-2 sm:gap-3 flex-1 min-w-0 row-hover">
                    {row}
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0 text-muted-foreground"
                    onClick={() => restoreTask(task.id)}
                  >
                    <RotateCcw className="h-4 w-4 mr-1" />
                    Restore
                  </Button>
                </div>
              );
            }
            return (
              <Link
                key={task.id}
                href={`/app/tasks/${task.number}`}
                className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2.5 sm:py-2 rounded-lg hover:bg-secondary/50 transition-all duration-200 border border-transparent hover:border-border hover:shadow-soft group row-hover"
              >
                {row}
              </Link>
            );
          })}
        </div>
      )}
      {taskLayout === 'flat' && (
        <PaginationControls
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={changePage}
        />
      )}
    </div>
  );
}
