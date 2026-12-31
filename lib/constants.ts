import {
  CheckCircle2,
  Circle,
  CircleDot,
  CircleSlash,
  PauseCircle,
  Bug,
  ListTodo,
  BookHeadphones,
  AlertTriangle,
  FlaskConical,
  Rocket,
  BadgeCheck,
  type LucideIcon,
} from 'lucide-react';
import { platform } from '@/lib/platform/client';
import type {
  MilestoneKind,
  MilestoneStatus,
  Project,
  TaskKind,
  TaskPriority,
  TaskStatus,
  TaskType,
  WorkflowStatus,
  WorkflowTemplate,
  Workstream,
} from '@/lib/types';

export const TASK_TYPES: { value: TaskType; label: string; icon: LucideIcon; color: string }[] = [
  { value: 'task', label: 'Task', icon: ListTodo, color: 'blue' },
  { value: 'bug', label: 'Bug', icon: Bug, color: 'red' },
  { value: 'story', label: 'Story', icon: BookHeadphones, color: 'green' },
  { value: 'issue', label: 'Issue', icon: AlertTriangle, color: 'amber' },
];

export const TASK_STATUSES: { value: TaskStatus; label: string; icon: LucideIcon; color: string }[] = [
  { value: 'open', label: 'Open', icon: Circle, color: 'gray' },
  { value: 'in_progress', label: 'In Progress', icon: CircleDot, color: 'blue' },
  { value: 'paused', label: 'Paused', icon: PauseCircle, color: 'amber' },
  { value: 'testing', label: 'Testing', icon: FlaskConical, color: 'purple' },
  { value: 'test_release', label: 'Testing Completed', icon: Rocket, color: 'amber' },
  { value: 'released', label: 'Released', icon: BadgeCheck, color: 'green' },
  { value: 'completed', label: 'Development Completed', icon: CheckCircle2, color: 'green' },
  { value: 'cancelled', label: 'Cancelled', icon: CircleSlash, color: 'red' },
];

/** Ordered workflow: Open → Dev In Progress → Dev Complete → Test In Progress → Test Complete → Released. */
export const TASK_STATUS_FLOW: TaskStatus[] = [
  'open',
  'in_progress',
  'completed',
  'testing',
  'test_release',
  'released',
];

/** Working statuses a task can pause from and resume back into. */
export const PAUSABLE_TASK_STATUSES = new Set<string>([
  'open',
  'in_progress',
  'completed',
  'testing',
  'test_release',
  'brief',
  'review',
  'approved',
  'scheduled',
  'todo',
]);

export function canTransitionStatus(from: TaskStatus, to: TaskStatus): boolean {
  if (from === to) return true;
  if (to === 'cancelled') return true;
  if (from === 'cancelled') return to === 'open';
  if (to === 'paused') return PAUSABLE_TASK_STATUSES.has(from);
  if (from === 'paused') return PAUSABLE_TASK_STATUSES.has(to);
  const fromIndex = TASK_STATUS_FLOW.indexOf(from);
  const toIndex = TASK_STATUS_FLOW.indexOf(to);
  if (fromIndex < 0 || toIndex < 0) return false;
  return toIndex <= fromIndex || toIndex === fromIndex + 1;
}

const TASK_COMMENT_LOCKED_STATUSES = new Set([
  'released',
  'cancelled',
  'closed',
  'published',
  'paid',
  'done',
  'archived',
]);

/** Closed, archived, or deleted tasks keep comments read-only. */
export function isTaskCommentLocked(task?: {
  status?: string | null;
  archived_at?: string | null;
  deleted_at?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
} | null): boolean {
  if (!task) return false;
  if (task.archived_at || task.archivedAt || task.deleted_at || task.deletedAt) return true;
  return TASK_COMMENT_LOCKED_STATUSES.has(String(task.status ?? '').toLowerCase());
}

/** Statuses shown by default for each working role. */
export const DEVELOPER_DEFAULT_STATUSES: TaskStatus[] = ['open', 'in_progress', 'completed', 'paused'];
export const TESTER_DEFAULT_STATUSES: TaskStatus[] = ['testing', 'test_release', 'paused'];

export function getDefaultTaskStatuses(role?: string | null): TaskStatus[] | null {
  if (role === 'developer' || role === 'devops') return DEVELOPER_DEFAULT_STATUSES;
  if (role === 'tester') return TESTER_DEFAULT_STATUSES;
  return null;
}

const DEVELOPMENT_DONE_STATUSES = new Set<TaskStatus>([
  'completed',
  'testing',
  'test_release',
  'released',
]);
const TESTING_DONE_STATUSES = new Set<TaskStatus>(['test_release', 'released']);
const RELEASE_DONE_STATUSES = new Set<TaskStatus>(['released']);

/**
 * Milestone task progress follows the role's stage:
 * developers count from Development Completed onward, testers from Testing
 * Completed onward, and remaining roles use final Released completion.
 */
export function getMilestoneProgress(
  tasks: Array<{ status?: string | null }>,
  role?: string | null
): { done: number; total: number; percent: number; detailLabel: string; cardLabel: string } {
  let doneStatuses = RELEASE_DONE_STATUSES;
  let detailLabel = 'completed';
  let cardLabel = 'done';
  if (role === 'developer' || role === 'devops') {
    doneStatuses = DEVELOPMENT_DONE_STATUSES;
    detailLabel = 'dev completed';
    cardLabel = 'dev completed';
  } else if (role === 'tester') {
    doneStatuses = TESTING_DONE_STATUSES;
    detailLabel = 'tested';
    cardLabel = 'tested';
  }
  const total = tasks.length;
  const done = tasks.filter((task) =>
    doneStatuses.has(String(task.status ?? '') as TaskStatus)
  ).length;
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    detailLabel,
    cardLabel,
  };
}

export const TASK_PRIORITIES: { value: TaskPriority; label: string; color: string }[] = [
  { value: 'low', label: 'Low', color: 'gray' },
  { value: 'medium', label: 'Medium', color: 'blue' },
  { value: 'high', label: 'High', color: 'amber' },
  { value: 'critical', label: 'Critical', color: 'red' },
];

export const MILESTONE_KINDS: { value: MilestoneKind; label: string }[] = [
  { value: 'milestone', label: 'Milestone' },
  { value: 'cycle', label: 'Cycle' },
  { value: 'phase', label: 'Phase' },
  { value: 'release', label: 'Release' },
  { value: 'version', label: 'Version' },
];

export const MILESTONE_STATUSES: { value: MilestoneStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function getMilestoneKindLabel(kind?: string | null) {
  return MILESTONE_KINDS.find((item) => item.value === kind)?.label ?? 'Milestone';
}

export function getMilestoneStatusLabel(status?: string | null) {
  return MILESTONE_STATUSES.find((item) => item.value === status)?.label ?? 'Planned';
}

export const PROJECT_STATUSES = [
  { value: 'active', label: 'Active', color: 'green' },
  { value: 'completed', label: 'Completed', color: 'blue' },
  { value: 'archived', label: 'Archived', color: 'gray' },
] as const;

export const VERSION_STATUSES = [
  { value: 'active', label: 'Active', color: 'blue' },
  { value: 'released', label: 'Released', color: 'green' },
  { value: 'archived', label: 'Archived', color: 'gray' },
] as const;

export const ROLES = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'admin', label: 'Admin' },
  { value: 'project_admin', label: 'Project Admin' },
  { value: 'developer', label: 'Developer' },
  { value: 'tester', label: 'Tester' },
  { value: 'marketer', label: 'Marketer' },
  { value: 'analyst', label: 'Analyst' },
  { value: 'viewer', label: 'Viewer' },
] as const;

const ROLE_RANK: Record<string, number> = {
  super_admin: 1000,
  admin: 900,
  workstream_admin: 700,
  project_admin: 700,
  team_admin: 700,
  developer: 500,
  devops: 500,
  tester: 500,
  marketer: 500,
  analyst: 500,
  viewer: 100,
};

export function roleRank(role?: string | null): number {
  return role ? ROLE_RANK[role] ?? 0 : 0;
}

export function rolesAtOrBelow(role?: string | null): string[] {
  const rank = roleRank(role);
  return Object.entries(ROLE_RANK)
    .filter(([, value]) => value <= rank)
    .map(([key]) => key);
}

export const PROJECT_ROLES = [
  { value: 'project_admin', label: 'Project Admin' },
  { value: 'developer', label: 'Developer' },
  { value: 'devops', label: 'DevOps' },
  { value: 'tester', label: 'Tester' },
  { value: 'marketer', label: 'Marketer' },
  { value: 'analyst', label: 'Analyst' },
  { value: 'viewer', label: 'Viewer' },
] as const;

export const WORKSTREAM_ADMIN_ROLE = {
  value: 'workstream_admin',
  label: 'Workstream Admin',
} as const;

export const WORKSTREAM_PRESETS = [
  { value: 'product-design', label: 'Product & Design', name: 'Product & Design', kind: 'general' },
  { value: 'development', label: 'Development', name: 'Development', kind: 'development' },
  { value: 'qa-testing', label: 'QA & Testing', name: 'QA & Testing', kind: 'qa' },
  { value: 'devops', label: 'DevOps & Infrastructure', name: 'DevOps & Infrastructure', kind: 'deployment' },
  { value: 'marketing', label: 'Marketing & Content', name: 'Marketing & Content', kind: 'marketing' },
  { value: 'sales', label: 'Sales & Partnerships', name: 'Sales & Partnerships', kind: 'marketing' },
  { value: 'support', label: 'Customer Support', name: 'Customer Support', kind: 'operations' },
  { value: 'finance', label: 'Finance & Admin', name: 'Finance & Admin', kind: 'finance' },
  { value: 'people', label: 'People & HR', name: 'People & HR', kind: 'operations' },
  { value: 'research', label: 'Research & Innovation', name: 'Research & Innovation', kind: 'general' },
  { value: 'data', label: 'Data & Analytics', name: 'Data & Analytics', kind: 'general' },
  { value: 'strategy', label: 'Executive / Strategy', name: 'Executive / Strategy', kind: 'general' },
] as const;

/**
 * Roles shown for workstream members, based on the workstream kind.
 * Custom/general workstreams get every project role.
 */
export function getWorkstreamRoles(kindKey?: string | null) {
  const allowed: string[] | null =
    kindKey === 'development' || kindKey === 'qa'
      ? ['project_admin', 'developer', 'tester', 'viewer']
      : kindKey === 'deployment'
        ? ['project_admin', 'devops', 'tester', 'viewer']
        : kindKey === 'marketing'
          ? ['project_admin', 'marketer', 'analyst', 'viewer']
          : kindKey === 'finance'
            ? ['project_admin', 'analyst', 'viewer']
            : kindKey === 'operations'
              ? ['project_admin', 'developer', 'analyst', 'viewer']
              : null;
  const projectRoles = allowed
    ? PROJECT_ROLES.filter((role) => allowed.includes(role.value))
    : PROJECT_ROLES;
  const contextualLabel =
    kindKey === 'deployment'
      ? { tester: 'Deployment Checker' }
      : kindKey === 'development' || kindKey === 'qa'
        ? { tester: 'QA Tester' }
        : {};
  return [
    WORKSTREAM_ADMIN_ROLE,
    ...projectRoles.map((role) => ({
      ...role,
      label: contextualLabel[role.value as keyof typeof contextualLabel] ?? role.label,
    })),
  ];
}

export const WORKSTREAM_STATUSES = [
  { value: 'planned', label: 'Planned', color: 'gray' },
  { value: 'active', label: 'Active', color: 'blue' },
  { value: 'blocked', label: 'Blocked', color: 'red' },
  { value: 'in_review', label: 'In Review', color: 'amber' },
  { value: 'on_hold', label: 'On Hold', color: 'amber' },
  { value: 'pending', label: 'Pending', color: 'amber' },
  { value: 'approved', label: 'Approved', color: 'green' },
  { value: 'completed', label: 'Completed', color: 'green' },
  { value: 'cancelled', label: 'Cancelled', color: 'red' },
] as const;

export function getWorkstreamStatuses(kindKey?: string | null) {
  const keys: Record<string, string[]> = {
    development: ['planned', 'active', 'blocked', 'in_review', 'completed', 'cancelled'],
    qa: ['planned', 'active', 'blocked', 'in_review', 'completed', 'cancelled'],
    deployment: ['planned', 'active', 'blocked', 'in_review', 'completed', 'cancelled'],
    marketing: ['planned', 'active', 'in_review', 'approved', 'completed', 'cancelled'],
    finance: ['planned', 'pending', 'approved', 'completed', 'cancelled'],
    operations: ['planned', 'active', 'on_hold', 'completed', 'cancelled'],
  };
  const allowed = kindKey ? keys[kindKey] : undefined;
  return allowed
    ? WORKSTREAM_STATUSES.filter((status) => allowed.includes(status.value))
    : WORKSTREAM_STATUSES;
}

const TASK_STATUS_LABEL_OVERRIDES: Record<string, Record<string, string>> = {
  deployment: {
    testing: 'Deployment Check',
    test_release: 'Deployment Check Completed',
    released: 'Deployed',
    completed: 'Deployment Completed',
  },
  marketing: {
    testing: 'In Review',
    test_release: 'Approved',
    released: 'Published',
    completed: 'Ready',
  },
  finance: {
    open: 'Pending',
    testing: 'Review',
    test_release: 'Approved',
    released: 'Paid',
  },
  operations: {
    testing: 'Review',
    test_release: 'Approved',
    released: 'Closed',
  },
};

export function getTaskStatusesForWorkstream(kindKey?: string | null) {
  const overrides = kindKey ? TASK_STATUS_LABEL_OVERRIDES[kindKey] : undefined;
  return TASK_STATUSES.map((status) => ({
    ...status,
    label: overrides?.[status.value] ?? status.label,
  }));
}

export function getTaskStatusLabelForWorkstream(status: string, kindKey?: string | null) {
  return (
    TASK_STATUS_LABEL_OVERRIDES[kindKey ?? '']?.[status] ??
    TASK_STATUSES.find((item) => item.value === status)?.label ??
    status.replace(/_/g, ' ')
  );
}

export function getWorkstreamStatusMeta(value?: string | null) {
  return (
    WORKSTREAM_STATUSES.find((status) => status.value === value) ?? {
      value: value ?? 'planned',
      label: (value ?? 'planned').replace(/_/g, ' '),
      color: 'gray',
    }
  );
}

export const TEAM_ROLES = [
  { value: 'team_admin', label: 'Team Admin' },
  { value: 'developer', label: 'Developer' },
  { value: 'devops', label: 'DevOps' },
  { value: 'tester', label: 'Tester' },
  { value: 'marketer', label: 'Marketer' },
  { value: 'viewer', label: 'Viewer' },
] as const;

export function getTaskTypeMeta(type: string) {
  return TASK_TYPES.find((t) => t.value === type) ?? TASK_TYPES[0];
}

export function getTaskStatusMeta(status: string) {
  return TASK_STATUSES.find((s) => s.value === status) ?? TASK_STATUSES[0];
}

export function getTaskPriorityMeta(priority: string) {
  return TASK_PRIORITIES.find((p) => p.value === priority) ?? TASK_PRIORITIES[1];
}

export function getProjectStatusMeta(status: string) {
  return PROJECT_STATUSES.find((s) => s.value === status) ?? PROJECT_STATUSES[0];
}

export function getVersionStatusMeta(status: string) {
  return VERSION_STATUSES.find((s) => s.value === status) ?? VERSION_STATUSES[0];
}

const ALL_ROLE_LABELS = [
  ...ROLES,
  ...PROJECT_ROLES,
  ...TEAM_ROLES,
  WORKSTREAM_ADMIN_ROLE,
] as { value: string; label: string }[];

export function getRoleLabel(role: string) {
  return ALL_ROLE_LABELS.find((r) => r.value === role)?.label ?? role;
}

/* ------------------------------------------------------------------ */
/* Config-driven v2 helpers.                                           */
/* Config tables are read-only; the legacy constants above stay as     */
/* fallbacks when the API is unavailable or unseeded.                  */
/* ------------------------------------------------------------------ */

export interface TrackerConfig {
  projectKinds: Array<{ id: string; key: string; name: string; icon: string | null; description: string | null }>;
  workflowTemplates: WorkflowTemplate[];
  workflowStatuses: WorkflowStatus[];
  workflowTransitions: Array<{
    id: string;
    workflow_id: string;
    from_status_id: string | null;
    to_status_id: string;
    min_role: string | null;
    guard: string | null;
  }>;
  taskKinds: TaskKind[];
  workstreamKinds: Array<{
    id: string;
    key: string;
    label: string;
    icon: string | null;
    default_status: string | null;
    archived: boolean;
  }>;
}

let trackerConfigCache: TrackerConfig | null = null;
let trackerConfigPending: Promise<TrackerConfig> | null = null;

/** Loads all read-only config tables once and memoizes the result. */
export async function loadTrackerConfig(): Promise<TrackerConfig> {
  if (trackerConfigCache) return trackerConfigCache;
  if (trackerConfigPending) return trackerConfigPending;

  trackerConfigPending = (async () => {
    const [kinds, templates, statuses, transitions, taskKinds, workstreamKinds] = await Promise.all([
      platform.from('project_kinds').select('*').limit(1000),
      platform.from('workflow_templates').select('*').limit(1000),
      platform.from('workflow_statuses').select('*').limit(1000).order('position', { ascending: true }),
      platform.from('workflow_transitions').select('*').limit(1000),
      platform.from('task_kinds').select('*').limit(1000),
      platform.from('workstream_kinds').select('*').limit(1000),
    ]);

    trackerConfigCache = {
      projectKinds: (kinds.data ?? []) as TrackerConfig['projectKinds'],
      workflowTemplates: (templates.data ?? []) as WorkflowTemplate[],
      workflowStatuses: (statuses.data ?? []) as WorkflowStatus[],
      workflowTransitions: (transitions.data ?? []) as TrackerConfig['workflowTransitions'],
      taskKinds: (taskKinds.data ?? []) as TaskKind[],
      workstreamKinds: (workstreamKinds.data ?? []) as TrackerConfig['workstreamKinds'],
    };
    return trackerConfigCache;
  })();

  try {
    return await trackerConfigPending;
  } finally {
    trackerConfigPending = null;
  }
}

const FALLBACK_STATUSES: WorkflowStatus[] = TASK_STATUSES.map((status, index) => ({
  id: status.value,
  workflow_id: '',
  key: status.value,
  label: status.label,
  color: status.color,
  category: null,
  position: index,
  is_default: index === 0,
  archived: false,
}));

const FALLBACK_TASK_KINDS: TaskKind[] = TASK_TYPES.map((type) => ({
  id: type.value,
  project_id: null,
  key: type.value,
  label: type.label,
  icon: type.value,
  color: type.color,
  workflow_template_id: null,
  archived: false,
}));

/** Active statuses of a workflow, ordered by their configured position. */
export function getStatusesForWorkflow(workflowId?: string | null): WorkflowStatus[] {
  const statuses = trackerConfigCache?.workflowStatuses ?? [];
  const configured = statuses
    .filter((status) => !!workflowId && status.workflow_id === workflowId && status.archived === false)
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (configured.length) return configured;
  // Unseeded config, or a legacy project with no workflow: use old constants.
  if (!statuses.length || !workflowId) return [...FALLBACK_STATUSES];
  return [];
}

/** Resolves a template from the workstream, then project, then project kind. */
export function getWorkflowForProject(
  project: Pick<Project, 'kind_key' | 'workflow_template_id'>,
  workstream?: Pick<Workstream, 'workflow_template_id'> | null
): WorkflowTemplate | null {
  const templates = trackerConfigCache?.workflowTemplates ?? [];
  const byId = (id?: string | null) => (id ? templates.find((template) => template.id === id) ?? null : null);
  const streamTemplate = byId(workstream?.workflow_template_id);
  return (
    (streamTemplate?.applies_to === 'task' ? streamTemplate : null) ??
    byId(project.workflow_template_id) ??
    (project.kind_key
      ? templates.find(
          (template) => template.project_kind_key === project.kind_key && template.applies_to === 'task'
        ) ?? templates.find((template) => template.project_kind_key === project.kind_key) ?? null
      : null)
  );
}

/** Template seeded for a project kind (defaults to the `${kind}_task` key). */
export function getWorkflowTemplateForKind(kindKey?: string | null, appliesTo = 'task'): WorkflowTemplate | null {
  if (!kindKey) return null;
  const templates = trackerConfigCache?.workflowTemplates ?? [];
  const suffix = appliesTo === 'task' ? '_task' : `_${appliesTo}`;
  return (
    templates.find((template) => template.key === `${kindKey}${suffix}`) ??
    templates.find((template) => template.project_kind_key === kindKey && template.applies_to === appliesTo) ??
    null
  );
}

/** Global task kinds plus the ones belonging to the given project. */
export function getTaskKinds(projectId?: string | null): TaskKind[] {
  const kinds = trackerConfigCache?.taskKinds ?? [];
  if (!kinds.length) return [...FALLBACK_TASK_KINDS];
  return kinds.filter(
    (kind) => !kind.archived && (kind.project_id == null || (!!projectId && kind.project_id === projectId))
  );
}

/** Checks a configured transition. Falls back to the legacy flow when unconfigured. */
export function canTransitionConfigured(
  statuses: WorkflowStatus[],
  transitions: Array<{
    workflow_id: string;
    from_status_id: string | null;
    to_status_id: string;
  }>,
  fromKey: string,
  toKey: string
): boolean {
  if (fromKey === toKey) return true;
  const from = statuses.find((status) => status.key === fromKey);
  const to = statuses.find((status) => status.key === toKey);
  if (!from || !to) return canTransitionStatus(fromKey as TaskStatus, toKey as TaskStatus);
  if (
    to.position < from.position &&
    from.key !== 'cancelled' &&
    to.key !== 'cancelled' &&
    to.key !== 'paused'
  ) {
    return true;
  }
  const allowed = transitions.some(
    (transition) =>
      transition.workflow_id === from.workflow_id &&
      transition.to_status_id === to.id &&
      (transition.from_status_id === from.id || transition.from_status_id == null)
  );
  if (allowed) return true;
  if (!transitions.length) return canTransitionStatus(fromKey as TaskStatus, toKey as TaskStatus);
  return false;
}

function humanizeKey(key?: string | null): string {
  if (!key) return '';
  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function getProjectKindLabel(key?: string | null): string {
  return trackerConfigCache?.projectKinds.find((kind) => kind.key === key)?.name ?? humanizeKey(key);
}

export function getWorkstreamKindLabel(key?: string | null): string {
  return trackerConfigCache?.workstreamKinds.find((kind) => kind.key === key)?.label ?? humanizeKey(key);
}

export function getTaskKindLabel(key?: string | null): string {
  return (
    trackerConfigCache?.taskKinds.find((kind) => kind.key === key)?.label ??
    TASK_TYPES.find((type) => type.value === key)?.label ??
    humanizeKey(key)
  );
}

export function getAssetKindLabel(key?: string | null): string {
  return humanizeKey(key);
}

export function getStakeholderRoleLabel(key?: string | null): string {
  return humanizeKey(key);
}
