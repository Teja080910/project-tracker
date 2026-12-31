'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Users,
  Layers3,
  Calendar,
  Trash2,
  Settings,
  Loader2,
  Lock,
  Send,
  Plus,
  File as FileIcon,
  X,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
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
import { DatePicker } from '@/components/shared/date-picker';
import { MultiSelect } from '@/components/shared/multi-select';
import { MessageFormatToolbar } from '@/components/shared/message-format-toolbar';
import { UserAvatar } from '@/components/shared/user-avatar';
import { ProjectTaskList } from '@/components/shared/project-task-list';
import { ConfirmDeleteDialog } from '@/components/shared/confirm-delete-dialog';
import { platform } from '@/lib/platform/client';
import { useAuth } from '@/lib/auth-context';
import { sendNotificationEmail } from '@/lib/email-client';
import { sendPushToUser } from '@/lib/push';
import {
  TASK_PRIORITIES,
  TASK_TYPES,
  getProjectKindLabel,
  getTaskStatusLabelForWorkstream,
  getWorkflowTemplateForKind,
  getWorkstreamKindLabel,
  loadTrackerConfig,
} from '@/lib/constants';
import { formatDate, userUrlHandle } from '@/lib/utils';
import {
  applyMessageFormat,
  continueMessageListOnEnter,
  getMessageFormatShortcut,
  type MessageFormat,
} from '@/lib/message-format';
import { toast } from 'sonner';
import { usePermissions } from '@/lib/use-permissions';
import type { Milestone, Project, ProjectDoc, ProjectMember, Task, Team, Workstream } from '@/lib/types';

const WORKSTREAM_KIND_KEYS = ['general', 'development', 'deployment', 'marketing', 'finance', 'operations'];

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, profile } = useAuth();
  const projectSlug = params.slug as string;

  const [project, setProject] = useState<Project | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [workstreams, setWorkstreams] = useState<Workstream[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [projectDocs, setProjectDocs] = useState<ProjectDoc[]>([]);
  const [taskListVersion, setTaskListVersion] = useState(0);
  const [kindLabel, setKindLabel] = useState('');
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editTeamId, setEditTeamId] = useState('');
  const [editKindKey, setEditKindKey] = useState('software');
  const [saving, setSaving] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteProjectOpen, setDeleteProjectOpen] = useState(false);
  const [deleteProjectLoading, setDeleteProjectLoading] = useState(false);

  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskComment, setTaskComment] = useState('');
  const [taskCommentFiles, setTaskCommentFiles] = useState<{ file: File; url: string }[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionOpen, setMentionOpen] = useState(false);
  const taskCommentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const taskCommentFileInputRef = useRef<HTMLInputElement>(null);
  const [taskWorkstreamId, setTaskWorkstreamId] = useState('none');
  const [taskMilestoneId, setTaskMilestoneId] = useState('none');
  const [taskType, setTaskType] = useState<Task['type']>('task');
  const [taskPriority, setTaskPriority] = useState<Task['priority']>('medium');
  const [taskAssignee, setTaskAssignee] = useState('none');
  const [taskCcIds, setTaskCcIds] = useState<string[]>([]);
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskDocIds, setTaskDocIds] = useState<string[]>([]);
  const [taskSaving, setTaskSaving] = useState(false);
  const [newWorkstreamOpen, setNewWorkstreamOpen] = useState(false);
  const [newWorkstreamName, setNewWorkstreamName] = useState('');
  const [newWorkstreamKind, setNewWorkstreamKind] = useState('general');
  const [newWorkstreamSaving, setNewWorkstreamSaving] = useState(false);
  const [newMilestoneOpen, setNewMilestoneOpen] = useState(false);
  const [newMilestoneName, setNewMilestoneName] = useState('');
  const [newMilestoneSaving, setNewMilestoneSaving] = useState(false);

  const { can: canPlatform } = usePermissions({ scope: 'platform' });
  const { can } = usePermissions(project ? { scope: 'project', id: project.id } : null);
  const canManageAllProjects = canPlatform('platform.projects.manage_all');
  const canManage = can('project.update');
  const canDeleteProject = can('project.delete');
  const canCreateTask = can('task.create');
  const [hasAccess, setHasAccess] = useState(false);
  const [accessRequest, setAccessRequest] = useState<{ status: string } | null>(null);
  const [requestLoading, setRequestLoading] = useState(false);

  const fetchProject = useCallback(async () => {
    if (!user) return;

    const { data: projectData } = await platform
      .from('projects')
      .select('*, team:teams(*)')
      .eq('slug', projectSlug)
      .maybeSingle();
    const projectRow = projectData as Project | null;
    setProject(projectRow);
    if (!projectRow) {
      setLoading(false);
      return;
    }
    const pid = projectRow.id;

    const [membersRes, workstreamsRes, milestonesRes, docsRes, teamRes, permissionRes] = await Promise.all([
      platform
        .from('project_members')
        .select('*, profile:profiles(*)')
        .eq('project_id', pid)
        .order('created_at', { ascending: true }),
      platform.from('workstreams').select('*').eq('project_id', pid).order('position', { ascending: true }),
      platform
        .from('milestones')
        .select('*')
        .eq('project_id', pid)
        .is('archived_at', null)
        .order('position', { ascending: true }),
      platform
        .from('project_docs')
        .select('*')
        .eq('project_id', pid)
        .is('archived_at', null)
        .order('title', { ascending: true }),
      canManageAllProjects
        ? platform.from('teams').select('*').order('name', { ascending: true })
        : Promise.resolve({ data: [] as Team[] }),
      platform.permissions.forScope({ scope: 'project', id: pid }),
    ]);

    const visibleStreams = ((workstreamsRes.data as Workstream[]) ?? []).filter((stream) => !stream.archived_at);
    setWorkstreams(visibleStreams);
    setMilestones((milestonesRes.data as Milestone[]) ?? []);
    setProjectDocs((docsRes.data as ProjectDoc[]) ?? []);
    setMembers((membersRes.data as unknown as ProjectMember[]) ?? []);

    if (canManageAllProjects) {
      setTeams((teamRes.data as Team[]) ?? []);
    }

    const hasAccessNow = (permissionRes.data ?? []).includes('project.view');
    setHasAccess(hasAccessNow);

    if (!hasAccessNow) {
      const { data: requestRow } = await platform
        .from('project_access_requests')
        .select('status')
        .eq('project_id', pid)
        .eq('user_id', user.id)
        .maybeSingle();
      setAccessRequest((requestRow as { status: string } | null) ?? null);
    }

    setLoading(false);
  }, [user, profile, projectSlug, canManageAllProjects]);

  useEffect(() => {
    fetchProject();
  }, [fetchProject]);

  useEffect(() => {
    void loadTrackerConfig().then(() => setKindLabel(getProjectKindLabel(project?.kind_key)));
  }, [project?.kind_key]);

  const requestAccess = async () => {
    if (!project || !user) return;
    setRequestLoading(true);
    const { error } = await platform.from('project_access_requests').insert({
      project_id: project.id,
      user_id: user.id,
    });
    setRequestLoading(false);
    if (error && !/duplicate|conflict|unique/i.test(error.message)) {
      toast.error(error.message);
      return;
    }
    setAccessRequest({ status: 'pending' });
    toast.success('Access request sent to the team admin');

    // Best-effort notification to the team admins and owner.
    try {
      const recipients = new Set<string>();
      if (project.team_id) {
        const [{ data: teamAdmins }, { data: teamRow }] = await Promise.all([
          platform.from('team_members').select('user_id, role').eq('team_id', project.team_id),
          platform.from('teams').select('owner_id').eq('id', project.team_id).maybeSingle(),
        ]);
        for (const row of (teamAdmins ?? []) as Array<{ user_id: string; role: string }>) {
          if (row.role === 'team_admin') recipients.add(row.user_id);
        }
        const ownerId = (teamRow as { owner_id?: string } | null)?.owner_id;
        if (ownerId) recipients.add(ownerId);
      }
      recipients.delete(user.id);
      if (recipients.size) {
        const ids = [...recipients];
        const { data: people } = await platform
          .from('profiles')
          .select('id, email, full_name')
          .in('id', ids);
        for (const id of ids) {
          await platform.from('notifications').insert({
            user_id: id,
            actor_id: user.id,
            project_id: project.id,
            type: 'access_request',
            title: `Access request for ${project.name}`,
            body: `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access`,
            link: `/app/projects/${project.slug}`,
          });
        }
        for (const person of (people ?? []) as Array<{ id: string; email: string }>) {
          sendNotificationEmail(
            person.email,
            `Access request for ${project.name}`,
            `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access to ${project.name}`,
            `${window.location.origin}/app/projects/${project.slug}`
          );
          sendPushToUser(
            person.id,
            `Access request for ${project.name}`,
            `${profile?.full_name ?? profile?.email ?? 'A team member'} requested access`,
            `/app/projects/${project.slug}`
          );
        }
      }
    } catch {
      // The request is saved; notifications are best-effort.
    }
  };

  const deleteProject = async () => {
    const { error } = await platform.from('projects').delete().eq('id', project?.id);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Project deleted');
      router.push(project?.team?.slug ? `/app/teams/${project.team.slug}` : '/app/teams');
    }
  };

  const confirmDeleteProject = async () => {
    setDeleteProjectLoading(true);
    await deleteProject();
    setDeleteProjectLoading(false);
    setDeleteProjectOpen(false);
  };

  const saveProject = async () => {
    if (!editName.trim()) {
      toast.error('Project name is required');
      return;
    }
    setSaving(true);
    const patch: Record<string, unknown> = {
      name: editName.trim(),
      description: editDescription.trim() || null,
      client_name: editClientName.trim() || null,
    };
    if (canManageAllProjects) {
      patch.team_id = editTeamId || null;
      patch.kind_key = editKindKey;
      patch.workflow_template_id = getWorkflowTemplateForKind(editKindKey)?.id ?? null;
    }
    const { error } = await platform
      .from('projects')
      .update(patch)
      .eq('id', project?.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
    } else {
      await fetchProject();
      setSettingsOpen(false);
      toast.success('Project updated');
    }
  };

  const latestMilestoneIdForWorkstream = (workstreamId: string) => {
    if (workstreamId === 'none') return 'none';
    const latest = milestones
      .filter((milestone) => milestone.workstream_id === workstreamId && !milestone.archived_at)
      .sort(
        (a, b) =>
          (b.position ?? 0) - (a.position ?? 0) ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )[0];
    return latest?.id ?? 'none';
  };

  const isMarkdownAttachment = (type: string | null, name: string) =>
    type === 'text/markdown' ||
    type === 'text/x-markdown' ||
    type === 'application/markdown' ||
    /\.(md|markdown)$/i.test(name);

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

  const taskMentionCandidates = members
    .map((member) => member.profile)
    .filter((person): person is NonNullable<ProjectMember['profile']> => !!person)
    .filter((person) => {
      const q = (mentionQuery ?? '').toLowerCase();
      return (
        (person.full_name ?? '').toLowerCase().includes(q) ||
        person.email.toLowerCase().includes(q)
      );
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

  const insertTaskMention = (person: NonNullable<ProjectMember['profile']>) => {
    const el = taskCommentTextareaRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? taskComment.length;
    const before = taskComment.slice(0, caret);
    const atIdx = before.lastIndexOf('@');
    const after = taskComment.slice(caret);
    const name = person.full_name ?? person.email;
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
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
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

  const openTaskDialog = () => {
    setTaskTitle('');
    setTaskComment('');
    clearTaskCommentFiles();
    setMentionOpen(false);
    setMentionQuery(null);
    setMentionIndex(0);
    setTaskWorkstreamId('none');
    setTaskMilestoneId('none');
    setTaskType('task');
    setTaskPriority('medium');
    setTaskAssignee('none');
    setTaskCcIds([]);
    setTaskDueDate('');
    setTaskDocIds([]);
    setNewWorkstreamOpen(false);
    setNewWorkstreamName('');
    setNewWorkstreamKind(
      project?.kind_key === 'marketing'
        ? 'marketing'
        : project?.kind_key === 'software'
          ? 'development'
          : 'general'
    );
    setNewMilestoneOpen(false);
    setNewMilestoneName('');
    setTaskDialogOpen(true);
  };

  const createTask = async () => {
    if (!project || !user) return;
    if (!taskTitle.trim()) {
      toast.error('Title is required');
      return;
    }
    if (taskWorkstreamId === 'none') {
      toast.error('Workstream is required');
      return;
    }
    if (taskMilestoneId === 'none') {
      toast.error('Milestone is required');
      return;
    }
    if (taskAssignee === 'none') {
      toast.error('Owner is required');
      return;
    }
    setTaskSaving(true);
    const { data, error } = await platform
      .from('tasks')
      .insert({
        project_id: project.id,
        workstream_id: taskWorkstreamId === 'none' ? null : taskWorkstreamId,
        milestone_id: taskMilestoneId === 'none' ? null : taskMilestoneId,
        version_id: null,
        title: taskTitle.trim(),
        type: taskType,
        status: 'open',
        priority: taskPriority,
        assignee_id: taskAssignee === 'none' ? null : taskAssignee,
        reporter_id: user.id,
        due_date: taskDueDate || null,
      })
      .select()
      .single();
    if (error || !data) {
      setTaskSaving(false);
      toast.error(error?.message ?? 'Could not create task');
      return;
    }
    const created = data as Task;
    const commentText = taskComment.trim();
    const attachments = taskCommentFiles.map((attachment) => attachment.file);
    if (commentText || attachments.length > 0) {
      try {
        const uploaded: { path: string; type: string | null; name: string }[] = [];
        for (const file of attachments) {
          const ext = file.name.split('.').pop() ?? 'png';
          const fileType =
            file.type || (isMarkdownAttachment(null, file.name) ? 'text/markdown' : null);
          const storageName = `${project.id}/${created.id}/comments/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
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
          task_id: created.id,
          user_id: user.id,
          message: uploaded.length === 0 ? commentText : commentText || 'Attachment',
          image_path:
            uploaded.length === 0
              ? null
              : uploaded.length === 1
                ? uploaded[0]!.path
                : JSON.stringify(uploaded),
          file_type: singleAttachment?.type ?? null,
          file_name: singleAttachment?.name ?? null,
        });
        if (commentErr) throw commentErr;

        const attachmentLabel =
          attachments.length > 1 ? 'Sent attachments' : 'Sent an attachment';
        const projectSuffix = project.name ? ` · ${project.name}` : '';
        const mentioned = taskAssignees.filter(
          (person) =>
            person.id !== user.id &&
            commentText.includes(`@${person.full_name ?? person.email}`)
        );
        for (const person of mentioned) {
          const title = `${profile?.full_name ?? profile?.email ?? 'Someone'} mentioned you in #${created.number}${projectSuffix}`;
          const body = commentText.slice(0, 100) || attachmentLabel;
          const { error: notifErr } = await platform.from('notifications').insert({
            user_id: person.id,
            actor_id: user.id,
            project_id: project.id,
            type: 'mention',
            title,
            body,
            link: `/app/tasks/${created.number}`,
            priority: taskPriority,
          });
          if (notifErr) continue;
          sendNotificationEmail(
            person.email,
            title,
            commentText.slice(0, 200) || attachmentLabel,
            `${window.location.origin}/app/tasks/${created.number}`
          );
          sendPushToUser(
            person.id,
            title,
            body,
            `/app/tasks/${created.number}`
          );
        }
      } catch (err) {
        toast.error(
          err instanceof Error
            ? `Task created, but comment could not be saved: ${err.message}`
            : 'Task created, but comment could not be saved'
        );
      }
    }
    if (taskDocIds.length) {
      const results = await Promise.all(
        taskDocIds.map((docId) =>
          platform.from('task_docs').insert({ task_id: created.id, doc_id: docId })
        )
      );
      if (results.some((result) => result.error)) {
        toast.error('Task created, but some documents could not be linked');
      }
    }
    if (taskCcIds.length) {
      const results = await Promise.all(
        taskCcIds.map((userId) =>
          platform.from('task_cc').insert({ task_id: created.id, user_id: userId })
        )
      );
      if (results.some((result) => result.error)) {
        toast.error('Task created, but some CC recipients could not be added');
      }
      try {
        const projectSuffix = project.name ? ` · ${project.name}` : '';
        for (const userId of taskCcIds) {
          if (userId === user.id) continue;
          const person = taskAssignees.find((entry) => entry.id === userId);
          const title = `Added as CC: #${created.number}${projectSuffix}`;
          await platform.from('notifications').insert({
            user_id: userId,
            actor_id: user.id,
            project_id: project.id,
            type: 'cc_added',
            title,
            body: created.title,
            link: `/app/tasks/${created.number}`,
            priority: created.priority,
          });
          if (person) {
            sendNotificationEmail(
              person.email,
              title,
              created.title,
              `${window.location.origin}/app/tasks/${created.number}`
            );
          }
          sendPushToUser(userId, title, created.title, `/app/tasks/${created.number}`);
        }
      } catch {
        // Task and CC list are saved; notifications are best-effort.
      }
    }
    setTaskSaving(false);
    setTaskDialogOpen(false);
    setTaskComment('');
    clearTaskCommentFiles();
    setMentionOpen(false);
    setMentionQuery(null);
    setTaskListVersion((version) => version + 1);
    toast.success('Task created');
  };

  const createInlineWorkstream = async () => {
    if (!project || !newWorkstreamName.trim()) {
      toast.error('Workstream name is required');
      return;
    }
    setNewWorkstreamSaving(true);
    const config = await loadTrackerConfig();
    const slug = `${newWorkstreamName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stream'}-${Date.now().toString(36).slice(-4)}`;
    const { data, error } = await platform
      .from('workstreams')
      .insert({
        project_id: project.id,
        parent_id: null,
        kind_key: newWorkstreamKind,
        name: newWorkstreamName.trim(),
        slug,
        description: null,
        owner_id: null,
        status: 'planned',
        workflow_template_id:
          config.workflowTemplates.find(
            (template) =>
              template.applies_to === 'workstream' &&
              (template.project_kind_key === project.kind_key || !template.project_kind_key)
          )?.id ?? null,
        start_date: null,
        due_date: null,
        position: workstreams.length,
      })
      .select()
      .single();
    setNewWorkstreamSaving(false);
    if (error || !data) {
      toast.error(error?.message ?? 'Could not create workstream');
      return;
    }
    const created = data as Workstream;
    setWorkstreams((prev) => [...prev, created]);
    setTaskWorkstreamId(created.id);
    setTaskMilestoneId('none');
    setNewWorkstreamOpen(false);
    setNewWorkstreamName('');
    toast.success('Workstream created');
  };

  const createInlineMilestone = async () => {
    if (!project || taskWorkstreamId === 'none' || !newMilestoneName.trim()) {
      toast.error('Select a workstream and enter a milestone name');
      return;
    }
    setNewMilestoneSaving(true);
    const position = milestones.filter(
      (milestone) => milestone.workstream_id === taskWorkstreamId
    ).length;
    const { data, error } = await platform
      .from('milestones')
      .insert({
        project_id: project.id,
        workstream_id: taskWorkstreamId,
        name: newMilestoneName.trim(),
        kind: 'milestone',
        status: 'planned',
        start_date: null,
        due_date: null,
        position,
      })
      .select()
      .single();
    setNewMilestoneSaving(false);
    if (error || !data) {
      toast.error(error?.message ?? 'Could not create milestone');
      return;
    }
    const created = data as Milestone;
    setMilestones((prev) => [...prev, created]);
    setTaskMilestoneId(created.id);
    setNewMilestoneOpen(false);
    setNewMilestoneName('');
    toast.success('Milestone created');
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-muted-foreground">Project not found or you don&apos;t have access.</p>
        <Button variant="outline" className="mt-4" asChild>
          <Link href="/app/teams">Back to Teams</Link>
        </Button>
      </div>
    );
  }

  const workstreamKindById = new Map(workstreams.map((stream) => [stream.id, stream.kind_key]));
  const taskMilestoneOptions = milestones.filter(
    (milestone) => taskWorkstreamId !== 'none' && milestone.workstream_id === taskWorkstreamId
  );
  const memberAssignees = members
    .map((member) => member.profile)
    .filter((person): person is NonNullable<ProjectMember['profile']> => !!person);
  const taskAssignees =
    profile && !memberAssignees.some((person) => person.id === profile.id)
      ? [...memberAssignees, profile]
      : memberAssignees;
  const taskAssigneeOptions = taskAssignees.map((person) => ({
    value: person.id,
    label: person.full_name ?? person.email,
    urlValue: userUrlHandle(person),
  }));
  const canSubmitTask =
    !!taskTitle.trim() &&
    taskWorkstreamId !== 'none' &&
    taskMilestoneId !== 'none' &&
    taskAssignee !== 'none';
  if (!hasAccess) {
    return (
      <div className="space-y-6">
        <Card className="animate-fade-in-up">
          <CardContent className="flex flex-col items-center gap-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">You don&apos;t have access to this project</h2>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                {accessRequest?.status === 'pending'
                  ? 'Your access request is pending approval from a team admin.'
                  : 'You can see this project because you are in its team, but you need a project role to open it.'}
              </p>
            </div>
            {accessRequest?.status === 'pending' ? (
              <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                Request pending
              </Badge>
            ) : (
              <Button onClick={requestAccess} disabled={requestLoading}>
                {requestLoading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Send className="h-4 w-4 mr-2" />
                )}
                Request access
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 animate-fade-in-up">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {project.kind_key && (
            <Badge variant="outline" className="text-xs">{kindLabel || getProjectKindLabel(project.kind_key)}</Badge>
          )}
          {project.team?.name && project.team.slug && (
            <Link
              href={`/app/teams/${project.team.slug}`}
              className="hidden shrink-0 sm:inline-flex"
              aria-label={`Open team ${project.team.name}`}
            >
              <Badge variant="secondary" className="text-xs transition-colors hover:bg-secondary/80">
                {project.team.name}
              </Badge>
            </Link>
          )}
          {project.client_name && (
            <span className="truncate text-sm text-muted-foreground">Client: {project.client_name}</span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {canManage && (
            <Dialog open={settingsOpen} onOpenChange={(open) => {
              setSettingsOpen(open);
              if (open) {
                setEditName(project.name);
                setEditDescription(project.description ?? '');
                setEditClientName(project.client_name ?? '');
                setEditTeamId(project.team_id ?? '');
                setEditKindKey(project.kind_key ?? 'software');
              }
            }}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="px-2.5 sm:px-3">
                  <Settings className="h-4 w-4 sm:mr-2" />
                  <span className="hidden sm:inline">Settings</span>
                </Button>
              </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Project Settings</DialogTitle>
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
                    placeholder="Brief description of the project..."
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Client Name</label>
                  <Input value={editClientName} onChange={(e) => setEditClientName(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Team</label>
                  {canManageAllProjects ? (
                    <Select value={editTeamId || 'none'} onValueChange={(value) => setEditTeamId(value === 'none' ? '' : value)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No team</SelectItem>
                        {teams.map((team) => (
                          <SelectItem key={team.id} value={team.id}>{team.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm text-muted-foreground flex items-center h-9">
                      {project.team?.name ?? 'No team'}
                    </p>
                  )}
                </div>
                {canManageAllProjects && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Project Type</label>
                    <Select value={editKindKey} onValueChange={setEditKindKey}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="software">Software</SelectItem>
                        <SelectItem value="marketing">Marketing</SelectItem>
                        <SelectItem value="general">General</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      Changing the type also switches the task workflow template.
                    </p>
                  </div>
                )}
                <div className="space-y-2">
                  <label className="text-sm font-medium">Status</label>
                  <Select
                    value={project.status}
                    onValueChange={async (v) => {
                      await platform.from('projects').update({ status: v }).eq('id', project?.id);
                      await fetchProject();
                      toast.success('Project updated');
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="completed">Completed</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button onClick={saveProject} disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Save Changes
                  </Button>
                </div>
                {canDeleteProject && (
                  <div className="pt-4 border-t">
                    <Button variant="destructive" size="sm" onClick={() => setDeleteProjectOpen(true)}>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Delete Project
                    </Button>
                  </div>
                )}
              </div>
            </DialogContent>
          </Dialog>
        )}
        </div>
      </div>

      {project.description && (
        <p className="text-sm text-muted-foreground break-words whitespace-pre-wrap">{project.description}</p>
      )}

      <div className="grid sm:grid-cols-3 gap-4 animate-fade-in-up stagger-1">
        <Card className="card-hover group">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-muted-foreground mb-1">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-500 transition-transform duration-200 group-hover:scale-110">
                <Calendar className="h-3.5 w-3.5" />
              </div>
              <span className="text-xs">Created</span>
            </div>
            <p className="text-sm font-medium mt-1">{formatDate(project.created_at)}</p>
          </CardContent>
        </Card>
        <Link href={`/app/projects/${projectSlug}/workstreams`} className="block">
          <Card className="card-hover group h-full">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/10 text-amber-500 transition-transform duration-200 group-hover:scale-110">
                  <Layers3 className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs">Workstreams</span>
              </div>
              <p className="text-sm font-medium mt-1">{workstreams.length}</p>
            </CardContent>
          </Card>
        </Link>
        <Link href={`/app/projects/${projectSlug}/members`} className="block">
          <Card className="card-hover group h-full">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-green-500/10 text-green-500 transition-transform duration-200 group-hover:scale-110">
                  <Users className="h-3.5 w-3.5" />
                </div>
                <span className="text-xs">Members</span>
              </div>
              <p className="text-sm font-medium mt-1">{members.length}</p>
            </CardContent>
          </Card>
        </Link>
      </div>

      <div className="animate-fade-in-up stagger-1">
        <ProjectTaskList
          projectId={project.id}
          remote
          refreshKey={taskListVersion}
          workstreams={workstreams}
          assigneeOptions={taskAssigneeOptions}
          projectSlug={projectSlug}
          title="All Tasks"
          showWorkstreamFilter
          showWorkstreamBadge
          statusLabelFor={(task) =>
            getTaskStatusLabelForWorkstream(task.status, workstreamKindById.get(task.workstream_id ?? ''))
          }
          emptyTitle="No tasks yet"
          emptyDescription="Tasks created in this project appear here, including tasks outside workstreams."
          action={
            canCreateTask ? (
              <Button size="sm" onClick={openTaskDialog}>
                <Plus className="h-4 w-4 mr-1.5" />
                New Task
              </Button>
            ) : undefined
          }
        />
      </div>

      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent
          className="max-w-lg max-h-[85dvh] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
          onPaste={handleTaskCommentPaste}
        >
          <DialogHeader>
            <DialogTitle>New Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2 min-w-0 overflow-y-auto min-h-0">
            <div className="space-y-2">
              <label className="text-sm font-medium">Title *</label>
              <Input
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="Task title"
                autoFocus
              />
            </div>
            <div className="space-y-2 min-w-0">
              <label className="text-sm font-medium block">Comment</label>
              {taskCommentFiles.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {taskCommentFiles.map((attachment, index) => (
                    <div key={`${attachment.file.name}-${index}`} className="relative max-w-full">
                      {attachment.file.type.startsWith('image/') ? (
                        <img
                          src={attachment.url}
                          alt={attachment.file.name}
                          className="h-24 w-24 object-cover rounded-lg border border-border"
                        />
                      ) : attachment.file.type.startsWith('video/') ? (
                        <video
                          src={attachment.url}
                          className="h-28 rounded-lg border border-border"
                          controls
                          muted
                        />
                      ) : (
                        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2">
                          <FileIcon className="h-8 w-8 text-muted-foreground shrink-0" />
                          <span className="text-sm font-medium truncate min-w-0 max-w-[200px]">
                            {attachment.file.name}
                          </span>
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
                      {taskMentionCandidates.map((person, i) => (
                        <button
                          key={person.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertTaskMention(person);
                          }}
                          onMouseEnter={() => setMentionIndex(i)}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm text-left transition-colors ${
                            i === mentionIndex ? 'bg-accent text-accent-foreground' : ''
                          }`}
                        >
                          <UserAvatar profile={person} className="h-6 w-6 shrink-0" />
                          <span className="flex flex-col min-w-0">
                            <span className="truncate">{person.full_name ?? person.email}</span>
                            {person.full_name && (
                              <span className="text-[11px] text-muted-foreground truncate">
                                {person.email}
                              </span>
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Workstream *</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => setNewWorkstreamOpen((open) => !open)}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    New
                  </Button>
                </div>
                <Select
                  value={taskWorkstreamId}
                  onValueChange={(value) => {
                    setTaskWorkstreamId(value);
                    setTaskMilestoneId(latestMilestoneIdForWorkstream(value));
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No workstream</SelectItem>
                    {workstreams.map((stream) => (
                      <SelectItem key={stream.id} value={stream.id}>{stream.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {newWorkstreamOpen && (
                  <div className="space-y-2 rounded-md border border-border/70 p-2">
                    <Input
                      value={newWorkstreamName}
                      onChange={(event) => setNewWorkstreamName(event.target.value)}
                      placeholder="New workstream name"
                      className="h-8"
                      autoFocus
                    />
                    <Select value={newWorkstreamKind} onValueChange={setNewWorkstreamKind}>
                      <SelectTrigger className="h-8 w-full text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WORKSTREAM_KIND_KEYS.map((kind) => (
                          <SelectItem key={kind} value={kind}>
                            {getWorkstreamKindLabel(kind)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        onClick={() => {
                          setNewWorkstreamOpen(false);
                          setNewWorkstreamName('');
                        }}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        className="h-8"
                        onClick={createInlineWorkstream}
                        disabled={newWorkstreamSaving || !newWorkstreamName.trim()}
                      >
                        {newWorkstreamSaving && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                        Create
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Milestone *</label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => setNewMilestoneOpen((open) => !open)}
                    disabled={taskWorkstreamId === 'none'}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    New
                  </Button>
                </div>
                <Select
                  value={taskMilestoneId}
                  onValueChange={setTaskMilestoneId}
                  disabled={taskWorkstreamId === 'none' || taskMilestoneOptions.length === 0}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No milestone</SelectItem>
                    {taskMilestoneOptions.map((milestone) => (
                      <SelectItem key={milestone.id} value={milestone.id}>{milestone.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {newMilestoneOpen && taskWorkstreamId !== 'none' && (
                  <div className="space-y-2 rounded-md border border-border/70 p-2">
                    <Input
                      value={newMilestoneName}
                      onChange={(event) => setNewMilestoneName(event.target.value)}
                      placeholder="New milestone name"
                      className="h-8"
                      autoFocus
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-8"
                        onClick={createInlineMilestone}
                        disabled={newMilestoneSaving || !newMilestoneName.trim()}
                      >
                        {newMilestoneSaving && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                        Create
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8"
                        onClick={() => {
                          setNewMilestoneOpen(false);
                          setNewMilestoneName('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Type *</label>
                <Select value={taskType} onValueChange={(value) => setTaskType(value as Task['type'])}>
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
                <Select
                  value={taskPriority}
                  onValueChange={(value) => setTaskPriority(value as Task['priority'])}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITIES.map((priority) => (
                      <SelectItem key={priority.value} value={priority.value}>{priority.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Owner *</label>
                <Select value={taskAssignee} onValueChange={setTaskAssignee}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {taskAssignees.map((person) => (
                      <SelectItem key={person.id} value={person.id}>
                        {person.full_name ?? person.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Due date</label>
                <DatePicker value={taskDueDate} onChange={setTaskDueDate} placeholder="No due date" />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">CC</label>
              <MultiSelect
                options={taskAssignees.map((person) => ({
                  value: person.id,
                  label: person.full_name ?? person.email,
                }))}
                selected={taskCcIds}
                onChange={setTaskCcIds}
                placeholder="Add teammates to CC..."
                searchPlaceholder="Search members..."
                emptyText="No members found."
                className="w-full"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Linked Docs</label>
              <MultiSelect
                options={projectDocs.map((doc) => ({ value: doc.id, label: doc.title }))}
                selected={taskDocIds}
                onChange={setTaskDocIds}
                placeholder={projectDocs.length ? 'Link documents...' : 'No project docs yet'}
                searchPlaceholder="Search documents..."
                emptyText="No documents found."
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={createTask} disabled={taskSaving || !canSubmitTask}>
              {taskSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Task
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete project confirmation */}
      <ConfirmDeleteDialog
        open={deleteProjectOpen}
        onOpenChange={setDeleteProjectOpen}
        title="Delete Project"
        description={`This will permanently delete "${project?.name}" and all its versions, tasks, comments and members. This action cannot be undone.`}
        confirmText={project?.name ?? ''}
        onConfirm={confirmDeleteProject}
        loading={deleteProjectLoading}
      />

    </div>
  );
}
