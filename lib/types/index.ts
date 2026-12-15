export type Role = 'super_admin' | 'admin' | 'project_admin' | 'developer' | 'devops' | 'tester' | 'marketer' | 'analyst' | 'viewer';
export type TeamRole = 'team_admin' | 'developer' | 'devops' | 'tester' | 'marketer' | 'viewer';
export type ProjectStatus = 'active' | 'completed' | 'archived';
export type VersionStatus = 'active' | 'released' | 'archived';
export type TaskType = 'task' | 'bug' | 'story' | 'issue';
export type TaskStatus = 'open' | 'in_progress' | 'paused' | 'testing' | 'test_release' | 'released' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';

/** v2 configuration entities. All keys mirror the platform API DB columns. */
export interface ProjectKind {
  id: string;
  key: string;
  name: string;
  icon: string | null;
  description: string | null;
}

export interface WorkflowTemplate {
  id: string;
  key: string;
  name: string;
  applies_to: string | null;
  project_kind_key: string | null;
}

export interface WorkflowStatus {
  id: string;
  workflow_id: string;
  key: string;
  label: string;
  color: string | null;
  category: string | null;
  position: number;
  is_default: boolean;
  archived: boolean;
}

export interface WorkflowTransition {
  id: string;
  workflow_id: string;
  from_status_id: string | null;
  to_status_id: string;
  min_role: string | null;
  guard: string | null;
}

export interface TaskKind {
  id: string;
  project_id: string | null;
  key: string;
  label: string;
  icon: string | null;
  color: string | null;
  workflow_template_id: string | null;
  archived: boolean;
}

export interface WorkstreamKind {
  id: string;
  key: string;
  label: string;
  icon: string | null;
  default_status: string | null;
  archived: boolean;
}

export type WorkstreamMemberRole = 'workstream_admin' | 'project_admin' | 'developer' | 'devops' | 'tester' | 'marketer' | 'analyst' | 'viewer';
export type StakeholderRoleKey = 'investor' | 'client' | 'vendor' | 'partner' | 'regulator';
export type Visibility = 'internal' | 'restricted';
export type DocVisibility = 'team' | 'stakeholder' | 'private';
export type AssetKind = 'apk' | 'web_release' | 'document' | 'image' | 'video' | 'link' | 'other';

export interface Workstream {
  id: string;
  project_id: string;
  parent_id: string | null;
  kind_key: string;
  name: string;
  slug: string;
  description: string | null;
  owner_id: string | null;
  status: string;
  workflow_template_id: string | null;
  start_date: string | null;
  due_date: string | null;
  position: number;
  archived_at: string | null;
  archived_by: string | null;
  created_at: string;
  updated_at: string;
  owner?: Profile | null;
}

export type MilestoneKind = 'milestone' | 'cycle' | 'version' | 'release' | 'phase';
export type MilestoneStatus = 'planned' | 'active' | 'completed' | 'cancelled';

export interface Milestone {
  id: string;
  project_id: string;
  workstream_id: string;
  name: string;
  slug: string;
  kind: MilestoneKind;
  description: string | null;
  status: MilestoneStatus;
  start_date: string | null;
  due_date: string | null;
  position: number;
  legacy_version_id: string | null;
  archived_at: string | null;
  archived_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkstreamMember {
  id: string;
  workstream_id: string;
  user_id: string;
  role: WorkstreamMemberRole;
  created_at: string;
  profile?: Profile | null;
}

export interface ProjectStakeholder {
  id: string;
  project_id: string;
  user_id: string | null;
  name: string;
  email: string | null;
  organization: string | null;
  role_key: string;
  amount: number | null;
  currency: string | null;
  equity_pct: number | null;
  notes: string | null;
  visibility: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  profile?: Profile | null;
}

export interface ProjectAsset {
  id: string;
  project_id: string;
  workstream_id: string | null;
  kind: string;
  title: string;
  file_name: string | null;
  size_bytes: number | null;
  storage_path: string | null;
  external_url: string | null;
  version_label: string | null;
  uploaded_by: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  uploader?: Profile | null;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: Role;
  disabled: boolean;
  github_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PersonalAccessToken {
  id: string;
  user_id: string;
  name: string;
  token_hash: string;
  created_at: string;
  last_used_at: string | null;
}

export interface ProjectApk {
  id: string;
  number: number;
  project_id: string;
  uploaded_by: string | null;
  file_name: string;
  size_bytes: number;
  storage_path: string;
  created_at: string;
  uploader?: Profile | null;
}

export interface Team {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  owner_id: string;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  team_id: string;
  user_id: string;
  role: TeamRole;
  created_at: string;
  profile?: Profile;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  client_name: string | null;
  status: ProjectStatus;
  team_id: string | null;
  owner_id: string;
  kind_key: string | null;
  workflow_template_id: string | null;
  archived_at: string | null;
  archived_by: string | null;
  created_at: string;
  updated_at: string;
  team?: Team | null;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  role: Role;
  created_at: string;
  profile?: Profile;
}

export interface Version {
  id: string;
  project_id: string;
  name: string;
  slug: string;
  description: string | null;
  release_date: string | null;
  status: VersionStatus;
  created_at: string;
  updated_at: string;
}

export interface Tag {
  id: string;
  project_id: string;
  name: string;
  color: string;
  archived_at: string | null;
}

export interface Task {
  id: string;
  number: number;
  project_id: string;
  version_id: string | null;
  parent_id: string | null;
  workstream_id: string | null;
  milestone_id: string | null;
  task_kind_id: string | null;
  title: string;
  description: string | null;
  type: TaskType;
  status: TaskStatus;
  priority: TaskPriority;
  is_private: boolean;
  assignee_id: string | null;
  reporter_id: string;
  approval_status: 'pending' | 'approved' | 'rejected';
  approved_by: string | null;
  approved_at: string | null;
  due_date: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  archived_at: string | null;
  archived_by: string | null;
  created_at: string;
  updated_at: string;
  project?: Project;
  version?: Version;
  milestone?: Milestone | null;
  assignee?: Profile | null;
  reporter?: Profile;
  cc?: Profile[];
  tags?: Tag[];
}

export interface TaskImage {
  id: string;
  task_id: string;
  storage_path: string;
  file_name: string | null;
  uploaded_by: string;
  created_at: string;
}

export interface TaskTestCase {
  id: string;
  task_id: string;
  title: string;
  description: string | null;
  checked: boolean;
  checked_by: string | null;
  checked_at: string | null;
  created_by: string;
  created_at: string;
}

export interface Comment {
  id: string;
  task_id: string;
  user_id: string;
  parent_id: string | null;
  message: string;
  image_path: string | null;
  file_type: string | null;
  file_name: string | null;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
  profile?: Profile;
}

export interface CommentReaction {
  id: string;
  comment_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
  profile?: Profile;
}

export interface ProjectDoc {
  id: string;
  project_id: string;
  parent_id: string | null;
  workstream_id: string | null;
  visibility: string;
  title: string;
  content: string;
  created_by: string | null;
  updated_by: string | null;
  archived_at: string | null;
  archived_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  actor_id: string | null;
  project_id: string | null;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  priority: TaskPriority | null;
  read: boolean;
  reviewed: boolean;
  created_at: string;
  actor?: Profile | null;
  project?: Project | null;
}

export interface ActivityLog {
  id: string;
  project_id: string | null;
  task_id: string | null;
  user_id: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  profile?: Profile;
}
