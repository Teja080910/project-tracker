'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Trash2,
  Send,
  X,
  File as FileIcon,
  Loader2,
  History,
  MessageSquare,
  Calendar,
  User,
  Pencil,
  Download,
  FolderKanban,
  ChevronRight,
  Layers3,
  Flag,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Popover,
  PopoverAnchor,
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
import {
  Check,
  ChevronsUpDown,
  SmilePlus,
  RotateCcw,
  Copy,
  CornerDownRight,
  CornerUpLeft,
  ChevronDown,
  ChevronUp,
  Reply,
  Plus,
  FileText,
  Lock,
  GitBranchPlus,
  Settings,
} from 'lucide-react';
import { BackButton } from '@/components/shared/back-button';
import { UserAvatar } from '@/components/shared/user-avatar';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { StatusBadge, TypeBadge, PriorityBadge } from '@/components/shared/badges';
import { EmptyState } from '@/components/shared/empty-state';
import { FormattedMessage } from '@/components/shared/formatted-message';
import { MessageFormatToolbar } from '@/components/shared/message-format-toolbar';
import { MessageAiTools } from '@/components/shared/message-ai-tools';
import { PaginationControls } from '@/components/shared/pagination';
import { MultiSelect } from '@/components/shared/multi-select';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { DatePicker } from '@/components/shared/date-picker';
import { platform, type AiTaskCommand } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import {
  TASK_TYPES,
  TASK_PRIORITIES,
  getRoleLabel,
  canTransitionStatus,
  getTaskStatusLabelForWorkstream,
  getTaskStatusesForWorkstream,
  isTaskCommentLocked,
} from '@/lib/constants';
import { formatDate, formatRelativeTime, cn, userLabel } from '@/lib/utils';
import {
  applyMessageFormat,
  continueMessageListOnEnter,
  getMessageFormatShortcut,
  type MessageFormat,
} from '@/lib/message-format';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type { Task, Comment, CommentReaction, ActivityLog, Milestone, Profile, Project, ProjectDoc, TaskTestCase, Workstream } from '@/lib/types';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '🎉', '👀', '🙏'];
const REACTION_LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE = 10;
const SUBTASK_PAGE_SIZE = 10;
const SUBTASK_DONE_STATUSES = new Set(['released']);
const COMMENT_LOCKED_MESSAGE = 'Comments are locked because this task is closed';

export default function TaskDetailPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile } = useAuth();
  const taskParam = params.id as string;
  const tabParam = searchParams.get('tab');
  const initialDetailTab: 'comments' | 'subtasks' | 'testcases' =
    tabParam === 'subtasks' || tabParam === 'testcases' ? tabParam : 'comments';
  const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

  const [taskId, setTaskId] = useState('');

  const [task, setTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [reactions, setReactions] = useState<CommentReaction[]>([]);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [reactionDetailsFor, setReactionDetailsFor] = useState<{
    commentId: string;
    emoji: string;
  } | null>(null);
  const reactionLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionLongPressStart = useRef<{ x: number; y: number } | null>(null);
  const reactionLongPressTriggered = useRef(false);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [moveProjectId, setMoveProjectId] = useState('');
  const [moveProjectDialogOpen, setMoveProjectDialogOpen] = useState(false);
  const [moveProjectLoading, setMoveProjectLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);

  const [newComment, setNewComment] = useState('');
  const [draftReadyKey, setDraftReadyKey] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [commentLoading, setCommentLoading] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [commentFiles, setCommentFiles] = useState<{ file: File; url: string }[]>([]);
  const [previewFile, setPreviewFile] = useState<{ url: string; type: string } | null>(null);
  const [imageScale, setImageScale] = useState(1);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [editMentionQuery, setEditMentionQuery] = useState<string | null>(null);
  const [editMentionIndex, setEditMentionIndex] = useState(0);
  const [editMentionOpen, setEditMentionOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [commentEditLoading, setCommentEditLoading] = useState(false);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [deleteCommentId, setDeleteCommentId] = useState<string | null>(null);
  const [commentDeleteLoading, setCommentDeleteLoading] = useState(false);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);
  const [collapsedThreads, setCollapsedThreads] = useState<Set<string>>(new Set());
  const [deleteTaskOpen, setDeleteTaskOpen] = useState(false);
  const [deleteTaskLoading, setDeleteTaskLoading] = useState(false);
  const [workstreamMoveTarget, setWorkstreamMoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [workstreamMoveMilestones, setWorkstreamMoveMilestones] = useState<Milestone[]>([]);
  const [workstreamMoveMilestoneId, setWorkstreamMoveMilestoneId] = useState('');
  const [workstreamMoveSaving, setWorkstreamMoveSaving] = useState(false);
  const [activityPage, setActivityPage] = useState(1);
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [assigneeOpen, setAssigneeOpen] = useState(false);
  const [reporterOpen, setReporterOpen] = useState(false);
  const [taskCc, setTaskCc] = useState<Profile[]>([]);
  const [ccSaving, setCcSaving] = useState(false);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [parentTask, setParentTask] = useState<Pick<Task, 'id' | 'number' | 'title'> | null>(null);
  const [testCases, setTestCases] = useState<TaskTestCase[]>([]);
  const [linkedDocs, setLinkedDocs] = useState<ProjectDoc[]>([]);
  const [projectDocs, setProjectDocs] = useState<ProjectDoc[]>([]);
  const [docPickerOpen, setDocPickerOpen] = useState(false);
  const [docSaving, setDocSaving] = useState(false);
  const [newTestCase, setNewTestCase] = useState('');
  const [newTestCaseDescription, setNewTestCaseDescription] = useState('');
  const [editingTestCase, setEditingTestCase] = useState<string | null>(null);
  const [editTitleDraft, setEditTitleDraft] = useState('');
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskComment, setSubtaskComment] = useState('');
  const [subtaskFiles, setSubtaskFiles] = useState<{ file: File; url: string }[]>([]);
  const [subtaskType, setSubtaskType] = useState<Task['type']>('task');
  const [subtaskPriority, setSubtaskPriority] = useState<Task['priority']>('medium');
  const [subtaskAssignee, setSubtaskAssignee] = useState('none');
  const [subtaskCcIds, setSubtaskCcIds] = useState<string[]>([]);
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [subtaskCreating, setSubtaskCreating] = useState(false);
  const [subtaskFormOpen, setSubtaskFormOpen] = useState(false);
  const [subtaskSourceComment, setSubtaskSourceComment] = useState<Comment | null>(null);
  const [subtaskRemoveSource, setSubtaskRemoveSource] = useState(false);
  const [subtaskSearch, setSubtaskSearch] = useState('');
  const [subtaskStatusFilters, setSubtaskStatusFilters] = useState<string[]>([]);
  const [subtaskTypeFilters, setSubtaskTypeFilters] = useState<string[]>([]);
  const [subtaskPriorityFilters, setSubtaskPriorityFilters] = useState<string[]>([]);
  const [subtaskAssigneeFilters, setSubtaskAssigneeFilters] = useState<string[]>([]);
  const [subtaskPage, setSubtaskPage] = useState(1);
  const [detailTab, setDetailTab] = useState<'comments' | 'subtasks' | 'testcases'>(initialDetailTab);
  const ACTIVITY_PAGE_SIZE = 10;
  const ACTIVITY_PREVIEW_COUNT = 1;

  const commentImageInputRef = useRef<HTMLInputElement>(null);
  const subtaskFileInputRef = useRef<HTMLInputElement>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const editCommentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const commentsListRef = useRef<HTMLDivElement>(null);
  const markedReadRef = useRef<string | null>(null);
  const tabParamRef = useRef(tabParam);
  tabParamRef.current = tabParam;
  const commentsLocked = !!task && isTaskCommentLocked(task);
  const draftKey =
    user?.id && taskId ? `pt:task-chat-draft:${user.id}:${taskId}` : null;

  // Restore an unsent chat draft when the user returns to this task.
  useEffect(() => {
    if (!draftKey) return;
    let saved = '';
    try {
      saved = window.localStorage.getItem(draftKey) ?? '';
    } catch {
      saved = '';
    }
    setNewComment(saved);
    setDraftRestored(saved.trim().length > 0);
    setDraftReadyKey(draftKey);
  }, [draftKey]);

  // Persist the message while typing; clear it when the composer is empty.
  useEffect(() => {
    if (!draftKey || draftReadyKey !== draftKey) return;
    if (!newComment.trim()) {
      setDraftRestored(false);
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // storage unavailable
      }
      return;
    }
    try {
      window.localStorage.setItem(draftKey, newComment);
    } catch {
      // storage unavailable
    }
  }, [newComment, draftKey, draftReadyKey]);

  // A task can close while the page is open; drop any active chat drafts/actions.
  useEffect(() => {
    if (!commentsLocked) return;
    setReplyTo(null);
    setEditingCommentId(null);
    setEditingCommentText('');
    setReactionPickerFor(null);
    setReactionDetailsFor(null);
    setDeleteCommentId(null);
    setNewComment('');
  }, [commentsLocked]);

  // Keep the comment list scrolled to the latest message (scrolls only the list, never the page)
  useEffect(() => {
    const el = commentsListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length]);

  useEffect(() => {
    if (tabParam === 'comments' || tabParam === 'subtasks' || tabParam === 'testcases') {
      setDetailTab(tabParam);
    } else if (!tabParam) {
      setDetailTab('comments');
    }
  }, [tabParam]);

  const fetchTask = useCallback(async () => {
    if (!user) return;

    const query = platform
      .from('tasks')
      .select('*, project:projects(*), version:versions(*), assignee:profiles!assignee_id(*), reporter:profiles!reporter_id(*)');
    const { data: taskData } = isUuid(taskParam)
      ? await query.eq('id', taskParam).maybeSingle()
      : await query.eq('number', parseInt(taskParam, 10)).maybeSingle();
    if (!taskData) {
      setLoading(false);
      return;
    }

    const resolvedTaskId = taskData.id;
    setTaskId(resolvedTaskId);

    const task = taskData as unknown as Task;
    setTask(task);
    setEditTitle(task.title);

    // Canonical URL: /app/tasks/<number>, never the UUID.
    if (isUuid(taskParam)) {
      const activeTab = tabParamRef.current;
      const suffix = activeTab ? `?tab=${activeTab}` : '';
      router.replace(`/app/tasks/${task.number}${suffix}`, { scroll: false });
    }

    // Opening a task clears the unread notifications that point at it,
    // whether it was opened from the bell or from any other link.
    if (markedReadRef.current !== String(task.number)) {
      markedReadRef.current = String(task.number);
      void platform
        .from('notifications')
        .update({ read: true })
        .eq('user_id', user.id)
        .eq('link', `/app/tasks/${task.number}`)
        .eq('read', false);
    }

    const [commentsRes, activityRes, membersRes, milestonesRes, workstreamsRes, ownerRes, myMembershipRes, teamMembershipRes, teamMembersRes, workstreamMembersRes, subtasksRes, parentTaskRes, testCasesRes, taskDocsRes, projectDocsRes, taskCcRes, projectsRes] = await Promise.all([
      platform
        .from('comments')
        .select('*, profile:profiles(*)')
        .eq('task_id', resolvedTaskId)
        .order('created_at', { ascending: true }),
      platform
        .from('activity_logs')
        .select('*, profile:profiles(*)')
        .eq('task_id', resolvedTaskId)
        .order('created_at', { ascending: false }),
      platform
        .from('project_members')
        .select('profile:profiles(*)')
        .eq('project_id', task.project_id),
      task.workstream_id
        ? platform.from('milestones').select('*').eq('workstream_id', task.workstream_id).order('position', { ascending: true })
        : Promise.resolve({ data: [] as Milestone[] }),
      platform
        .from('workstreams')
        .select('id, project_id, parent_id, kind_key, name, slug, description, owner_id, status, workflow_template_id, start_date, due_date, position, archived_at, archived_by, created_at, updated_at')
        .eq('project_id', task.project_id)
        .order('position', { ascending: true }),
      platform.from('profiles').select('*').eq('id', task.project?.owner_id ?? '').maybeSingle(),
      platform
        .from('project_members')
        .select('role')
        .eq('project_id', task.project_id)
        .eq('user_id', user.id)
        .maybeSingle(),
      task.project?.team_id
        ? platform
            .from('team_members')
            .select('role')
            .eq('team_id', task.project.team_id)
            .eq('user_id', user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      task.project?.team_id
        ? platform
            .from('team_members')
            .select('profile:profiles(*)')
            .eq('team_id', task.project.team_id)
        : Promise.resolve({ data: [] }),
      task.workstream_id
        ? platform
            .from('workstream_members')
            .select('profile:profiles(*)')
            .eq('workstream_id', task.workstream_id)
        : Promise.resolve({ data: [] }),
      platform
        .from('tasks')
        .select('*, assignee:profiles!assignee_id(*)')
        .eq('parent_id', resolvedTaskId)
        .order('created_at', { ascending: true }),
      task.parent_id
        ? platform.from('tasks').select('id, number, title').eq('id', task.parent_id).maybeSingle()
        : Promise.resolve({ data: null }),
      platform
        .from('task_test_cases')
        .select('*')
        .eq('task_id', resolvedTaskId)
        .order('created_at'),
      platform.from('task_docs').select('*').eq('task_id', resolvedTaskId),
      platform
        .from('project_docs')
        .select('*')
        .eq('project_id', task.project_id)
        .is('archived_at', null)
        .order('title', { ascending: true }),
      platform
        .from('task_cc')
        .select('*, profile:profiles!user_id(*)')
        .eq('task_id', resolvedTaskId)
        .order('created_at', { ascending: true }),
      platform
        .from('projects')
        .select('id, name, slug, team_id, status, archived_at')
        .order('name', { ascending: true }),
    ]);

    const { data: taskPermissions } = await platform.permissions.forScope(
      task.workstream_id
        ? { scope: 'workstream', id: task.workstream_id }
        : { scope: 'project', id: task.project_id }
    );
    if (!taskPermissions.includes('task.view')) {
      setAccessDenied(true);
      setLoading(false);
      return;
    }

    setSubtasks(
      ((subtasksRes.data as unknown as Task[]) ?? []).filter((row) => !row.deleted_at)
    );
    setParentTask((parentTaskRes.data as Pick<Task, 'id' | 'number' | 'title'> | null) ?? null);
    setTestCases((testCasesRes.data as unknown as TaskTestCase[]) ?? []);
    setTaskCc(
      ((taskCcRes.data as unknown as Array<{ profile?: Profile | null }>) ?? [])
        .map((row) => row.profile)
        .filter((person): person is Profile => !!person)
    );
    const docs = (projectDocsRes.data as ProjectDoc[]) ?? [];
    setProjectDocs(docs);
    const docsById = new Map(docs.map((doc) => [doc.id, doc]));
    setLinkedDocs(
      ((taskDocsRes.data as Array<{ doc_id: string }>) ?? [])
        .map((row) => docsById.get(row.doc_id))
        .filter((doc): doc is ProjectDoc => !!doc)
    );

    const commentRows = (commentsRes.data as unknown as Comment[]) ?? [];
    let hydratedCommentRows = commentRows;
    if (commentRows.some((comment) => !comment.profile)) {
      const { data: authors } = await platform.commentAuthors.forTask(resolvedTaskId);
      const authorsById = new Map((authors ?? []).map((author) => [author.id, author]));
      hydratedCommentRows = commentRows.map((comment) =>
        comment.profile
          ? comment
          : {
              ...comment,
              profile: (authorsById.get(comment.user_id) as unknown as Profile) ?? undefined,
            }
      );
    }
    setComments(hydratedCommentRows);
    const commentIds = hydratedCommentRows.map((c: any) => c.id);
    if (commentIds.length > 0) {
      const { data: reactionRows } = await platform
        .from('comment_reactions')
        .select('*, profile:profiles(*)')
        .in('comment_id', commentIds);
      setReactions((reactionRows as CommentReaction[]) ?? []);
    } else {
      setReactions([]);
    }
    setActivityLogs((activityRes.data as unknown as ActivityLog[]) ?? []);
    const memberProfiles = (membersRes.data?.map((m: any) => m.profile) as unknown as Profile[]) ?? [];
    for (const row of (teamMembersRes.data ?? []) as Array<{ profile?: Profile }>) {
      if (row.profile && !memberProfiles.some((p) => p.id === row.profile!.id)) {
        memberProfiles.push(row.profile);
      }
    }
    for (const row of (workstreamMembersRes.data ?? []) as Array<{ profile?: Profile }>) {
      if (row.profile && !memberProfiles.some((p) => p.id === row.profile!.id)) {
        memberProfiles.push(row.profile);
      }
    }
    // Include the project owner (may not be a project_member row)
    if (ownerRes.data && !memberProfiles.some((p: any) => p.id === ownerRes.data.id)) {
      memberProfiles.push(ownerRes.data as Profile);
    }
    // Include the reporter (ticket creator) and owner so they can always be
    // mentioned and selected in the Owner/Reporter pickers.
    if (task.reporter && !memberProfiles.some((p: any) => p.id === task.reporter?.id)) {
      memberProfiles.push(task.reporter as Profile);
    }
    if (task.assignee && !memberProfiles.some((p: any) => p.id === task.assignee?.id)) {
      memberProfiles.push(task.assignee as Profile);
    }
    setMembers(memberProfiles);
    setMilestones((milestonesRes.data as Milestone[]) ?? []);
    setWorkstreams(((workstreamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at));
    setProjects(
      (((projectsRes.data as unknown as Project[]) ?? [])).filter(
        (project) => !project.archived_at && project.status !== 'archived'
      )
    );

    setLoading(false);
  }, [user?.id, taskParam, profile?.role, router]);

  useEffect(() => {
    fetchTask();
  }, [fetchTask]);

  // Realtime subscription for live comments
  useEffect(() => {
    if (!user || !taskId) return;
    const channel = platform
      .channel(`comments:${taskId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `task_id=eq.${taskId}` },
        async (payload) => {
          const raw = payload.new as unknown as Record<string, unknown>;
          const userId = (raw.user_id ?? raw.userId) as string | undefined;
          const newComment = {
            ...raw,
            user_id: userId,
            task_id: raw.task_id ?? raw.taskId,
            parent_id: raw.parent_id ?? raw.parentId ?? null,
            image_path: raw.image_path ?? raw.imagePath ?? null,
            file_type: raw.file_type ?? raw.fileType ?? null,
            file_name: raw.file_name ?? raw.fileName ?? null,
            created_at: raw.created_at ?? raw.createdAt,
            updated_at: raw.updated_at ?? raw.updatedAt,
          } as unknown as Comment;
          // Avoid duplicates: skip if this is the comment we just inserted
          const { data: profileData } = await platform
            .from('profiles')
            .select('*')
            .eq('id', userId ?? '')
            .maybeSingle();
          let author = (profileData as Profile | null) ?? null;
          if (!author && userId) {
            const { data: authors } = await platform.commentAuthors.forTask(taskId);
            author = (authors.find((item) => item.id === userId) as unknown as Profile) ?? null;
          }
          setComments((prev) => {
            if (prev.some((c: any) => c.id === newComment.id)) return prev;
            return [...prev, { ...newComment, profile: author ?? undefined }];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'comments', filter: `task_id=eq.${taskId}` },
        (payload) => {
          const old = payload.old as { id?: string };
          if (old?.id) setComments((prev) => prev.filter((c) => c.id !== old.id));
        }
      )
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comment_reactions' }, async (payload) => {
        const r = payload.new as unknown as CommentReaction;
        if (!r?.id) return;
        const { data: profileData } = await platform
          .from('profiles')
          .select('*')
          .eq('id', r.user_id)
          .maybeSingle();
        const reaction: CommentReaction = {
          ...r,
          profile: (profileData as Profile | null) ?? undefined,
        };
        setReactions((prev) => {
          const existing = prev.find((x: any) => x.id === reaction.id);
          if (existing) {
            return prev.map((x: any) => (x.id === reaction.id ? { ...x, profile: reaction.profile } : x));
          }
          return [...prev, reaction];
        });
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'comment_reactions' }, (payload) => {
        const old = payload.old as { id?: string };
        if (old?.id) setReactions((prev) => prev.filter((x: any) => x.id !== old.id));
      })
      .subscribe();

    return () => {
      platform.removeChannel(channel);
    };
  }, [user, taskId]);

  const getImageUrl = (path: string) => {
    const { data } = platform.storage.from('task-screenshots').getPublicUrl(path);
    return data.publicUrl;
  };

  const getCommentAttachments = (comment: Comment) => {
    if (!comment.image_path) return [];
    if (comment.image_path.startsWith('[')) {
      try {
        const parsed = JSON.parse(comment.image_path) as unknown;
        if (Array.isArray(parsed)) {
          return parsed
            .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
            .map((item) => ({
              path: String(item.path ?? ''),
              type: typeof item.type === 'string' ? item.type : null,
              name: typeof item.name === 'string' ? item.name : null,
            }))
            .filter((item) => item.path);
        }
      } catch {
        // fall through and treat as a single attachment path
      }
    }
    return [{ path: comment.image_path, type: comment.file_type, name: comment.file_name }];
  };

  const isImageType = (t: string | null) => !!t && t.startsWith('image/');
  const isVideoType = (t: string | null) => !!t && t.startsWith('video/');
  const isPdfType = (t: string | null) => t === 'application/pdf';
  const isMarkdownType = (t: string | null, name?: string | null) =>
    (!!t && (t === 'text/markdown' || t === 'text/x-markdown' || t === 'application/markdown')) ||
    (!!name && /\.(md|markdown)$/i.test(name));

  const applyCommentFiles = (files: File[]) => {
    const accepted: { file: File; url: string }[] = [];
    for (const file of files) {
      const ok =
        file.type.startsWith('image/') ||
        file.type.startsWith('video/') ||
        file.type === 'application/pdf' ||
        isMarkdownType(file.type, file.name);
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
    if (accepted.length) setCommentFiles((prev) => [...prev, ...accepted]);
  };

  const removeCommentFile = (index: number) => {
    const target = commentFiles[index];
    if (target) URL.revokeObjectURL(target.url);
    setCommentFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const clearCommentFiles = () => {
    commentFiles.forEach((attachment) => URL.revokeObjectURL(attachment.url));
    setCommentFiles([]);
  };

  const handleCommentPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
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
    applyCommentFiles(named);
  };

  // --- @mention support ---
  const mentionCandidates = members.filter((m: any) => {
    const q = (mentionQuery ?? '').toLowerCase();
    return (
      (m.full_name ?? '').toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q)
    );
  });

  const editMentionCandidates = members.filter((m: any) => {
    const q = (editMentionQuery ?? '').toLowerCase();
    return (
      (m.full_name ?? '').toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q)
    );
  });

  const handleMentionChange = (
    value: string,
    type: 'comment' | 'edit',
    ref: React.RefObject<HTMLTextAreaElement>,
    current: string,
    setValue: (v: string) => void,
    setQuery: (q: string | null) => void,
    setIndex: (i: number) => void,
    setOpen: (o: boolean) => void
  ) => {
    setValue(value);
    const caret = ref.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const atIdx = before.lastIndexOf('@');
    if (atIdx !== -1 && atIdx === before.length - 1) {
      setQuery('');
      setIndex(0);
      setOpen(true);
    } else if (atIdx !== -1 && /^[a-zA-Z0-9._-]*$/.test(before.slice(atIdx + 1))) {
      setQuery(before.slice(atIdx + 1));
      setIndex(0);
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  const insertMention = (
    m: Profile,
    type: 'comment' | 'edit',
    ref: React.RefObject<HTMLTextAreaElement>,
    current: string,
    setValue: (v: string) => void,
    setOpen: (o: boolean) => void,
    setQuery: (q: string | null) => void
  ) => {
    if (!ref.current) return;
    const caret = ref.current.selectionStart ?? current.length;
    const before = current.slice(0, caret);
    const atIdx = before.lastIndexOf('@');
    const after = current.slice(caret);
    const name = m.full_name ?? m.email;
    const next = `${before.slice(0, atIdx)}@${name} ${after}`;
    setValue(next);
    setOpen(false);
    setQuery(null);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (el) {
        const pos = atIdx + name.length + 2;
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const handleMentionKeyDown = (
    e: React.KeyboardEvent,
    type: 'comment' | 'edit',
    open: boolean,
    candidates: Profile[],
    index: number,
    setIndex: (i: number) => void,
    setOpen: (o: boolean) => void,
    insert: (m: Profile) => void,
    submit: () => void
  ) => {
    if (open) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIndex(Math.min(index + 1, candidates.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIndex(Math.max(index - 1, 0));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (candidates[index]) {
          e.preventDefault();
          insert(candidates[index]);
        }
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submit();
    }
  };

  const applyCommentFormatting = (
    format: MessageFormat,
    value: string,
    setValue: (next: string) => void,
    ref: React.RefObject<HTMLTextAreaElement>,
    linkUrl?: string
  ) => {
    const el = ref.current;
    if (!el) return;
    let resolvedLink = linkUrl;
    if (format === 'link' && !resolvedLink) {
      const entered = window.prompt('Link URL (https://...)', 'https://');
      if (!entered?.trim()) return;
      resolvedLink = entered.trim();
    }
    const result = applyMessageFormat(
      value,
      el.selectionStart ?? value.length,
      el.selectionEnd ?? value.length,
      format,
      resolvedLink
    );
    setValue(result.value);
    requestAnimationFrame(() => {
      const current = ref.current;
      if (!current) return;
      current.focus();
      current.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  const handleCommentFormatShortcut = (
    e: React.KeyboardEvent,
    value: string,
    setValue: (next: string) => void,
    ref: React.RefObject<HTMLTextAreaElement>
  ): boolean => {
    const format = getMessageFormatShortcut(e);
    if (!format) return false;
    e.preventDefault();
    applyCommentFormatting(format, value, setValue, ref);
    return true;
  };

  const handleCommentListEnter = (
    e: React.KeyboardEvent,
    value: string,
    setValue: (next: string) => void,
    ref: React.RefObject<HTMLTextAreaElement>
  ): boolean => {
    if (
      e.key !== 'Enter' ||
      e.shiftKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return false;
    }
    const el = ref.current;
    if (!el) return false;
    const result = continueMessageListOnEnter(
      value,
      el.selectionStart ?? value.length,
      el.selectionEnd ?? value.length
    );
    if (!result) return false;
    e.preventDefault();
    setValue(result.value);
    requestAnimationFrame(() => {
      const current = ref.current;
      if (!current) return;
      current.focus();
      current.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
    return true;
  };

  const toggleReaction = async (commentId: string, emoji: string) => {
    if (!user) return;
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      return;
    }
    setReactionPickerFor(null);
    const existing = reactions.find(
      (r) => r.comment_id === commentId && r.user_id === user.id && r.emoji === emoji
    );
    if (existing) {
      const { error } = await platform.from('comment_reactions').delete().eq('id', existing.id);
      if (error) {
        toast.error(error.message);
        return;
      }
      setReactions((prev) => prev.filter((r: any) => r.id !== existing.id));
      return;
    }
    const { data, error } = await platform
      .from('comment_reactions')
      .insert({ comment_id: commentId, user_id: user.id, emoji })
      .select()
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    const created: CommentReaction = {
      ...(data as CommentReaction),
      profile: profile ?? undefined,
    };
    setReactions((prev) => (prev.some((r: any) => r.id === created.id) ? prev : [...prev, created]));
  };

  const clearReactionLongPress = useCallback(() => {
    if (reactionLongPressTimer.current) {
      clearTimeout(reactionLongPressTimer.current);
      reactionLongPressTimer.current = null;
    }
    reactionLongPressStart.current = null;
  }, []);

  useEffect(() => clearReactionLongPress, [clearReactionLongPress]);

  const startReactionLongPress = (commentId: string, emoji: string) => (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    clearReactionLongPress();
    reactionLongPressTriggered.current = false;
    reactionLongPressStart.current = { x: event.clientX, y: event.clientY };
    reactionLongPressTimer.current = setTimeout(() => {
      reactionLongPressTimer.current = null;
      reactionLongPressStart.current = null;
      reactionLongPressTriggered.current = true;
      setReactionPickerFor(null);
      setReactionDetailsFor({ commentId, emoji });
    }, REACTION_LONG_PRESS_MS);
  };

  const moveReactionLongPress = (event: React.PointerEvent<HTMLButtonElement>) => {
    const start = reactionLongPressStart.current;
    if (!start) return;
    if (
      Math.abs(event.clientX - start.x) > LONG_PRESS_MOVE_TOLERANCE ||
      Math.abs(event.clientY - start.y) > LONG_PRESS_MOVE_TOLERANCE
    ) {
      clearReactionLongPress();
    }
  };

  const handleReactionClick = (commentId: string, emoji: string) => {
    if (reactionLongPressTriggered.current) {
      reactionLongPressTriggered.current = false;
      return;
    }
    if (commentsLocked) {
      setReactionDetailsFor((current) =>
        current?.commentId === commentId && current.emoji === emoji ? null : { commentId, emoji }
      );
      return;
    }
    if (reactionDetailsFor?.commentId === commentId && reactionDetailsFor.emoji === emoji) {
      setReactionDetailsFor(null);
      return;
    }
    setReactionDetailsFor(null);
    void toggleReaction(commentId, emoji);
  };

  const messagePreview = (comment: Comment) => {
    const text = comment.message.trim();
    if (text && text !== 'Attachment') return text;
    const attachments = getCommentAttachments(comment);
    return attachments.length ? attachments.map((a) => a.name ?? 'attachment').join(', ') : 'Attachment';
  };

  const copyComment = async (comment: Comment) => {
    const text = comment.message.trim();
    const value = text && text !== 'Attachment' ? text : messagePreview(comment);
    const markCopied = () => {
      setCopiedCommentId(comment.id);
      window.setTimeout(
        () => setCopiedCommentId((id) => (id === comment.id ? null : id)),
        1600
      );
    };
    const legacyCopy = () => {
      const el = document.createElement('textarea');
      el.value = value;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(el);
      return ok;
    };
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else if (!legacyCopy()) throw new Error('copy failed');
      markCopied();
    } catch {
      if (legacyCopy()) {
        markCopied();
        return;
      }
      toast.error('Could not copy message');
    }
  };

  const hasReplies = (comment: Comment) => comments.some((c) => c.parent_id === comment.id);

  const requestDeleteComment = (comment: Comment) => {
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      return;
    }
    if (hasReplies(comment)) {
      toast.error('Delete the replies in this thread first');
      return;
    }
    setDeleteCommentId(comment.id);
  };

  const deleteComment = async () => {
    if (!deleteCommentId || !user) return;
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      setDeleteCommentId(null);
      return;
    }
    setCommentDeleteLoading(true);
    const { error } = await platform
      .from('comments')
      .delete()
      .eq('id', deleteCommentId)
      .eq('user_id', user.id);
    setCommentDeleteLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setDeleteCommentId(null);
    if (replyTo?.id === deleteCommentId) setReplyTo(null);
    await fetchTask();
    toast.success('Message deleted');
  };

  const startReply = (comment: Comment) => {
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      return;
    }
    setReplyTo(comment);
    requestAnimationFrame(() => {
      commentTextareaRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      commentTextareaRef.current?.focus();
    });
  };

  const toggleThread = (rootId: string) => {
    setCollapsedThreads((prev) => {
      const next = new Set(prev);
      if (next.has(rootId)) next.delete(rootId);
      else next.add(rootId);
      return next;
    });
  };

  const addComment = async () => {
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      return;
    }
    const files = commentFiles.map((attachment) => attachment.file);
    if ((!newComment.trim() && files.length === 0) || !user || !task) return;
    setCommentLoading(true);

    const parentComment = replyTo;
    const commentText = newComment.trim();
    const attachmentLabel = files.length > 1 ? 'Sent attachments' : 'Sent an image';
    const uploaded: { path: string; type: string | null; name: string }[] = [];
    if (files.length > 0) {
      setImageUploading(true);
      for (const file of files) {
        const ext = file.name.split('.').pop() ?? 'png';
        const fileType = file.type || (isMarkdownType(null, file.name) ? 'text/markdown' : null);
        const storageName = `${task.project_id}/${taskId}/comments/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: uploadError } = await platform.storage
          .from('task-screenshots')
          .upload(storageName, file, {
            contentType: fileType ?? undefined,
            cacheControl: '3600',
          });
        if (uploadError) {
          setImageUploading(false);
          toast.error(uploadError.message);
          setCommentLoading(false);
          return;
        }
        uploaded.push({ path: storageName, type: fileType, name: file.name });
      }
      setImageUploading(false);
    }

    const singleAttachment = uploaded.length === 1 ? uploaded[0] : null;
    const { error } = await platform.from('comments').insert({
      task_id: taskId,
      user_id: user.id,
      parent_id: parentComment?.id ?? null,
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
    if (error) {
      toast.error(error.message);
      setCommentLoading(false);
      return;
    }

    try {
      const { error: logErr } = await platform.from('activity_logs').insert({
        project_id: task.project_id,
        task_id: taskId,
        user_id: user.id,
        action: 'added comment',
        entity_type: 'comment',
      });
      if (logErr) throw logErr;

      const projectSuffix = task.project?.name ? ` · ${task.project.name}` : '';
      const notifBase = {
        actor_id: user.id,
        project_id: task.project_id,
        link: `/app/tasks/${task.number}`,
        priority: task.priority,
      };

      // Notify mentioned users
      const mentioned = members.filter((m: any) => {
        const name = m.full_name ?? m.email;
        return m.id !== user.id && commentText.includes(`@${name}`);
      });
      for (const m of mentioned) {
        const { error: notifErr } = await platform.from('notifications').insert({
          ...notifBase,
          user_id: m.id,
          type: 'mention',
          title: `${profile?.full_name ?? profile?.email} mentioned you in #${task.number}${projectSuffix}`,
          body: commentText.slice(0, 100) || attachmentLabel,
        });
        if (notifErr) throw notifErr;
        sendNotificationEmail(
          m.email,
          `${profile?.full_name ?? profile?.email} mentioned you in #${task.number}${projectSuffix}`,
          commentText.slice(0, 200) || attachmentLabel,
          `${window.location.origin}${notifBase.link}`
        );
        sendPushToUser(
          m.id,
          `${profile?.full_name ?? profile?.email} mentioned you in #${task.number}${projectSuffix}`,
          commentText.slice(0, 100) || attachmentLabel,
          notifBase.link
        );
      }

      // Notify the author of the message being replied to
      const parentAuthorId = parentComment?.user_id ?? null;
      if (
        parentAuthorId &&
        parentAuthorId !== user.id &&
        !mentioned.some((m: any) => m.id === parentAuthorId) &&
        parentAuthorId !== task.assignee_id
      ) {
        const { error: notifErr } = await platform.from('notifications').insert({
          ...notifBase,
          user_id: parentAuthorId,
          type: 'comment_added',
          title: `New reply on #${task.number}${projectSuffix}`,
          body: commentText.slice(0, 100) || attachmentLabel,
        });
        if (notifErr) throw notifErr;
        const parentAuthor = members.find((m: any) => m.id === parentAuthorId);
        if (parentAuthor) {
          sendNotificationEmail(
            parentAuthor.email,
            `New reply on #${task.number}${projectSuffix}`,
            commentText.slice(0, 200) || attachmentLabel,
            `${window.location.origin}${notifBase.link}`
          );
        }
        sendPushToUser(
          parentAuthorId,
          `New reply on #${task.number}${projectSuffix}`,
          commentText.slice(0, 100) || attachmentLabel,
          notifBase.link
        );
      }

      // Notify assignee (if not already mentioned)
      if (task.assignee_id && task.assignee_id !== user.id && !mentioned.some((m: any) => m.id === task.assignee_id)) {
        const { error: notifErr } = await platform.from('notifications').insert({
          ...notifBase,
          user_id: task.assignee_id,
          type: 'comment_added',
          title: `New comment on #${task.number}${projectSuffix}`,
          body: commentText.slice(0, 100) || attachmentLabel,
        });
        if (notifErr) throw notifErr;
        const assignee = members.find((m: any) => m.id === task.assignee_id);
        if (assignee) {
          sendNotificationEmail(
            assignee.email,
            `New comment on #${task.number}${projectSuffix}`,
            commentText.slice(0, 200) || attachmentLabel,
            `${window.location.origin}${notifBase.link}`
          );
        }
        sendPushToUser(
          task.assignee_id,
          `New comment on #${task.number}${projectSuffix}`,
          commentText.slice(0, 100) || attachmentLabel,
          notifBase.link
        );
      }

      // Notify CCed teammates (skip anyone already notified above).
      const ccNotified = new Set<string>([
        user.id,
        ...mentioned.map((m: any) => m.id as string),
        ...(parentAuthorId ? [parentAuthorId] : []),
        ...(task.assignee_id ? [task.assignee_id] : []),
      ]);
      for (const person of taskCc) {
        if (ccNotified.has(person.id)) continue;
        ccNotified.add(person.id);
        const title = `New comment on #${task.number}${projectSuffix}`;
        const body = commentText.slice(0, 100) || attachmentLabel;
        const { error: notifErr } = await platform.from('notifications').insert({
          ...notifBase,
          user_id: person.id,
          type: 'comment_added',
          title,
          body,
        });
        if (notifErr) throw notifErr;
        sendNotificationEmail(
          person.email,
          title,
          commentText.slice(0, 200) || attachmentLabel,
          `${window.location.origin}${notifBase.link}`
        );
        sendPushToUser(person.id, title, body, notifBase.link);
      }

      if (draftKey) {
        try {
          window.localStorage.removeItem(draftKey);
        } catch {
          // storage unavailable
        }
      }
      setDraftRestored(false);
      setNewComment('');
      setReplyTo(null);
      clearCommentFiles();
      await fetchTask();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save comment');
    }
    setCommentLoading(false);
  };

  const saveCommentEdit = async () => {
    if (!editingCommentId || !user) return;
    if (commentsLocked) {
      toast.error(COMMENT_LOCKED_MESSAGE);
      setEditingCommentId(null);
      setEditingCommentText('');
      return;
    }
    if (!editingCommentText.trim()) {
      toast.error('Comment cannot be empty');
      return;
    }
    setCommentEditLoading(true);
    const { error } = await platform
      .from('comments')
      .update({ message: editingCommentText.trim() })
      .eq('id', editingCommentId)
      .eq('user_id', user.id);
    setCommentEditLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditingCommentId(null);
    setEditingCommentText('');
    await fetchTask();
    toast.success('Comment updated');
  };

  const linkDoc = async (doc: ProjectDoc) => {
    if (!task || !user) return;
    setDocSaving(true);
    const { error } = await platform.from('task_docs').insert({ task_id: task.id, doc_id: doc.id });
    setDocSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setLinkedDocs((prev) => (prev.some((item) => item.id === doc.id) ? prev : [...prev, doc]));
    setDocPickerOpen(false);
    toast.success('Document linked');
  };

  const unlinkDoc = async (doc: ProjectDoc) => {
    if (!task) return;
    setDocSaving(true);
    const { error } = await platform
      .from('task_docs')
      .delete()
      .eq('task_id', task.id)
      .eq('doc_id', doc.id);
    setDocSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setLinkedDocs((prev) => prev.filter((item) => item.id !== doc.id));
    toast.success('Document unlinked');
  };

  const updateTask = async (updates: Partial<Task>): Promise<boolean> => {
    if (!task || !user) return false;
    if (updates.milestone_id === null && task.workstream_id) {
      toast.error('Tasks in a workstream must be assigned to a milestone.');
      return false;
    }
    if (
      updates.status &&
      updates.status !== task.status &&
      !canTransitionStatus(task.status, updates.status)
    ) {
      toast.error(
        'Follow the flow: Open → In Progress → Development Completed → Testing → Testing Completed → Released. Paused can be used anytime and resumed to an active status; Cancelled is allowed anytime.'
      );
      return false;
    }
    if (
      updates.status === 'test_release' &&
      !(testCases.length > 0 && testCases.every((tc) => tc.checked))
    ) {
      toast.error('Check all test cases before marking Testing Completed');
      return false;
    }
    const projectSuffix = task.project?.name ? ` · ${task.project.name}` : '';
    const notifBase = {
      actor_id: user.id,
      project_id: task.project_id,
      link: `/app/tasks/${task.number}`,
      priority: task.priority,
    };
    const { error } = await platform.from('tasks').update(updates).eq('id', taskId);
    if (error) {
      toast.error(error.message);
      return false;
    }
    try {
      if (updates.approval_status && updates.approval_status !== task.approval_status) {
        const approved = updates.approval_status === 'approved';
        const rejected = updates.approval_status === 'rejected';
        const requesting = updates.approval_status === 'pending';
        const action = requesting ? 'requested approval' : approved ? 'approved task' : 'rejected task';
        const { error: logErr } = await platform.from('activity_logs').insert({
          project_id: task.project_id,
          task_id: taskId,
          user_id: user.id,
          action,
          entity_type: 'task',
          entity_id: taskId,
        });
        if (logErr) throw logErr;

        // Requesting approval notifies the assignee; approving/rejecting
        // notifies the reporter.
        const targetId = requesting ? task.assignee_id : task.reporter_id;
        if (targetId && targetId !== user.id) {
          const title = requesting
            ? `Approval requested: #${task.number}${projectSuffix}`
            : `${approved ? 'Task approved' : 'Task rejected'}: #${task.number}${projectSuffix}`;
          const type = requesting
            ? 'task_approval_requested'
            : approved
              ? 'task_approved'
              : 'task_rejected';
          const { error: notifErr } = await platform.from('notifications').insert({
            ...notifBase,
            user_id: targetId,
            type,
            title,
            body: task.title,
          });
          if (notifErr) throw notifErr;
          const target = members.find((m: any) => m.id === targetId);
          if (target) {
            sendNotificationEmail(
              target.email,
              title,
              task.title,
              `${window.location.origin}/app/tasks/${task.number}`
            );
          }
          sendPushToUser(targetId, title, task.title, `/app/tasks/${task.number}`);
        }
      }

      if (updates.status && updates.status !== task.status) {
        const { error: logErr } = await platform.from('activity_logs').insert({
          project_id: task.project_id,
          task_id: taskId,
          user_id: user.id,
          action: `changed status from ${task.status.replace('_', ' ')} to ${updates.status.replace('_', ' ')}`,
          entity_type: 'task',
          entity_id: taskId,
          metadata: { from: task.status, to: updates.status },
        });
        if (logErr) throw logErr;

        if (task.assignee_id && task.assignee_id !== user.id) {
          const { error: notifErr } = await platform.from('notifications').insert({
            user_id: task.assignee_id,
            actor_id: user.id,
            project_id: task.project_id,
            type: 'status_changed',
            title: `Status changed on #${task.number}${projectSuffix}`,
            body: `${task.status.replace('_', ' ')} → ${updates.status.replace('_', ' ')}`,
            link: `/app/tasks/${task.number}`,
            priority: task.priority,
          });
          if (notifErr) throw notifErr;
          const assignee = members.find((m: any) => m.id === task.assignee_id);
          if (assignee) {
            sendNotificationEmail(
              assignee.email,
              `Status changed on #${task.number}${projectSuffix}`,
              `${task.status.replace('_', ' ')} → ${updates.status.replace('_', ' ')}`,
              `${window.location.origin}/app/tasks/${task.number}`
            );
          }
          sendPushToUser(
            task.assignee_id,
            `Status changed on #${task.number}${projectSuffix}`,
            `${task.status.replace('_', ' ')} → ${updates.status.replace('_', ' ')}`,
            `/app/tasks/${task.number}`
          );
        }
        const statusNotified = new Set<string>([user.id, task.assignee_id ?? '']);
        for (const person of taskCc) {
          if (statusNotified.has(person.id)) continue;
          statusNotified.add(person.id);
          const title = `Status changed on #${task.number}${projectSuffix}`;
          const body = `${task.status.replace('_', ' ')} → ${updates.status.replace('_', ' ')}`;
          const { error: notifErr } = await platform.from('notifications').insert({
            user_id: person.id,
            actor_id: user.id,
            project_id: task.project_id,
            type: 'status_changed',
            title,
            body,
            link: `/app/tasks/${task.number}`,
            priority: task.priority,
          });
          if (notifErr) throw notifErr;
          sendNotificationEmail(
            person.email,
            title,
            body,
            `${window.location.origin}/app/tasks/${task.number}`
          );
          sendPushToUser(person.id, title, body, `/app/tasks/${task.number}`);
        }
      }
      if (updates.assignee_id !== undefined && updates.assignee_id !== task.assignee_id) {
        const newAssigneeId = updates.assignee_id;
        if (newAssigneeId && newAssigneeId !== user.id) {
          const { error: notifErr } = await platform.from('notifications').insert({
            user_id: newAssigneeId,
            actor_id: user.id,
            project_id: task.project_id,
            type: 'task_assigned',
            title: `Task assigned: #${task.number}${projectSuffix}`,
            body: task.title,
            link: `/app/tasks/${task.number}`,
            priority: updates.priority ?? task.priority,
          });
          if (notifErr) throw notifErr;
          const newAssignee = members.find((m: any) => m.id === newAssigneeId);
          if (newAssignee) {
            sendNotificationEmail(
              newAssignee.email,
              `Task assigned: #${task.number}${projectSuffix}`,
              task.title,
              `${window.location.origin}/app/tasks/${task.number}`
            );
          }
          sendPushToUser(
            newAssigneeId,
            `Task assigned: #${task.number}${projectSuffix}`,
            task.title,
            `/app/tasks/${task.number}`
          );
        }
        const { error: logErr } = await platform.from('activity_logs').insert({
          project_id: task.project_id,
          task_id: taskId,
          user_id: user.id,
          action: 'assigned task',
          entity_type: 'task',
          entity_id: taskId,
        });
        if (logErr) throw logErr;
      }
      await fetchTask();
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Operation failed');
      return false;
    }
  };

  const saveTaskCc = async (nextIds: string[]): Promise<boolean> => {
    if (!task || !user || ccSaving) return false;
    const currentIds = taskCc.map((person) => person.id);
    const added = nextIds.filter((id) => !currentIds.includes(id));
    const removed = currentIds.filter((id) => !nextIds.includes(id));
    if (!added.length && !removed.length) return true;
    setCcSaving(true);
    try {
      const results = await Promise.all([
        ...added.map((userId) =>
          platform.from('task_cc').insert({ task_id: task.id, user_id: userId })
        ),
        ...removed.map((userId) =>
          platform.from('task_cc').delete().eq('task_id', task.id).eq('user_id', userId)
        ),
      ]);
      const failed = results.find((result) => result.error);
      if (failed?.error) throw new Error(failed.error.message);
      await fetchTask();
      toast.success('CC updated');

      // Best-effort notification for newly CCed teammates.
      try {
        const projectSuffix = task.project?.name ? ` · ${task.project.name}` : '';
        for (const userId of added) {
          if (userId === user.id) continue;
          const person = members.find((member) => member.id === userId);
          const title = `Added as CC: #${task.number}${projectSuffix}`;
          await platform.from('notifications').insert({
            user_id: userId,
            actor_id: user.id,
            project_id: task.project_id,
            type: 'cc_added',
            title,
            body: task.title,
            link: `/app/tasks/${task.number}`,
            priority: task.priority,
          });
          if (person) {
            sendNotificationEmail(
              person.email,
              title,
              task.title,
              `${window.location.origin}/app/tasks/${task.number}`
            );
          }
          sendPushToUser(userId, title, task.title, `/app/tasks/${task.number}`);
        }
      } catch {
        // CC list is saved; notifications are best-effort.
      }
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update CC');
      await fetchTask();
      return false;
    } finally {
      setCcSaving(false);
    }
  };

  const applySubtaskFiles = (files: File[]) => {
    const next = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
    setSubtaskFiles((current) => [...current, ...next]);
  };

  const removeSubtaskFile = (index: number) => {
    setSubtaskFiles((current) => {
      const target = current[index];
      if (target) URL.revokeObjectURL(target.url);
      return current.filter((_, i) => i !== index);
    });
  };

  const clearSubtaskFiles = () => {
    subtaskFiles.forEach((attachment) => URL.revokeObjectURL(attachment.url));
    setSubtaskFiles([]);
  };

  const changeDetailTab = (value: string) => {
    const next = value as 'comments' | 'subtasks' | 'testcases';
    setDetailTab(next);
    const base = `/app/tasks/${task?.number ?? taskParam}`;
    router.replace(`${base}?tab=${next}`, { scroll: false });
  };

  const subtaskTitleFromMessage = (message: string) => {
    const firstLine =
      message
        .split('\n')
        .map((line) => line.trim())
        .find(Boolean) ?? '';
    if (!firstLine || firstLine.toLowerCase() === 'attachment') {
      return 'Subtask from chat message';
    }
    const cleaned = firstLine
      .replace(/^[-*]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/[*_~`>#]/g, '')
      .trim();
    if (!cleaned) return 'Subtask from chat message';
    return cleaned.length > 120 ? `${cleaned.slice(0, 117)}...` : cleaned;
  };

  const subtaskThreadComments = (sourceComment: Comment) => {
    const result: Comment[] = [sourceComment];
    const queue = [sourceComment.id];
    const seen = new Set([sourceComment.id]);
    while (queue.length > 0) {
      const currentId = queue.shift()!;
      for (const item of comments) {
        if (item.parent_id === currentId && !seen.has(item.id)) {
          seen.add(item.id);
          result.push(item);
          queue.push(item.id);
        }
      }
    }
    return result;
  };

  const openSubtaskDialog = (sourceComment?: Comment) => {
    if (sourceComment) {
      const messageText = sourceComment.message.trim() === ' ' ? '' : sourceComment.message;
      const threadComments = subtaskThreadComments(sourceComment);
      const canRemove =
        !commentsLocked &&
        threadComments.every(
          (item) => item.user_id === user?.id || can('task.comment.moderate')
        );
      setSubtaskSourceComment(sourceComment);
      setSubtaskTitle(subtaskTitleFromMessage(messageText));
      setSubtaskComment(messageText);
      setSubtaskRemoveSource(canRemove);
    } else {
      setSubtaskSourceComment(null);
      setSubtaskTitle('');
      setSubtaskComment('');
      setSubtaskRemoveSource(false);
    }
    clearSubtaskFiles();
    setSubtaskType('task');
    setSubtaskPriority(task?.priority ?? 'medium');
    setSubtaskAssignee('none');
    setSubtaskCcIds([]);
    setSubtaskDueDate('');
    setSubtaskFormOpen(true);
  };

  const createSubtask = async () => {
    if (!task || !user || !subtaskTitle.trim()) return;
    setSubtaskCreating(true);
    const { data: createdData, error } = await platform
      .from('tasks')
      .insert({
        project_id: task.project_id,
        version_id: task.version_id ?? null,
        workstream_id: task.workstream_id ?? null,
        milestone_id: task.milestone_id ?? null,
        parent_id: taskId,
        title: subtaskTitle.trim(),
        type: subtaskType,
        status: 'open',
        priority: subtaskPriority,
        assignee_id: subtaskAssignee === 'none' ? null : subtaskAssignee,
        reporter_id: user.id,
        due_date: subtaskDueDate || null,
      })
      .select()
      .single();
    if (error || !createdData) {
      toast.error(error?.message ?? 'Could not create subtask');
      setSubtaskCreating(false);
      return;
    }
    const created = createdData as unknown as Task;

    if (subtaskCcIds.length) {
      await Promise.all(
        subtaskCcIds.map((userId) =>
          platform.from('task_cc').insert({ task_id: created.id, user_id: userId })
        )
      );
    }

    let removedSource = false;
    try {
      const commentText = subtaskComment.trim();
      const files = subtaskFiles.map((attachment) => attachment.file);
      const sourceAttachments = subtaskSourceComment
        ? getCommentAttachments(subtaskSourceComment)
        : [];
      const uploaded: { path: string; type: string | null; name: string | null }[] = [];
      for (const file of files) {
        const ext = file.name.split('.').pop() ?? 'png';
        const fileType = file.type || null;
        const storageName = `${task.project_id}/${created.id}/comments/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: uploadError } = await platform.storage
          .from('task-screenshots')
          .upload(storageName, file, {
            contentType: fileType ?? undefined,
            cacheControl: '3600',
          });
        if (uploadError) throw uploadError;
        uploaded.push({ path: storageName, type: fileType, name: file.name });
      }
      const allAttachments = [
        ...sourceAttachments.map((attachment) => ({
          path: attachment.path,
          type: attachment.type ?? null,
          name: attachment.name ?? null,
        })),
        ...uploaded,
      ];
      const singleAttachment = allAttachments.length === 1 ? allAttachments[0] : null;
      if (subtaskSourceComment) {
        const movedThread = subtaskThreadComments(subtaskSourceComment);
        const movedIds = new Set(movedThread.map((item) => item.id));
        const move = await platform.comments.moveThread(subtaskSourceComment.id, {
          targetTaskId: created.id,
          removeOriginal: subtaskRemoveSource,
          rootMessage:
            commentText || (allAttachments.length > 0 ? 'Attachment' : subtaskSourceComment.message),
          rootImagePath:
            allAttachments.length === 0
              ? null
              : allAttachments.length === 1
                ? allAttachments[0]!.path
                : JSON.stringify(allAttachments),
          rootFileType: singleAttachment?.type ?? null,
          rootFileName: singleAttachment?.name ?? null,
        });
        if (move.error || !move.data) {
          throw new Error(move.error?.message ?? 'Could not move message');
        }
        if (subtaskRemoveSource) {
          removedSource = true;
          if (replyTo && movedIds.has(replyTo.id)) setReplyTo(null);
          if (editingCommentId && movedIds.has(editingCommentId)) {
            setEditingCommentId(null);
            setEditingCommentText('');
          }
        }
      } else if (commentText || allAttachments.length > 0) {
        const { error: commentError } = await platform.from('comments').insert({
          task_id: created.id,
          user_id: user.id,
          message: commentText || 'Attachment',
          image_path:
            allAttachments.length === 0
              ? null
              : allAttachments.length === 1
                ? allAttachments[0]!.path
                : JSON.stringify(allAttachments),
          file_type: singleAttachment?.type ?? null,
          file_name: singleAttachment?.name ?? null,
        });
        if (commentError) throw commentError;
      }

      await platform.from('activity_logs').insert({
        project_id: task.project_id,
        task_id: taskId,
        user_id: user.id,
        action: 'created a subtask',
        entity_type: 'task',
        entity_id: created.id,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Subtask created, but comment/photo failed');
    }

    setSubtaskFormOpen(false);
    setSubtaskTitle('');
    setSubtaskComment('');
    setSubtaskCcIds([]);
    setSubtaskSourceComment(null);
    setSubtaskRemoveSource(false);
    clearSubtaskFiles();
    setSubtaskCreating(false);
    await fetchTask();
    toast.success(removedSource ? 'Message moved to subtask' : 'Subtask created');
  };

  const fetchTestCases = async () => {
    if (!taskId) return;
    const { data, error } = await platform
      .from('task_test_cases')
      .select('*')
      .eq('task_id', taskId)
      .order('created_at');
    if (error) {
      toast.error(error.message);
      return;
    }
    setTestCases((data as unknown as TaskTestCase[]) ?? []);
  };

  const addTestCase = async () => {
    if (!task || !user || !newTestCase.trim()) return;
    const { error } = await platform.from('task_test_cases').insert({
      task_id: taskId,
      title: newTestCase.trim(),
      description: newTestCaseDescription.trim() || null,
      created_by: user.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setNewTestCase('');
    setNewTestCaseDescription('');
    await fetchTestCases();
  };

  const saveTestCaseEdit = async (testCase: TaskTestCase) => {
    const title = editTitleDraft.trim();
    if (!title) {
      toast.error('Test case title is required');
      return;
    }
    const { error } = await platform
      .from('task_test_cases')
      .update({ title, description: descriptionDraft.trim() || null })
      .eq('id', testCase.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setEditingTestCase(null);
    await fetchTestCases();
    toast.success('Test case updated');
  };

  const deleteTestCase = async (testCase: TaskTestCase) => {
    if (!user) return;
    const { error } = await platform.from('task_test_cases').delete().eq('id', testCase.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchTestCases();
  };

  const toggleTestCase = async (testCase: TaskTestCase) => {
    if (!user) return;
    const { error } = await platform
      .from('task_test_cases')
      .update(
        testCase.checked
          ? { checked: false, checked_by: null, checked_at: null }
          : { checked: true, checked_by: user.id, checked_at: new Date().toISOString() }
      )
      .eq('id', testCase.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    await fetchTestCases();
  };

  const saveEdit = async () => {
    await updateTask({ title: editTitle });
    setEditing(false);
    toast.success('Task updated');
  };

  const deleteTask = async () => {
    if (!task) return;
    const { error } = await platform
      .from('tasks')
      .update({ deleted_at: new Date().toISOString(), deleted_by: user?.id })
      .eq('id', taskId);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Task moved to deleted tasks');
      router.push(`/app/projects/${task.project?.slug ?? task.project_id}`);
    }
  };

  const restoreTask = async () => {
    const { error } = await platform
      .from('tasks')
      .update({ deleted_at: null, deleted_by: null })
      .eq('id', taskId);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Task restored');
      await fetchTask();
    }
  };

  const moveTaskToProject = async () => {
    if (!task || !moveProjectId || moveProjectLoading) return;
    setMoveProjectLoading(true);
    const target = projects.find((project) => project.id === moveProjectId);
    const { error } = await platform.tasks.moveProject(task.id, moveProjectId);
    setMoveProjectLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setMoveProjectDialogOpen(false);
    setMoveProjectId('');
    toast.success(`Task moved to ${target?.name ?? 'another project'}`);
    await fetchTask();
  };

  const confirmDeleteTask = async () => {
    setDeleteTaskLoading(true);
    await deleteTask();
    setDeleteTaskLoading(false);
    setDeleteTaskOpen(false);
  };

  const applyWorkstreamMove = async (
    nextWorkstreamId: string | null,
    nextMilestoneId: string | null,
    milestoneName?: string
  ): Promise<boolean> => {
    if (!task || !user) return false;
    const fromName = workstreams.find((stream) => stream.id === task.workstream_id)?.name ?? 'No workstream';
    const toName = workstreams.find((stream) => stream.id === nextWorkstreamId)?.name ?? 'No workstream';
    const { error } = await platform
      .from('tasks')
      .update({
        workstream_id: nextWorkstreamId,
        milestone_id: nextMilestoneId,
        status: 'open',
      })
      .eq('id', taskId);
    if (error) {
      toast.error(error.message);
      return false;
    }
    try {
      await platform.from('activity_logs').insert({
        project_id: task.project_id,
        task_id: taskId,
        user_id: user.id,
        action: `moved task from ${fromName} to ${toName}${milestoneName ? ` (milestone: ${milestoneName})` : ''} and reset status to Open`,
        entity_type: 'task',
        entity_id: taskId,
      });
    } catch {
      // non-fatal
    }
    await fetchTask();
    toast.success(`Moved to ${toName}${milestoneName ? ` · ${milestoneName}` : ''}; status reset to Open`);
    return true;
  };

  const changeWorkstream = async (value: string) => {
    if (!task || !user) return;
    const nextWorkstreamId = value === 'none' ? null : value;
    if (nextWorkstreamId === task.workstream_id) return;

    if (!nextWorkstreamId) {
      await applyWorkstreamMove(null, null);
      return;
    }

    const target = workstreams.find((stream) => stream.id === nextWorkstreamId);
    const { data, error } = await platform
      .from('milestones')
      .select('*')
      .eq('workstream_id', nextWorkstreamId)
      .is('archived_at', null)
      .order('position', { ascending: true });
    if (error) {
      toast.error(error.message);
      return;
    }
    const activeMilestones = (data as Milestone[]) ?? [];
    if (activeMilestones.length === 0) {
      toast.error(`Add a milestone to ${target?.name ?? 'that workstream'} before moving this task.`);
      return;
    }
    setWorkstreamMoveTarget({ id: nextWorkstreamId, name: target?.name ?? 'workstream' });
    setWorkstreamMoveMilestones(activeMilestones);
    setWorkstreamMoveMilestoneId(activeMilestones.length === 1 ? activeMilestones[0].id : '');
  };

  const confirmWorkstreamMove = async () => {
    if (!workstreamMoveTarget) return;
    const milestone = workstreamMoveMilestones.find((item) => item.id === workstreamMoveMilestoneId);
    if (!milestone) {
      toast.error('Select a milestone');
      return;
    }
    setWorkstreamMoveSaving(true);
    const moved = await applyWorkstreamMove(workstreamMoveTarget.id, milestone.id, milestone.name);
    setWorkstreamMoveSaving(false);
    if (!moved) return;
    setWorkstreamMoveTarget(null);
    setWorkstreamMoveMilestones([]);
    setWorkstreamMoveMilestoneId('');
  };

  const taskWorkstream = workstreams.find((stream) => stream.id === task?.workstream_id);
  const taskMilestone = milestones.find((milestone) => milestone.id === task?.milestone_id);
  const taskWorkstreamKind = taskWorkstream?.kind_key;
  const taskStatusOptions = getTaskStatusesForWorkstream(taskWorkstreamKind);
  const { can } = usePermissions(
    task
      ? task.workstream_id
        ? { scope: 'workstream', id: task.workstream_id }
        : { scope: 'project', id: task.project_id }
      : null
  );
  const isReporter = !!task && task.reporter_id === user?.id;
  const isOwner = !!task && task.assignee_id === user?.id;
  const canEdit = can('task.update') || isReporter || isOwner;
  const canEditField = (permission: string) => canEdit && (can(permission) || isReporter || isOwner);
  const canUseTaskCommand =
    canEditField('task.priority.update') ||
    canEditField('task.type.update') ||
    canEditField('task.assignee.update') ||
    canEditField('task.update');
  const currentProjectTeamId = task?.project?.team_id ?? null;
  const canMoveTaskProject =
    (can('task.move') || isReporter) && !task?.deleted_at && !!currentProjectTeamId;
  const moveProjectOptions = projects.filter(
    (project) =>
      project.id !== task?.project_id &&
      project.status !== 'archived' &&
      !project.archived_at &&
      !!currentProjectTeamId &&
      project.team_id === currentProjectTeamId
  );
  const moveProjectTarget = projects.find((project) => project.id === moveProjectId) ?? null;
  const subtaskSourceThread = subtaskSourceComment
    ? subtaskThreadComments(subtaskSourceComment)
    : [];
  const subtaskSourceRemovable =
    !!subtaskSourceComment &&
    !commentsLocked &&
    subtaskSourceThread.every(
      (item) => item.user_id === user?.id || can('task.comment.moderate')
    );

  const applyTaskCommand = async (command: AiTaskCommand): Promise<boolean> => {
    if (!task) return false;
    const updates: Partial<Task> = {};
    if (command.priority) updates.priority = command.priority;
    if (command.type) updates.type = command.type;
    if (command.owner) updates.assignee_id = command.owner.id;

    let changed = false;
    if (Object.keys(updates).length > 0) {
      const ok = await updateTask(updates);
      if (!ok) return false;
      changed = true;
    }
    if (command.cc.length > 0) {
      const currentIds = taskCc.map((person) => person.id);
      const targetIds = command.cc.map((person) => person.id);
      let nextIds: string[];
      if (command.ccMode === 'replace') {
        nextIds = targetIds;
      } else if (command.ccMode === 'remove') {
        nextIds = currentIds.filter((id) => !targetIds.includes(id));
      } else {
        nextIds = [...currentIds, ...targetIds.filter((id) => !currentIds.includes(id))];
      }
      if (nextIds.join(',') !== currentIds.join(',')) {
        const ok = await saveTaskCc(nextIds);
        if (!ok) return false;
        changed = true;
      }
    }
    if (!changed) {
      toast.info('No task changes to apply');
      return true;
    }
    setNewComment('');
    setMentionOpen(false);
    setMentionQuery(null);
    toast.success('Task updated from message');
    return true;
  };

  const canDelete = can('task.delete');
  const canRestore = can('task.restore');
  const approvalStatus = task?.approval_status ?? 'approved';
  const awaitingApproval = !!task?.assignee_id && approvalStatus !== 'approved';
  const canApprove =
    awaitingApproval &&
    (user?.id === task?.assignee_id ||
      can('task.approval.approve') ||
      can('task.approval.reject'));
  const canRequestApproval =
    !!task?.assignee_id &&
    approvalStatus !== 'pending' &&
    (isReporter || can('task.approval.request'));
  const allTestCasesChecked = testCases.length > 0 && testCases.every((tc) => tc.checked);
  const subtaskDoneCount = subtasks.filter((sub) => SUBTASK_DONE_STATUSES.has(sub.status)).length;
  const subtaskProgress = subtasks.length ? Math.round((subtaskDoneCount / subtasks.length) * 100) : 0;
  const subtaskAssigneeOptions = useMemo(() => {
    const people = new Map<string, Profile>();
    for (const sub of subtasks) {
      if (sub.assignee) people.set(sub.assignee.id, sub.assignee);
    }
    for (const member of members) {
      if (member) people.set(member.id, member);
    }
    return [...people.values()];
  }, [subtasks, members]);
  const filteredSubtasks = useMemo(() => {
    const term = subtaskSearch.trim().toLowerCase();
    return subtasks.filter((sub) => {
      if (subtaskStatusFilters.length > 0 && !subtaskStatusFilters.includes(sub.status)) return false;
      if (subtaskTypeFilters.length > 0 && !subtaskTypeFilters.includes(sub.type)) return false;
      if (subtaskPriorityFilters.length > 0 && !subtaskPriorityFilters.includes(sub.priority)) return false;
      if (subtaskAssigneeFilters.length > 0 && !subtaskAssigneeFilters.includes(sub.assignee_id ?? '')) return false;
      if (term && !sub.title.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [subtasks, subtaskSearch, subtaskStatusFilters, subtaskTypeFilters, subtaskPriorityFilters, subtaskAssigneeFilters]);
  const subtaskTotalPages = Math.max(1, Math.ceil(filteredSubtasks.length / SUBTASK_PAGE_SIZE));
  useEffect(() => {
    setSubtaskPage(1);
  }, [subtaskSearch, subtaskStatusFilters, subtaskTypeFilters, subtaskPriorityFilters, subtaskAssigneeFilters]);
  useEffect(() => {
    if (subtaskPage > subtaskTotalPages) setSubtaskPage(1);
  }, [subtaskPage, subtaskTotalPages]);
  const subtaskPageItems = filteredSubtasks.slice(
    (subtaskPage - 1) * SUBTASK_PAGE_SIZE,
    subtaskPage * SUBTASK_PAGE_SIZE
  );
  const canManageTestCase = (tc: TaskTestCase) =>
    !!user &&
    (can('task.test_case.manage') ||
      (tc.created_by === user.id && can('task.test_case.update_own')));
  const backHref = task?.version
    ? `/app/projects/${task?.project?.slug ?? task?.project_id}/versions/${task.version.slug}`
    : `/app/projects/${task?.project?.slug ?? task?.project_id}`;
  const activityPageItems = activityLogs.slice((activityPage - 1) * ACTIVITY_PAGE_SIZE, activityPage * ACTIVITY_PAGE_SIZE);
  const activityTotalPages = Math.max(1, Math.ceil(activityLogs.length / ACTIVITY_PAGE_SIZE));
  useEffect(() => {
    if (activityPage > activityTotalPages) setActivityPage(1);
  }, [activityPage, activityTotalPages]);
  const visibleActivity = showAllActivity ? activityPageItems : activityLogs.slice(0, ACTIVITY_PREVIEW_COUNT);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-96" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">You don&apos;t have access to this task. You must be a member of the project.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  if (!task) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Task not found or you don&apos;t have access.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  const commentGroups: {
    comment: Comment;
    attachments: { path: string; type: string | null; name: string | null }[];
  }[] = [];

  for (const comment of comments) {
    // Replies are rendered inside their thread, not in the main list.
    if (comment.parent_id) continue;
    const previousGroup = commentGroups[commentGroups.length - 1];
    const previousComment = previousGroup?.comment;
    const isAttachmentOnly = comment.message.trim() === 'Attachment' && !!comment.image_path;
    const sentCloseTogether = previousComment
      ? new Date(comment.created_at).getTime() - new Date(previousComment.created_at).getTime() <= 10_000
      : false;
    if (
      previousGroup &&
      previousComment &&
      isAttachmentOnly &&
      comment.user_id === previousComment.user_id &&
      sentCloseTogether
    ) {
      previousGroup.attachments.push(...getCommentAttachments(comment));
    } else {
      commentGroups.push({ comment, attachments: getCommentAttachments(comment) });
    }
  }

  // --- Threads -------------------------------------------------------------
  const commentsById = new Map(comments.map((c) => [c.id, c]));

  const profilesById = new Map<string, Profile>();
  for (const member of members) profilesById.set(member.id, member);
  for (const comment of comments) {
    if (comment.profile) profilesById.set(comment.user_id, comment.profile);
  }
  if (profile) profilesById.set(profile.id, profile);

  // Flatten nested replies under their thread root.
  const rootIdFor = (comment: Comment) => {
    let current = comment;
    const seen = new Set<string>();
    while (current.parent_id && !seen.has(current.id)) {
      seen.add(current.id);
      const parent = commentsById.get(current.parent_id);
      if (!parent) break;
      current = parent;
    }
    return current.id;
  };

  const threadReplies = new Map<string, Comment[]>();
  for (const comment of comments) {
    if (!comment.parent_id) continue;
    const rootId = rootIdFor(comment);
    if (rootId === comment.id) continue;
    const list = threadReplies.get(rootId) ?? [];
    list.push(comment);
    threadReplies.set(rootId, list);
  }
  for (const list of threadReplies.values()) {
    list.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  return (
    <div className="flex flex-col gap-6 xl:min-h-0 xl:flex-1">
      <div className="flex shrink-0 flex-col gap-2 animate-fade-in-up">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {task.project && (
            <Link
              href={`/app/projects/${task.project.slug}`}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-secondary hover:text-foreground"
            >
              <FolderKanban className="h-3 w-3" />
              {task.project.name}
            </Link>
          )}
          <ChevronRight className="h-3 w-3 opacity-50" />
          {taskWorkstream && task.project ? (
            <Link
              href={`/app/projects/${task.project.slug}/workstreams/${taskWorkstream.slug}`}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Layers3 className="h-3 w-3" />
              {taskWorkstream.name}
            </Link>
          ) : (
            <span className="px-1.5 py-0.5">No workstream</span>
          )}
          {taskWorkstream && (
            <>
              <ChevronRight className="h-3 w-3 opacity-50" />
              {taskMilestone && task.project ? (
                <Link
                  href={`/app/projects/${task.project.slug}/workstreams/${taskWorkstream.slug}/milestones/${taskMilestone.slug}`}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Flag className="h-3 w-3" />
                  {taskMilestone.name}
                </Link>
              ) : (
                <span className="px-1.5 py-0.5">No milestone</span>
              )}
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <BackButton fallbackHref={backHref} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <TypeBadge type={task.type} />
          <span className="text-sm text-muted-foreground">#{task.number}</span>
          {awaitingApproval && (
            <Badge
              variant="outline"
              className={
                approvalStatus === 'rejected'
                  ? 'border-red-500/20 bg-red-500/10 text-[10px] text-red-600 dark:text-red-400'
                  : 'border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-600 dark:text-amber-400'
              }
            >
              {approvalStatus === 'rejected' ? 'Approval rejected' : 'Awaiting approval'}
            </Badge>
          )}
          {parentTask && (
            <Link
              href={`/app/tasks/${parentTask.number}`}
              className="flex max-w-[320px] items-center gap-1 rounded-md border border-border/60 bg-secondary/40 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
              title={`Subtask of #${parentTask.number} ${parentTask.title}`}
            >
              <CornerUpLeft className="h-3 w-3 shrink-0" />
              <span className="truncate">Subtask of #{parentTask.number} · {parentTask.title}</span>
            </Link>
          )}
        </div>
        {canDelete && !task.deleted_at && (
          <Button variant="ghost" size="sm" className="ml-auto px-2 text-destructive hover:text-destructive sm:px-3" onClick={() => setDeleteTaskOpen(true)}>
            <Trash2 className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Delete</span>
          </Button>
        )}
        {task.deleted_at && canRestore && (
          <Button variant="ghost" size="sm" className="ml-auto px-2 sm:px-3" onClick={restoreTask}>
            <RotateCcw className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Restore</span>
          </Button>
        )}
        </div>
      </div>

      {task.deleted_at && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive animate-fade-in-up">
          <Trash2 className="h-4 w-4 shrink-0" />
          This task is in deleted tasks{task.deleted_at ? ` (deleted ${formatRelativeTime(task.deleted_at)})` : ''}.
          {canRestore ? ' Use Restore to bring it back.' : ' Only users with restore permission can see and restore it.'}
        </div>
      )}

      {/* Delete task confirmation */}
      <ConfirmDeleteDialog
        open={deleteTaskOpen}
        onOpenChange={setDeleteTaskOpen}
        title="Delete Task"
        description={`This will move task #${task?.number} "${task?.title}" to deleted tasks. It will be hidden from all task lists; Super Admin can restore it later.`}
        confirmText={task?.title ?? ''}
        onConfirm={confirmDeleteTask}
        loading={deleteTaskLoading}
      />

      <Dialog
        open={moveProjectDialogOpen}
        onOpenChange={(open) => {
          if (!moveProjectLoading) setMoveProjectDialogOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Move task to another project</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1 text-sm">
            <p>
              Move task <span className="font-medium">#{task.number} {task.title}</span> to{' '}
              <span className="font-medium">{moveProjectTarget?.name ?? 'selected project'}</span>?
            </p>
            <div className="space-y-1 rounded-md border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
              <p>• Version, workstream and milestone links will be cleared.</p>
              <p>• Status will reset to Open.</p>
              <p>
                {subtasks.length > 0
                  ? `• ${subtasks.length} subtask${subtasks.length === 1 ? '' : 's'} will move with this task.`
                  : '• Subtasks will move with this task.'}
              </p>
              <p>• Comments, attachments, test cases, owner and CC stay with the task.</p>
              <p>• Old project docs and tag links will be removed.</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={moveProjectLoading}
              onClick={() => setMoveProjectDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={() => void moveTaskToProject()}
              disabled={moveProjectLoading || !moveProjectId}
            >
              {moveProjectLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Move task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 gap-6 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Main content */}
        <div className="flex min-w-0 flex-col gap-6 xl:min-h-0 xl:overflow-y-auto xl:pr-1">
          {/* Title */}
          <Card className="card-hover animate-fade-in-up stagger-1">
            <CardContent className="p-6">
              {editing ? (
                <div className="space-y-3">
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="text-lg font-semibold"
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={saveEdit}>Save</Button>
                    <Button size="sm" variant="outline" onClick={() => { setEditing(false); setEditTitle(task.title); }}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-4">
                  <h1 className="min-w-0 flex-1 break-words text-xl font-semibold tracking-tight [overflow-wrap:anywhere]">
                    {task.title}
                  </h1>
                  {canEdit && (
                    <Button variant="ghost" size="sm" className="shrink-0" onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Comments / Subtasks / Test Cases */}
          <Tabs
            value={detailTab}
            onValueChange={changeDetailTab}
            className="flex flex-col gap-3"
          >
            <TabsList className="grid h-auto w-full max-w-md grid-cols-3 self-start">
              <TabsTrigger value="comments" className="px-1 text-[11px] leading-tight whitespace-normal sm:text-sm">Comments ({comments.length})</TabsTrigger>
              <TabsTrigger value="subtasks" className="px-1 text-[11px] leading-tight whitespace-normal sm:text-sm">Subtasks ({subtasks.length})</TabsTrigger>
              <TabsTrigger value="testcases" className="px-1 text-[11px] leading-tight whitespace-normal sm:text-sm">Tests ({testCases.length})</TabsTrigger>
            </TabsList>
            <Card
              className={cn(
                'card-hover animate-fade-in-up stagger-2 flex shrink-0 flex-col overflow-hidden',
                detailTab === 'comments' && 'xl:h-[calc(100vh_-_15rem)] xl:min-h-[560px]'
              )}
            >
              <CardContent className="p-0 flex-1 flex flex-col overflow-hidden">
                <TabsContent value="comments" className="m-0 flex-1 flex-col overflow-hidden data-[state=active]:flex">
              {/* Comment list — chat style (top) */}
              {comments.length === 0 ? (
                <div className="py-10 flex-1 min-h-0">
                  <EmptyState
                    icon={MessageSquare}
                    title="No comments yet"
                    description={commentsLocked ? 'Comments are locked for this closed task' : 'Start the conversation'}
                  />
                </div>
              ) : (
                <div ref={commentsListRef} className="flex-1 overflow-y-auto px-5 pt-4 pb-2 space-y-4 min-h-0">
                  {commentGroups.map(({ comment, attachments: commentAttachments }) => {
                    const isMine = comment.user_id === user?.id;
                    const isEditingThis = !commentsLocked && editingCommentId === comment.id;
                    const groupedReactions = reactions
                      .filter((r: any) => r.comment_id === comment.id)
                      .reduce<Record<string, { count: number; mine: boolean; reactors: CommentReaction[] }>>((acc, r) => {
                        const prev = acc[r.emoji] ?? { count: 0, mine: false, reactors: [] };
                        acc[r.emoji] = {
                          count: prev.count + 1,
                          mine: prev.mine || r.user_id === user?.id,
                          reactors: [...prev.reactors, r],
                        };
                        return acc;
                      }, {});
                    const hasMultipleAttachments = commentAttachments.length > 1;
                    return (
                      <div key={comment.id} className={`flex min-w-0 gap-2.5 ${isMine ? 'flex-row-reverse' : ''}`}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="shrink-0 mt-0.5 cursor-default">
                              <UserAvatar profile={comment.profile} className="h-7 w-7" />
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {comment.profile?.full_name ?? comment.profile?.email ?? 'Unknown user'}
                          </TooltipContent>
                        </Tooltip>
                        <div className={`${isEditingThis ? 'flex-1 max-w-full' : 'max-w-[80%]'} min-w-0 ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                          <div
                            className={`max-w-full min-w-0 rounded-2xl px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap [overflow-wrap:anywhere] ${
                              isMine
                                ? 'bg-primary text-primary-foreground rounded-tr-sm [&_*]:selection:bg-white [&_*]:selection:text-primary selection:bg-white selection:text-primary'
                                : 'bg-secondary/70 text-foreground rounded-tl-sm'
                            } ${isEditingThis ? 'w-full' : ''}`}
                          >
                            {commentAttachments.length > 0 && (
                              <div className={hasMultipleAttachments ? 'grid grid-cols-2 gap-2 mb-2' : 'mb-2'}>
                                {commentAttachments.map((attachment, attachmentIndex) => {
                                  const attachmentUrl = getImageUrl(attachment.path);
                                  const key = `${attachment.path}-${attachmentIndex}`;
                                  if (isImageType(attachment.type) || !attachment.type) {
                                    return (
                                      <img
                                        key={key}
                                        src={attachmentUrl}
                                        alt={attachment.name ?? 'comment attachment'}
                                        className={
                                          hasMultipleAttachments
                                            ? 'max-h-64 w-full rounded-lg bg-black/10 object-contain cursor-pointer'
                                            : 'rounded-lg max-h-48 w-auto cursor-pointer'
                                        }
                                        onClick={() => setPreviewFile({ url: attachmentUrl, type: 'image' })}
                                      />
                                    );
                                  }
                                  if (isVideoType(attachment.type)) {
                                    return (
                                      <video
                                        key={key}
                                        src={attachmentUrl}
                                        className={
                                          hasMultipleAttachments
                                            ? 'max-h-64 w-full rounded-lg bg-black/10 cursor-pointer'
                                            : 'rounded-lg max-h-64 w-auto cursor-pointer'
                                        }
                                        controls
                                        preload="metadata"
                                        onClick={() => setPreviewFile({ url: attachmentUrl, type: 'video' })}
                                      />
                                    );
                                  }
                                  if (isPdfType(attachment.type)) {
                                    return (
                                      <button
                                        key={key}
                                        type="button"
                                        className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-3 py-2 w-full text-left hover:bg-accent/50 transition-colors"
                                        onClick={() => setPreviewFile({ url: attachmentUrl, type: 'pdf' })}
                                      >
                                        <FileIcon className="h-6 w-6 text-primary shrink-0" />
                                        <span className="flex flex-col min-w-0">
                                          <span className="text-sm font-medium truncate">{attachment.name ?? 'document.pdf'}</span>
                                          <span className="text-[11px] text-muted-foreground">PDF document — click to view</span>
                                        </span>
                                      </button>
                                    );
                                  }
                                  return (
                                    <a
                                      key={key}
                                      href={attachmentUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/50 px-3 py-2 w-full text-left hover:bg-accent/50 transition-colors"
                                    >
                                      <FileIcon className="h-6 w-6 text-primary shrink-0" />
                                      <span className="flex flex-col min-w-0">
                                        <span className="text-sm font-medium truncate">{attachment.name ?? 'Attachment'}</span>
                                        <span className="text-[11px] text-muted-foreground">Click to download</span>
                                      </span>
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                            {isEditingThis ? (
                              <div className="space-y-2">
                                <div className="relative">
                                  <MessageFormatToolbar
                                    className="mb-1.5"
                                    value={editingCommentText}
                                    onChange={setEditingCommentText}
                                    textareaRef={editCommentTextareaRef}
                                    aiTaskId={taskId || undefined}
                                    onFormat={(format, linkUrl) =>
                                      applyCommentFormatting(
                                        format,
                                        editingCommentText,
                                        setEditingCommentText,
                                        editCommentTextareaRef,
                                        linkUrl
                                      )
                                    }
                                  />
                                  <Textarea
                                    ref={editCommentTextareaRef}
                                    value={editingCommentText}
                                    onChange={(e) => handleMentionChange(e.target.value, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionQuery, setEditMentionIndex, setEditMentionOpen)}
                                    onKeyDown={(e) => {
                                      if (editMentionOpen) {
                                        handleMentionKeyDown(e, 'edit', editMentionOpen, editMentionCandidates, editMentionIndex, setEditMentionIndex, setEditMentionOpen, (m) => insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery), saveCommentEdit);
                                        return;
                                      }
                                      if (handleCommentFormatShortcut(e, editingCommentText, setEditingCommentText, editCommentTextareaRef)) return;
                                      if (handleCommentListEnter(e, editingCommentText, setEditingCommentText, editCommentTextareaRef)) return;
                                      handleMentionKeyDown(e, 'edit', editMentionOpen, editMentionCandidates, editMentionIndex, setEditMentionIndex, setEditMentionOpen, (m) => insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery), saveCommentEdit);
                                    }}
                                    rows={6}
                                    className="bg-background text-foreground text-sm resize min-h-[140px] max-w-full"
                                    autoFocus
                                  />
                                  {editMentionOpen && editMentionCandidates.length > 0 && (
                                    <div className="absolute bottom-full mb-2 w-72 rounded-xl border border-border bg-popover shadow-elevated z-20 overflow-hidden animate-fade-in-scale">
                                      <p className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider border-b border-border/60">
                                        Mention someone
                                      </p>
                                      <div className="max-h-48 overflow-y-auto p-1">
                                        {editMentionCandidates.map((m, i) => (
                                          <button
                                            key={m.id}
                                            type="button"
                                            onMouseDown={(e) => { e.preventDefault(); insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery); }}
                                            onMouseEnter={() => setEditMentionIndex(i)}
                                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${
                                              i === editMentionIndex ? 'bg-accent text-accent-foreground' : ''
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
                                <div className="flex gap-1.5 justify-end">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 px-2 text-xs text-primary-foreground hover:text-primary-foreground hover:bg-primary/80"
                                    onClick={() => { setEditingCommentId(null); setEditingCommentText(''); }}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 px-2 text-xs"
                                    onClick={saveCommentEdit}
                                    disabled={commentEditLoading || !editingCommentText.trim()}
                                  >
                                    {commentEditLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Save'}
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <>
                                {comment.message.trim() !== '' && comment.message.trim() !== ' ' && (
                                  <FormattedMessage
                                    text={comment.message}
                                    members={members}
                                    currentUserId={user?.id}
                                  />
                                )}
                                {comment.edited_at && (
                                  <span className={`block mt-1 text-[10px] ${isMine ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                                    (edited)
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          {!isEditingThis && (
                            <div className={`flex flex-wrap items-center gap-1 mt-1 ${isMine ? 'justify-end' : ''}`}>
                              {Object.entries(groupedReactions).map(([emoji, info]) => (
                                <Popover
                                  key={emoji}
                                  open={
                                    reactionDetailsFor?.commentId === comment.id &&
                                    reactionDetailsFor.emoji === emoji
                                  }
                                  onOpenChange={(open) => {
                                    if (!open) {
                                      setReactionDetailsFor((current) =>
                                        current?.commentId === comment.id && current.emoji === emoji
                                          ? null
                                          : current
                                      );
                                    }
                                  }}
                                >
                                  <PopoverAnchor asChild>
                                    <button
                                      type="button"
                                      onClick={() => handleReactionClick(comment.id, emoji)}
                                      onPointerDown={startReactionLongPress(comment.id, emoji)}
                                      onPointerMove={moveReactionLongPress}
                                      onPointerUp={clearReactionLongPress}
                                      onPointerCancel={clearReactionLongPress}
                                      onPointerLeave={clearReactionLongPress}
                                      onContextMenu={(e) => e.preventDefault()}
                                      onKeyDown={() => {
                                        reactionLongPressTriggered.current = false;
                                      }}
                                      className={cn(
                                        'flex select-none items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors',
                                        info.mine
                                          ? 'border-primary/40 bg-primary/10'
                                          : 'border-border/60 bg-secondary/40 hover:bg-secondary/70'
                                      )}
                                      title={
                                        info.mine
                                          ? 'Remove your reaction · long press to see who reacted'
                                          : 'Add reaction · long press to see who reacted'
                                      }
                                    >
                                      <span className="text-sm leading-none">{emoji}</span>
                                      <span className="text-[10px] font-semibold text-muted-foreground">{info.count}</span>
                                    </button>
                                  </PopoverAnchor>
                                  <PopoverContent
                                    align={isMine ? 'end' : 'start'}
                                    side="top"
                                    className="w-60 overflow-hidden p-0"
                                    onFocusOutside={(event) => {
                                      // The popover opens while the finger is still down; on release mobile
                                      // moves focus back to the chip, which would dismiss it instantly.
                                      event.preventDefault();
                                    }}
                                  >
                                    <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
                                      <span className="text-base leading-none">{emoji}</span>
                                      <span className="text-xs font-semibold">
                                        {info.count} {info.count === 1 ? 'reaction' : 'reactions'}
                                      </span>
                                    </div>
                                    <div className="max-h-56 overflow-y-auto p-1">
                                      {info.reactors.map((reaction) => {
                                        const reactor = reaction.profile ?? profilesById.get(reaction.user_id);
                                        const isMe = reaction.user_id === user?.id;
                                        return (
                                          <div
                                            key={reaction.id}
                                            className="flex items-center gap-2 rounded-md px-2 py-1.5"
                                          >
                                            <UserAvatar profile={reactor} className="h-6 w-6 shrink-0" />
                                            <span className="min-w-0 flex-1 truncate text-sm">
                                              {reactor?.full_name ?? reactor?.email ?? 'Unknown user'}
                                            </span>
                                            {isMe && (
                                              <span className="text-[10px] font-medium text-muted-foreground">You</span>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </PopoverContent>
                                </Popover>
                              ))}
                              {!commentsLocked && (
                              <Popover
                                open={reactionPickerFor === comment.id}
                                onOpenChange={(open) => setReactionPickerFor(open ? comment.id : null)}
                              >
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground/50 transition-colors hover:bg-secondary/60 hover:text-foreground"
                                    title="Add reaction"
                                  >
                                    <SmilePlus className="h-3.5 w-3.5" />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent align={isMine ? 'end' : 'start'} className="w-auto p-1.5">
                                  <div className="flex items-center gap-0.5">
                                    {REACTION_EMOJIS.map((emoji: any) => (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => toggleReaction(comment.id, emoji)}
                                        className="h-8 w-8 rounded-lg text-lg leading-none transition-colors hover:bg-accent"
                                      >
                                        {emoji}
                                      </button>
                                    ))}
                                  </div>
                                </PopoverContent>
                              </Popover>
                              )}
                            </div>
                          )}
                          <div className={`flex items-center gap-2 mt-1 px-1 text-[11px] text-muted-foreground ${isMine ? 'flex-row-reverse' : ''}`}>
                            <span className="font-medium">
                              {comment.profile?.full_name ?? comment.profile?.email}
                            </span>
                            <span>{formatRelativeTime(comment.created_at)}</span>
                            {!isEditingThis && (
                              <button
                                onClick={() => copyComment(comment)}
                                className="text-muted-foreground/60 hover:text-foreground transition-colors"
                                title="Copy message"
                              >
                                {copiedCommentId === comment.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              </button>
                            )}
                            {!isEditingThis && !commentsLocked && (
                              <button
                                onClick={() => startReply(comment)}
                                className="text-muted-foreground/60 hover:text-foreground transition-colors"
                                title="Reply in thread"
                              >
                                <Reply className="h-3 w-3" />
                              </button>
                            )}
                            {!isEditingThis && can('task.subtask.create') && (
                              <button
                                type="button"
                                onClick={() => openSubtaskDialog(comment)}
                                className="text-muted-foreground/60 hover:text-foreground transition-colors"
                                title="Move message to subtask"
                                aria-label="Move message to subtask"
                              >
                                <GitBranchPlus className="h-3 w-3" />
                              </button>
                            )}
                            {isMine && !isEditingThis && !commentsLocked && (
                              <button
                                onClick={() => {
                                  setEditingCommentId(comment.id);
                                  setEditingCommentText(comment.message.trim() === ' ' ? '' : comment.message);
                                }}
                                className="text-muted-foreground/60 hover:text-foreground transition-colors"
                                title="Edit message"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                            {isMine && !isEditingThis && !commentsLocked && (
                              <button
                                onClick={() => requestDeleteComment(comment)}
                                className="text-muted-foreground/60 hover:text-destructive transition-colors"
                                title="Delete message"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>

                          {/* Thread */}
                          {(threadReplies.get(comment.id)?.length ?? 0) > 0 && (() => {
                            const replies = threadReplies.get(comment.id)!;
                            const collapsed = collapsedThreads.has(comment.id);
                            return (
                              <div className="mt-2 w-full overflow-hidden rounded-xl border border-border/60 bg-secondary/20">
                                <button
                                  type="button"
                                  onClick={() => toggleThread(comment.id)}
                                  className="flex w-full items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary/40 hover:text-foreground"
                                >
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  {replies.length} {replies.length === 1 ? 'reply' : 'replies'}
                                  {collapsed ? (
                                    <ChevronDown className="ml-auto h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronUp className="ml-auto h-3.5 w-3.5" />
                                  )}
                                </button>
                                {!collapsed && (
                                  <div className="space-y-2.5 border-t border-border/50 px-3 py-2.5">
                                    {replies.map((reply) => {
                                      const replyParent = reply.parent_id ? commentsById.get(reply.parent_id) : null;
                                      const replyIsMine = reply.user_id === user?.id;
                                      const replyAttachments = getCommentAttachments(reply);
                                      return (
                                        <div key={reply.id} className="flex gap-2">
                                          <UserAvatar profile={reply.profile} className="mt-0.5 h-6 w-6 shrink-0" />
                                          <div className="min-w-0 flex-1">
                                            {replyParent && replyParent.id !== comment.id && (
                                              <p className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                                                <CornerDownRight className="h-3 w-3" />
                                                replying to{' '}
                                                <span className="font-medium">
                                                  {replyParent.profile?.full_name ?? replyParent.profile?.email}
                                                </span>
                                              </p>
                                            )}
                                            {!commentsLocked && editingCommentId === reply.id ? (
                                              <div className="w-full space-y-2">
                                                <div className="relative">
                                                  <MessageFormatToolbar
                                                    className="mb-1.5"
                                                    value={editingCommentText}
                                                    onChange={setEditingCommentText}
                                                    textareaRef={editCommentTextareaRef}
                                                    aiTaskId={taskId || undefined}
                                                    onFormat={(format, linkUrl) =>
                                                      applyCommentFormatting(
                                                        format,
                                                        editingCommentText,
                                                        setEditingCommentText,
                                                        editCommentTextareaRef,
                                                        linkUrl
                                                      )
                                                    }
                                                  />
                                                  <Textarea
                                                    value={editingCommentText}
                                                    onChange={(e) => handleMentionChange(e.target.value, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionQuery, setEditMentionIndex, setEditMentionOpen)}
                                                    onKeyDown={(e) => {
                                                      if (editMentionOpen) {
                                                        handleMentionKeyDown(e, 'edit', editMentionOpen, editMentionCandidates, editMentionIndex, setEditMentionIndex, setEditMentionOpen, (m) => insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery), saveCommentEdit);
                                                        return;
                                                      }
                                                      if (handleCommentFormatShortcut(e, editingCommentText, setEditingCommentText, editCommentTextareaRef)) return;
                                                      if (handleCommentListEnter(e, editingCommentText, setEditingCommentText, editCommentTextareaRef)) return;
                                                      handleMentionKeyDown(e, 'edit', editMentionOpen, editMentionCandidates, editMentionIndex, setEditMentionIndex, setEditMentionOpen, (m) => insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery), saveCommentEdit);
                                                    }}
                                                    rows={4}
                                                    className="bg-background text-foreground text-sm resize min-h-[100px] max-w-full"
                                                    autoFocus
                                                  />
                                                  {editMentionOpen && editMentionCandidates.length > 0 && (
                                                    <div className="absolute bottom-full mb-2 w-72 rounded-xl border border-border bg-popover shadow-elevated z-20 overflow-hidden animate-fade-in-scale">
                                                      <p className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider border-b border-border/60">
                                                        Mention someone
                                                      </p>
                                                      <div className="max-h-48 overflow-y-auto p-1">
                                                        {editMentionCandidates.map((m, i) => (
                                                          <button
                                                            key={m.id}
                                                            type="button"
                                                            onMouseDown={(e) => { e.preventDefault(); insertMention(m, 'edit', editCommentTextareaRef, editingCommentText, setEditingCommentText, setEditMentionOpen, setEditMentionQuery); }}
                                                            onMouseEnter={() => setEditMentionIndex(i)}
                                                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${
                                                              i === editMentionIndex ? 'bg-accent text-accent-foreground' : ''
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
                                                <div className="flex gap-1.5 justify-end">
                                                  <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 px-2 text-xs"
                                                    onClick={() => { setEditingCommentId(null); setEditingCommentText(''); }}
                                                  >
                                                    Cancel
                                                  </Button>
                                                  <Button
                                                    size="sm"
                                                    className="h-7 px-2 text-xs"
                                                    onClick={saveCommentEdit}
                                                    disabled={commentEditLoading || !editingCommentText.trim()}
                                                  >
                                                    {commentEditLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Save'}
                                                  </Button>
                                                </div>
                                              </div>
                                            ) : (
                                            <div
                                              className={cn(
                                                'max-w-full min-w-0 rounded-xl px-3.5 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap [overflow-wrap:anywhere]',
                                                replyIsMine
                                                  ? 'rounded-tr-sm bg-primary text-primary-foreground [&_*]:selection:bg-white [&_*]:selection:text-primary selection:bg-white selection:text-primary'
                                                  : 'rounded-tl-sm bg-secondary/70 text-foreground'
                                              )}
                                            >
                                              {replyAttachments.length > 0 && (
                                                <div className="mb-1.5 flex flex-wrap gap-1.5">
                                                  {replyAttachments.map((attachment, attachmentIndex) => {
                                                    const url = getImageUrl(attachment.path);
                                                    const key = `${attachment.path}-${attachmentIndex}`;
                                                    if (isImageType(attachment.type) || !attachment.type) {
                                                      return (
                                                        <img
                                                          key={key}
                                                          src={url}
                                                          alt={attachment.name ?? 'reply attachment'}
                                                          className="h-20 w-20 cursor-pointer rounded-md object-cover"
                                                          onClick={() => setPreviewFile({ url, type: 'image' })}
                                                        />
                                                      );
                                                    }
                                                    return (
                                                      <a
                                                        key={key}
                                                        href={url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="flex items-center gap-1 rounded-md border border-border/60 bg-card/50 px-2 py-1 text-[11px] hover:bg-accent/50"
                                                      >
                                                        <FileIcon className="h-3 w-3 text-primary" />
                                                        {attachment.name ?? 'File'}
                                                      </a>
                                                    );
                                                  })}
                                                </div>
                                              )}
                                              {reply.message.trim() !== '' && reply.message.trim() !== ' ' && (
                                                <FormattedMessage
                                                  text={reply.message}
                                                  members={members}
                                                  currentUserId={user?.id}
                                                />
                                              )}
                                              {reply.edited_at && (
                                                <span className="mt-1 block text-[10px] opacity-70">(edited)</span>
                                              )}
                                            </div>
                                            )}
                                            <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
                                              <span className="font-medium">
                                                {reply.profile?.full_name ?? reply.profile?.email}
                                              </span>
                                              <span>{formatRelativeTime(reply.created_at)}</span>
                                              <button
                                                onClick={() => copyComment(reply)}
                                                className="text-muted-foreground/60 transition-colors hover:text-foreground"
                                                title="Copy message"
                                              >
                                                {copiedCommentId === reply.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                              </button>
                                              {!commentsLocked && (
                                              <button
                                                onClick={() => startReply(reply)}
                                                className="text-muted-foreground/60 transition-colors hover:text-foreground"
                                                title="Reply in thread"
                                              >
                                                <Reply className="h-3 w-3" />
                                              </button>
                                              )}
                                              {can('task.subtask.create') && (
                                                <button
                                                  type="button"
                                                  onClick={() => openSubtaskDialog(reply)}
                                                  className="text-muted-foreground/60 transition-colors hover:text-foreground"
                                                  title="Move message to subtask"
                                                  aria-label="Move message to subtask"
                                                >
                                                  <GitBranchPlus className="h-3 w-3" />
                                                </button>
                                              )}
                                              {!commentsLocked && replyIsMine && editingCommentId !== reply.id && (
                                                <button
                                                  onClick={() => {
                                                    setEditingCommentId(reply.id);
                                                    setEditingCommentText(reply.message.trim() === ' ' ? '' : reply.message);
                                                  }}
                                                  className="text-muted-foreground/60 transition-colors hover:text-foreground"
                                                  title="Edit message"
                                                >
                                                  <Pencil className="h-3 w-3" />
                                                </button>
                                              )}
                                              {!commentsLocked && replyIsMine && editingCommentId !== reply.id && (
                                                <button
                                                  onClick={() => requestDeleteComment(reply)}
                                                  className="text-muted-foreground/60 transition-colors hover:text-destructive"
                                                  title="Delete message"
                                                >
                                                  <Trash2 className="h-3 w-3" />
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* New comment (bottom) */}
              {commentsLocked ? (
                <div className="flex items-center gap-2.5 border-t border-border/60 bg-secondary/20 px-4 py-4 text-sm text-muted-foreground shrink-0">
                  <Lock className="h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">Comments are locked</p>
                    <p className="text-xs text-muted-foreground">
                      This task is {task.status === 'cancelled' ? 'cancelled' : 'closed'}. Reopen it to allow new messages.
                    </p>
                  </div>
                </div>
              ) : (
              <div className="flex gap-3 border-t border-border/60 p-4 shrink-0">
                <UserAvatar profile={profile} className="h-8 w-8 shrink-0" />
                <div className="min-w-0 flex-1 space-y-2">
                  {replyTo && (
                    <div className="flex min-w-0 items-start justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-medium text-primary">
                            Replying to {replyTo.profile?.full_name ?? replyTo.profile?.email ?? 'message'}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">{messagePreview(replyTo)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReplyTo(null)}
                        className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                        title="Cancel reply"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {commentFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {commentFiles.map((attachment, index) => (
                        <div key={`${attachment.file.name}-${index}`} className="relative max-w-[320px]">
                          {isImageType(attachment.file.type) ? (
                            <img
                              src={attachment.url}
                              alt={attachment.file.name}
                              className="h-24 w-24 object-cover rounded-lg border border-border"
                            />
                          ) : isVideoType(attachment.file.type) ? (
                            <video
                              src={attachment.url}
                              className="h-28 rounded-lg border border-border"
                              controls
                              muted
                            />
                          ) : (
                            <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2">
                              <FileIcon className="h-8 w-8 text-muted-foreground shrink-0" />
                              <span className="text-sm font-medium truncate max-w-[200px]">{attachment.file.name}</span>
                            </div>
                          )}
                          <Button
                            variant="destructive"
                            size="icon"
                            className="absolute -top-2 -right-2 h-6 w-6"
                            onClick={() => removeCommentFile(index)}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="relative">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <MessageFormatToolbar
                        onFormat={(format, linkUrl) =>
                          applyCommentFormatting(format, newComment, setNewComment, commentTextareaRef, linkUrl)
                        }
                        disabled={commentsLocked || !can('task.comment.create')}
                      />
                      {draftRestored && (
                        <span className="text-[11px] text-muted-foreground">Draft restored</span>
                      )}
                    </div>
                    <Textarea
                      ref={commentTextareaRef}
                      placeholder="Write a comment... use @ to mention, Ctrl+B bold, Ctrl+I italic"
                      value={newComment}
                      onChange={(e) => handleMentionChange(e.target.value, 'comment', commentTextareaRef, newComment, setNewComment, setMentionQuery, setMentionIndex, setMentionOpen)}
                      onKeyDown={(e) => {
                        if (mentionOpen) {
                          handleMentionKeyDown(e, 'comment', mentionOpen, mentionCandidates, mentionIndex, setMentionIndex, setMentionOpen, (m) => insertMention(m, 'comment', commentTextareaRef, newComment, setNewComment, setMentionOpen, setMentionQuery), addComment);
                          return;
                        }
                        if (handleCommentFormatShortcut(e, newComment, setNewComment, commentTextareaRef)) return;
                        if (handleCommentListEnter(e, newComment, setNewComment, commentTextareaRef)) return;
                        handleMentionKeyDown(e, 'comment', mentionOpen, mentionCandidates, mentionIndex, setMentionIndex, setMentionOpen, (m) => insertMention(m, 'comment', commentTextareaRef, newComment, setNewComment, setMentionOpen, setMentionQuery), addComment);
                      }}
                      onPaste={handleCommentPaste}
                      rows={3}
                    />
                    {mentionOpen && mentionCandidates.length > 0 && (
                      <div className="absolute bottom-full mb-2 w-72 rounded-xl border border-border bg-popover shadow-elevated z-20 overflow-hidden animate-fade-in-scale">
                        <p className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider border-b border-border/60">
                          Mention someone
                        </p>
                        <div className="max-h-48 overflow-y-auto p-1">
                          {mentionCandidates.map((m, i) => (
                            <button
                              key={m.id}
                              type="button"
                              onMouseDown={(e) => { e.preventDefault(); insertMention(m, 'comment', commentTextareaRef, newComment, setNewComment, setMentionOpen, setMentionQuery); }}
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
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <input
                        ref={commentImageInputRef}
                        type="file"
                        multiple
                        accept="image/*,video/*,application/pdf,.md,.markdown,text/markdown"
                        className="hidden"
                        onChange={(e) => {
                          const files = Array.from(e.target.files ?? []);
                          if (files.length) applyCommentFiles(files);
                          if (commentImageInputRef.current) commentImageInputRef.current.value = '';
                        }}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => commentImageInputRef.current?.click()}
                        disabled={imageUploading || !can('task.attachment.upload')}
                      >
                        {imageUploading ? (
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                          <FileIcon className="h-4 w-4 mr-2" />
                        )}
                        {imageUploading ? 'Uploading...' : 'Attach'}
                      </Button>
                    </div>
                    <div className="flex items-center gap-2">
                      <MessageAiTools
                        variant="composer"
                        value={newComment}
                        onChange={(next) => {
                          setNewComment(next);
                          setMentionOpen(false);
                          setMentionQuery(null);
                        }}
                        textareaRef={commentTextareaRef}
                        taskId={taskId || undefined}
                        disabled={!can('task.comment.create') || commentLoading}
                        onApplyTaskCommand={canUseTaskCommand ? applyTaskCommand : undefined}
                      />
                      <Button
                        size="sm"
                        onClick={addComment}
                        disabled={(!newComment.trim() && commentFiles.length === 0) || commentLoading || imageUploading || !can('task.comment.create')}
                      >
                        {commentLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
                        Send
                      </Button>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground/60 text-right">
                    <kbd className="px-1 py-0.5 rounded border border-border/60 bg-secondary/50 text-[10px] font-mono">Ctrl</kbd>
                    {' + '}
                    <kbd className="px-1 py-0.5 rounded border border-border/60 bg-secondary/50 text-[10px] font-mono">Enter</kbd>
                    {' '}to send
                  </p>
                </div>
              </div>
              )}
                </TabsContent>

                <TabsContent value="subtasks" className="m-0 flex-1 overflow-y-auto p-5 space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">
                          {subtaskDoneCount} of {subtasks.length} completed
                        </span>
                        <span className="font-medium">{subtaskProgress}%</span>
                      </div>
                      <Progress value={subtaskProgress} className="h-1.5" />
                    </div>
                    <Button size="sm" variant="outline" onClick={() => openSubtaskDialog()} disabled={!can('task.subtask.create')}>
                      <Plus className="h-4 w-4 mr-1.5" />
                      Add subtask
                    </Button>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                    <Input
                      value={subtaskSearch}
                      onChange={(e) => setSubtaskSearch(e.target.value)}
                      placeholder="Search subtasks..."
                      className="h-9 w-full text-xs sm:w-44"
                    />
                    <MultiSelect
                      options={taskStatusOptions.map((status) => ({
                        value: status.value,
                        label: status.label,
                        hint: String(subtasks.filter((sub) => sub.status === status.value).length),
                      }))}
                      selected={subtaskStatusFilters}
                      onChange={setSubtaskStatusFilters}
                      placeholder="All statuses"
                      searchPlaceholder="Search statuses..."
                      className="w-full sm:w-40"
                    />
                    <MultiSelect
                      options={TASK_TYPES.map((type) => ({ value: type.value, label: type.label }))}
                      selected={subtaskTypeFilters}
                      onChange={setSubtaskTypeFilters}
                      placeholder="All types"
                      searchPlaceholder="Search types..."
                      className="w-full sm:w-32"
                    />
                    <MultiSelect
                      options={TASK_PRIORITIES.map((priority) => ({ value: priority.value, label: priority.label }))}
                      selected={subtaskPriorityFilters}
                      onChange={setSubtaskPriorityFilters}
                      placeholder="All priorities"
                      searchPlaceholder="Search priorities..."
                      className="w-full sm:w-36"
                    />
                    <MultiSelect
                      options={subtaskAssigneeOptions.map((person) => ({
                        value: person.id,
                        label: userLabel(person),
                      }))}
                      selected={subtaskAssigneeFilters}
                      onChange={setSubtaskAssigneeFilters}
                      placeholder="Any owner"
                      searchPlaceholder="Search people..."
                      className="w-full sm:w-40"
                    />
                  </div>

                  {filteredSubtasks.length === 0 ? (
                    <p className="py-2 text-center text-xs text-muted-foreground">
                      {subtasks.length === 0
                        ? 'No subtasks yet. Break this task into smaller pieces.'
                        : 'No subtasks match these filters.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {subtaskPageItems.map((sub) => (
                        <Link
                          key={sub.id}
                          href={`/app/tasks/${sub.number}`}
                          className="flex items-center gap-2.5 rounded-lg border border-border/50 px-3 py-2 transition-colors hover:border-border hover:bg-accent/40"
                        >
                          <TypeBadge type={sub.type} />
                          <span className="font-mono text-[11px] text-muted-foreground">#{sub.number}</span>
                          <span className="min-w-0 flex-1 truncate text-sm">{sub.title}</span>
                          {sub.assignee && (
                            <span
                              className="flex shrink-0 items-center gap-1.5"
                              title={userLabel(sub.assignee)}
                            >
                              <UserAvatar profile={sub.assignee} className="h-5 w-5 shrink-0" />
                              <span className="hidden max-w-[10rem] truncate text-xs text-muted-foreground sm:inline">
                                {sub.assignee.full_name?.trim() || sub.assignee.email}
                              </span>
                            </span>
                          )}
                          {sub.approval_status === 'pending' && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-600 dark:text-amber-400"
                            >
                              Approval pending
                            </Badge>
                          )}
                          <StatusBadge
                            status={sub.status}
                            label={getTaskStatusLabelForWorkstream(sub.status, taskWorkstreamKind)}
                          />
                        </Link>
                      ))}
                    </div>
                  )}
                  <PaginationControls
                    page={subtaskPage}
                    pageSize={SUBTASK_PAGE_SIZE}
                    total={filteredSubtasks.length}
                    onPageChange={setSubtaskPage}
                  />
                </TabsContent>
                <TabsContent value="testcases" className="m-0 flex-1 overflow-y-auto p-5 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {testCases.filter((tc) => tc.checked).length}/{testCases.length} checked
                  </p>
              <div className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    placeholder="Test case title..."
                    value={newTestCase}
                    onChange={(e) => setNewTestCase(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addTestCase();
                      }
                    }}
                  />
                  <Button size="sm" onClick={addTestCase} disabled={!user || !newTestCase.trim() || !can('task.test_case.create')}>
                    Add
                  </Button>
                </div>
                <Textarea
                  placeholder="Description / end-to-end steps (optional)..."
                  value={newTestCaseDescription}
                  onChange={(e) => setNewTestCaseDescription(e.target.value)}
                  rows={2}
                  className="resize-y text-xs"
                />
              </div>
              {testCases.length === 0 ? (
                <p className="py-2 text-center text-xs text-muted-foreground">
                  No test cases yet. Add the cases that must pass before testing is complete.
                </p>
              ) : (
                <Accordion type="multiple" className="space-y-1.5">
                  {testCases.map((tc) => {
                    const checkedBy = tc.checked_by
                      ? members.find((m) => m.id === tc.checked_by)
                      : null;
                    return (
                      <AccordionItem
                        key={tc.id}
                        value={tc.id}
                        className="rounded-lg border border-border/50 px-3 data-[state=open]:bg-secondary/20"
                      >
                        <div className="flex items-start gap-2.5 py-2">
                          <Checkbox
                            checked={tc.checked}
                            onCheckedChange={() => toggleTestCase(tc)}
                            disabled={!user || !can('task.test_case.check')}
                            className="mt-0.5"
                            aria-label={`Mark "${tc.title}" as checked`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className={cn('text-sm break-words', tc.checked && 'text-muted-foreground line-through')}>
                              {tc.title}
                            </p>
                            {tc.checked && (
                              <p className="text-[11px] text-muted-foreground">
                                Checked by {checkedBy?.full_name ?? checkedBy?.email ?? 'unknown user'}
                                {tc.checked_at ? ` · ${formatRelativeTime(tc.checked_at)}` : ''}
                              </p>
                            )}
                          </div>
                          {canManageTestCase(tc) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                              onClick={() => deleteTestCase(tc)}
                              aria-label="Delete test case"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <AccordionTrigger
                            className="!flex-none !justify-center !px-1 !py-0"
                            aria-label={`Description for ${tc.title}`}
                          />
                        </div>
                        <AccordionContent className="pb-3 pl-8">
                          {editingTestCase === tc.id ? (
                            <div className="space-y-2">
                              <Input
                                value={editTitleDraft}
                                onChange={(e) => setEditTitleDraft(e.target.value)}
                                placeholder="Test case title"
                                className="h-8 text-xs"
                              />
                              <Textarea
                                value={descriptionDraft}
                                onChange={(e) => setDescriptionDraft(e.target.value)}
                                rows={4}
                                placeholder="Describe the end-to-end steps and expected result..."
                                className="text-xs"
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => saveTestCaseEdit(tc)}>
                                  Save
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setEditingTestCase(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                                {tc.description || 'No description yet.'}
                              </p>
                              {canManageTestCase(tc) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-[11px]"
                                  onClick={() => {
                                    setEditingTestCase(tc.id);
                                    setEditTitleDraft(tc.title);
                                    setDescriptionDraft(tc.description ?? '');
                                  }}
                                >
                                  Edit
                                </Button>
                              )}
                            </div>
                          )}
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )}
                  <p className="text-[11px] text-muted-foreground">
                    After development is complete and the task is in Testing, check every case before marking Testing Completed.
                  </p>
                </TabsContent>
              </CardContent>
            </Card>
          </Tabs>
        </div>

        {/* Sidebar */}
        <div className="flex flex-col gap-6 xl:min-h-0 xl:overflow-y-auto xl:pr-1">
          <Card className="card-hover animate-fade-in-up stagger-2">
            <CardHeader>
              <CardTitle className="text-sm">Properties</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Status */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Status</label>
                <Select
                  value={task.status}
                  onValueChange={(v) => updateTask({ status: v as Task['status'] })}
                  disabled={!canEditField('task.status.update') || awaitingApproval}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {taskStatusOptions.map((s) => (
                      <SelectItem
                        key={s.value}
                        value={s.value}
                        disabled={
                          !canTransitionStatus(task.status, s.value as Task['status']) ||
                          (s.value === 'test_release' && !allTestCasesChecked)
                        }
                      >
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Flow: Open → In Progress → Development Completed → Testing → Testing Completed → Released. You can move back to an earlier status at any time. Paused can be used anytime and resumed; Cancelled anytime.
                </p>
                {awaitingApproval && (
                  <p className="text-[11px] text-muted-foreground">
                    {approvalStatus === 'rejected'
                      ? 'Rejected by the owner — request approval again after updating the task.'
                      : `Waiting for ${task.assignee?.full_name ?? task.assignee?.email ?? 'the owner'} to approve before work starts.`}
                  </p>
                )}
              </div>

              {/* Approval */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Approval</label>
                <div className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-secondary/30 px-2.5 py-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={
                        approvalStatus === 'approved'
                          ? 'border-green-500/20 bg-green-500/10 text-[10px] text-green-600 dark:text-green-400'
                          : approvalStatus === 'rejected'
                            ? 'border-red-500/20 bg-red-500/10 text-[10px] text-red-600 dark:text-red-400'
                            : 'border-amber-500/20 bg-amber-500/10 text-[10px] text-amber-600 dark:text-amber-400'
                      }
                    >
                      {approvalStatus === 'approved'
                        ? 'Approved'
                        : approvalStatus === 'rejected'
                          ? 'Rejected'
                          : 'Pending'}
                    </Badge>
                    {approvalStatus === 'approved' && task.approved_at && (
                      <span className="text-[10px] text-muted-foreground">
                        {formatRelativeTime(task.approved_at)}
                      </span>
                    )}
                    {!task.assignee_id && (
                      <span className="text-[10px] text-muted-foreground">No approval needed</span>
                    )}
                  </div>
                  {(canApprove || canRequestApproval) && (
                    <div className="flex shrink-0 flex-wrap justify-end gap-1">
                      {canApprove && (
                        <>
                          <Button
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => updateTask({ approval_status: 'approved' })}
                          >
                            Approve
                          </Button>
                          {approvalStatus !== 'rejected' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-xs"
                              onClick={() => updateTask({ approval_status: 'rejected' })}
                            >
                              Reject
                            </Button>
                          )}
                        </>
                      )}
                      {canRequestApproval && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => updateTask({ approval_status: 'pending' })}
                        >
                          Request approval
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Priority */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Priority</label>
                <Select
                  value={task.priority}
                  onValueChange={(v) => updateTask({ priority: v as Task['priority'] })}
                  disabled={!canEditField('task.priority.update')}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((p: any) => (
                      <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Type */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Type</label>
                <Select
                  value={task.type}
                  onValueChange={(v) => updateTask({ type: v as Task['type'] })}
                  disabled={!canEditField('task.type.update')}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((t: any) => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Owner */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Owner</label>
                <Popover open={assigneeOpen} onOpenChange={setAssigneeOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={assigneeOpen}
                      disabled={!canEditField('task.assignee.update')}
                      className="w-full justify-between font-normal h-9"
                    >
                      {task.assignee
                        ? task.assignee.full_name ?? task.assignee.email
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
                              updateTask({ assignee_id: null });
                              setAssigneeOpen(false);
                            }}
                          >
                            <Check
                              className={cn(
                                'mr-2 h-4 w-4',
                                !task.assignee_id ? 'opacity-100' : 'opacity-0'
                              )}
                            />
                            Unassigned
                          </CommandItem>
                          {members.map((m: any) => (
                            <CommandItem
                              key={m.id}
                              value={`${m.full_name ?? ''} ${m.email}`}
                              onSelect={() => {
                                updateTask({ assignee_id: m.id });
                                setAssigneeOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  task.assignee_id === m.id ? 'opacity-100' : 'opacity-0'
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

              {/* CC */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">CC</label>
                <MultiSelect
                  options={members.map((m: any) => ({
                    value: m.id,
                    label: m.full_name ?? m.email,
                  }))}
                  selected={taskCc.map((person) => person.id)}
                  onChange={(ids) => void saveTaskCc(ids)}
                  placeholder="Add teammates to CC..."
                  searchPlaceholder="Search members..."
                  emptyText="No members found."
                  className="w-full"
                  disabled={ccSaving || !canEditField('task.update')}
                />
                {taskCc.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {taskCc.map((person) => (
                      <Badge key={person.id} variant="secondary" className="text-[10px] font-normal">
                        {userLabel(person)}
                      </Badge>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-muted-foreground">
                  CCed teammates get comment and status updates.
                </p>
              </div>

              {/* Private */}
              <div className="flex items-start justify-between gap-3 rounded-lg border border-border/60 p-3">
                <div className="min-w-0">
                  <label className="text-xs font-medium">Private task</label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Only the reporter, owner, CC recipients and super admins can see or open this task.
                  </p>
                </div>
                <Switch
                  checked={task.is_private}
                  onCheckedChange={(value) => updateTask({ is_private: value })}
                  disabled={!canEditField('task.private.update')}
                />
              </div>

              {/* Workstream */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Workstream</label>
                <Select
                  value={task.workstream_id ?? 'none'}
                  onValueChange={changeWorkstream}
                  disabled={!canEditField('task.move')}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No workstream</SelectItem>
                    {workstreams.map((stream) => (
                      <SelectItem key={stream.id} value={stream.id}>{stream.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Moving to another stream resets status to Open.
                </p>
              </div>

              {/* Milestone */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Milestone</label>
                <Select
                  value={task.milestone_id ?? undefined}
                  onValueChange={(v) => updateTask({ milestone_id: v })}
                  disabled={!canEditField('task.move') || milestones.length === 0}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select a milestone" />
                  </SelectTrigger>
                  <SelectContent>
                    {milestones
                      .filter((milestone) => !milestone.archived_at || milestone.id === task.milestone_id)
                      .map((milestone) => (
                        <SelectItem key={milestone.id} value={milestone.id}>{milestone.name}</SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {task.workstream_id && (
                  <p className="text-[11px] text-muted-foreground">
                    Workstream tasks must belong to a milestone.
                  </p>
                )}
              </div>

              {/* Due date */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Due Date</label>
                <DatePicker
                  value={task.due_date ?? ''}
                  onChange={(v) => updateTask({ due_date: v || null })}
                  disabled={!canEditField('task.due_date.update')}
                  placeholder="No due date"
                  className="h-9"
                />
              </div>

              {/* Reporter */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Reporter</label>
                <Popover open={reporterOpen} onOpenChange={setReporterOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      aria-expanded={reporterOpen}
                      disabled={!canEditField('task.update')}
                      className="w-full justify-between font-normal h-9"
                    >
                      {task.reporter
                        ? task.reporter.full_name ?? task.reporter.email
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
                          {members.map((m: any) => (
                            <CommandItem
                              key={m.id}
                              value={`${m.full_name ?? ''} ${m.email}`}
                              onSelect={() => {
                                updateTask({ reporter_id: m.id });
                                setReporterOpen(false);
                              }}
                            >
                              <Check
                                className={cn(
                                  'mr-2 h-4 w-4',
                                  task.reporter_id === m.id ? 'opacity-100' : 'opacity-0'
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

              {/* Created date */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3" /> Created
                </label>
                <p className="text-sm">{formatDate(task.created_at)}</p>
              </div>

              {/* Updated date */}
              <div className="space-y-1.5">
                <label className="text-xs text-muted-foreground">Updated</label>
                <p className="text-sm">{formatRelativeTime(task.updated_at)}</p>
              </div>
            </CardContent>
          </Card>

          {canMoveTaskProject && (
            <Card className="card-hover animate-fade-in-up stagger-3">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Settings className="h-4 w-4" />
                  Advanced settings
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-muted-foreground">Move task to project</label>
                  <Select
                    value={moveProjectId || undefined}
                    onValueChange={setMoveProjectId}
                    disabled={moveProjectLoading || moveProjectOptions.length === 0}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue placeholder="Select project..." />
                    </SelectTrigger>
                    <SelectContent>
                      {moveProjectOptions.map((projectOption) => (
                        <SelectItem key={projectOption.id} value={projectOption.id}>
                          {projectOption.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Current: {task.project?.name ?? 'Unknown project'} · Only projects in the same team
                  </p>
                  {moveProjectOptions.length === 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      No other active projects in this team.
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={!moveProjectId || moveProjectLoading || moveProjectId === task.project_id}
                  onClick={() => setMoveProjectDialogOpen(true)}
                >
                  {moveProjectLoading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <FolderKanban className="mr-2 h-4 w-4" />
                  )}
                  Move task
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Moving clears version, workstream and milestone links and resets status to Open. Subtasks move with this task.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Linked Docs */}
          <Card className="card-hover animate-fade-in-up stagger-3">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4" />
                Linked Docs
              </CardTitle>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setDocPickerOpen(true)}
                disabled={projectDocs.length === 0}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Link
              </Button>
            </CardHeader>
            <CardContent>
              {linkedDocs.length === 0 ? (
                <p className="py-2 text-center text-xs text-muted-foreground">No documents linked</p>
              ) : (
                <div className="space-y-1">
                  {linkedDocs.map((doc) => (
                    <div key={doc.id} className="flex items-center gap-1.5">
                      <Link
                        href={`/app/projects/${task.project?.slug ?? task.project_id}/docs?doc=${doc.id}`}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-accent/40"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{doc.title}</span>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => unlinkDoc(doc)}
                        disabled={docSaving || !can('task.doc.unlink')}
                        aria-label={`Unlink ${doc.title}`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Activity */}
          <Card className="card-hover animate-fade-in-up stagger-3">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-sm flex items-center gap-2">
                <History className="h-4 w-4" />
                Activity
              </CardTitle>
              {activityLogs.length > ACTIVITY_PREVIEW_COUNT && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setShowAllActivity((s) => !s)}
                >
                  {showAllActivity ? 'Show less' : `More (${activityLogs.length})`}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {activityLogs.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-4">No activity yet</p>
              ) : (
                <>
                  <div className="space-y-3">
                    {visibleActivity.map((log: any) => (
                      <div key={log.id} className="flex items-start gap-2 text-xs">
                        <UserAvatar profile={log.profile} className="h-5 w-5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <span className="text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {log.profile?.full_name ?? log.profile?.email}
                            </span>{' '}
                            {log.action}
                          </span>
                          <p className="text-muted-foreground mt-0.5">{formatRelativeTime(log.created_at)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                  {showAllActivity && (
                    <PaginationControls
                      page={activityPage}
                      pageSize={ACTIVITY_PAGE_SIZE}
                      total={activityLogs.length}
                      onPageChange={setActivityPage}
                      className="pt-3"
                    />
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={docPickerOpen} onOpenChange={setDocPickerOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Link Document</DialogTitle>
          </DialogHeader>
          <div className="max-h-80 space-y-1 overflow-y-auto py-2">
            {projectDocs.filter((doc) => !linkedDocs.some((linked) => linked.id === doc.id)).length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">All project docs are already linked.</p>
            ) : (
              projectDocs
                .filter((doc) => !linkedDocs.some((linked) => linked.id === doc.id))
                .map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => linkDoc(doc)}
                    disabled={docSaving}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors hover:bg-accent"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate">{doc.title}</span>
                    {doc.visibility && (
                      <span className="shrink-0 text-[10px] capitalize text-muted-foreground">{doc.visibility}</span>
                    )}
                  </button>
                ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Add subtask */}
      <Dialog
        open={subtaskFormOpen}
        onOpenChange={(open) => {
          setSubtaskFormOpen(open);
          if (!open) {
            setSubtaskTitle('');
            setSubtaskComment('');
            setSubtaskSourceComment(null);
            setSubtaskRemoveSource(false);
            clearSubtaskFiles();
          }
        }}
      >
        <DialogContent className="max-w-lg max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden">
          <DialogHeader>
            <DialogTitle>
              {subtaskSourceComment ? 'Create subtask from message' : 'Add subtask'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 min-w-0 overflow-y-auto min-h-0">
            {subtaskSourceComment && (
              <div className="rounded-md border border-border/60 bg-muted/30 p-2.5 text-xs">
                <p className="font-medium text-foreground">From chat message</p>
                <p className="mt-1 line-clamp-2 text-muted-foreground">
                  {messagePreview(subtaskSourceComment)}
                </p>
                {subtaskSourceThread.length > 1 && (
                  <p className="mt-1 text-muted-foreground">
                    {subtaskSourceThread.length - 1} thread{' '}
                    {subtaskSourceThread.length - 1 === 1 ? 'reply' : 'replies'} will move too.
                  </p>
                )}
                {getCommentAttachments(subtaskSourceComment).length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    {getCommentAttachments(subtaskSourceComment).length} attachment
                    {getCommentAttachments(subtaskSourceComment).length === 1 ? '' : 's'} copied
                    to subtask comment
                  </p>
                )}
                <div className="mt-2 flex items-start gap-2">
                  <Checkbox
                    id="subtask-remove-source"
                    checked={subtaskSourceRemovable && subtaskRemoveSource}
                    disabled={!subtaskSourceRemovable}
                    onCheckedChange={(checked) => setSubtaskRemoveSource(checked === true)}
                  />
                  <div className="space-y-0.5">
                    <label
                      htmlFor="subtask-remove-source"
                      className="block cursor-pointer text-xs font-medium"
                    >
                      {subtaskSourceThread.length > 1
                        ? 'Remove original message and thread from chat'
                        : 'Remove original message from chat'}
                    </label>
                    <p className="text-[11px] text-muted-foreground">
                      {subtaskSourceRemovable
                        ? 'Message, replies and attachments are copied first.'
                        : 'Thread contains replies by others or cannot be removed; it will remain in chat.'}
                    </p>
                  </div>
                </div>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="e.g. Fix login page styling"
                autoFocus
              />
            </div>
            <div className="space-y-2 min-w-0">
              <label className="text-sm font-medium block">Comment</label>
              {subtaskFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {subtaskFiles.map((attachment, index) => (
                    <div key={`${attachment.file.name}-${index}`} className="relative">
                      <img
                        src={attachment.url}
                        alt={attachment.file.name}
                        className="h-24 w-24 rounded-lg border border-border object-cover"
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute -top-2 -right-2 h-6 w-6"
                        onClick={() => removeSubtaskFile(index)}
                      >
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              <Textarea
                value={subtaskComment}
                onChange={(e) => setSubtaskComment(e.target.value)}
                rows={3}
                placeholder="Add a comment... (optional)"
              />
              <div className="flex items-center gap-2">
                <input
                  ref={subtaskFileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length) applySubtaskFiles(files);
                    if (subtaskFileInputRef.current) subtaskFileInputRef.current.value = '';
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => subtaskFileInputRef.current?.click()}
                >
                  <FileIcon className="h-4 w-4 mr-2" />
                  Attach photo
                </Button>
                {subtaskFiles.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {subtaskFiles.length} photo{subtaskFiles.length === 1 ? '' : 's'} attached
                  </span>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Type</label>
                <Select value={subtaskType} onValueChange={(value) => setSubtaskType(value as Task['type'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_TYPES.map((type) => (
                      <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Priority</label>
                <Select value={subtaskPriority} onValueChange={(value) => setSubtaskPriority(value as Task['priority'])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((priority) => (
                      <SelectItem key={priority.value} value={priority.value}>{priority.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Owner</label>
                <Select value={subtaskAssignee} onValueChange={setSubtaskAssignee}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {members.map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {userLabel(member)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Due date</label>
                <DatePicker value={subtaskDueDate} onChange={setSubtaskDueDate} placeholder="No due date" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">CC</label>
              <MultiSelect
                options={members.map((member) => ({
                  value: member.id,
                  label: userLabel(member),
                }))}
                selected={subtaskCcIds}
                onChange={setSubtaskCcIds}
                placeholder="Add teammates to CC..."
                searchPlaceholder="Search members..."
                emptyText="No members found."
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSubtaskFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createSubtask} disabled={subtaskCreating || !subtaskTitle.trim()}>
              {subtaskCreating && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create subtask
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Workstream move: a milestone is required */}
      <Dialog
        open={!!workstreamMoveTarget}
        onOpenChange={(open) => {
          if (!open) {
            setWorkstreamMoveTarget(null);
            setWorkstreamMoveMilestones([]);
            setWorkstreamMoveMilestoneId('');
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Move to {workstreamMoveTarget?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Milestone</label>
            <Select value={workstreamMoveMilestoneId || undefined} onValueChange={setWorkstreamMoveMilestoneId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a milestone" />
              </SelectTrigger>
              <SelectContent>
                {workstreamMoveMilestones.map((milestone) => (
                  <SelectItem key={milestone.id} value={milestone.id}>{milestone.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Tasks in a workstream must belong to a milestone. Moving also resets status to Open.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWorkstreamMoveTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={confirmWorkstreamMove}
              disabled={!workstreamMoveMilestoneId || workstreamMoveSaving}
            >
              {workstreamMoveSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Move task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete message confirmation */}
      <Dialog open={!!deleteCommentId} onOpenChange={(open) => { if (!open) setDeleteCommentId(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete message</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            This message will be removed for everyone. This cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteCommentId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={deleteComment} disabled={commentDeleteLoading}>
              {commentDeleteLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* File preview modal */}
      <Dialog open={!!previewFile} onOpenChange={(open) => { if (!open) setPreviewFile(null); setImageScale(1); }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader className="flex flex-row items-center justify-between gap-4">
            <DialogTitle>
              {previewFile?.type === 'image' ? 'Image preview' : previewFile?.type === 'video' ? 'Video preview' : 'PDF preview'}
            </DialogTitle>
            <div className="flex items-center gap-3">
              {previewFile?.type === 'image' && (
                <div className="flex items-center gap-1.5 bg-secondary/80 rounded-md p-1">
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setImageScale((s) => Math.max(0.5, s - 0.25))}>Zoom -</Button>
                  <span className="text-xs px-1 font-mono">{Math.round(imageScale * 100)}%</span>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setImageScale((s) => Math.min(3, s + 0.25))}>Zoom +</Button>
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setImageScale(1)}>Reset</Button>
                </div>
              )}
              {previewFile && (
                <a
                  href={previewFile.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Open / Download
                </a>
              )}
            </div>
          </DialogHeader>
          {previewFile?.type === 'image' && (
            <div className="overflow-auto max-h-[75vh] flex items-center justify-center p-2 bg-muted/30 rounded-lg">
              <img
                src={previewFile.url}
                alt="Full preview"
                style={{ transform: `scale(${imageScale})`, transformOrigin: 'center center', transition: 'transform 0.15s ease' }}
                className="max-h-[70vh] w-auto object-contain rounded-lg cursor-pointer"
                onClick={() => setImageScale((s) => (s === 1 ? 1.5 : s === 1.5 ? 2 : 1))}
              />
            </div>
          )}
          {previewFile?.type === 'video' && (
            <video src={previewFile.url} className="w-full h-auto rounded-lg max-h-[75vh]" controls autoPlay />
          )}
          {previewFile?.type === 'pdf' && (
            <iframe src={previewFile.url} title="PDF preview" className="w-full h-[75vh] rounded-lg border border-border/60" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
