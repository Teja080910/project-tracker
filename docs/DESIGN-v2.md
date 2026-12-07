# Trackflow v2 — Multi-Department Project Design

Status: **design only — awaiting confirmation, no code written**

## 1. Purpose

Current Tracker models one thing well: software delivery (`teams → projects → versions → tasks → comments`, developer/tester roles, bug/story types, APK builds).

Target: one project can hold **development, deployment, marketing, investors, workers and operations** without turning into separate apps or hardcoded special cases.

## 2. Design principles

1. **One project = one business initiative.** Everything about it lives under that project.
2. **Generic core, configured behaviour.** Statuses, task kinds and workstream kinds come from database config, not from `lib/constants.ts`. Adding "Campaign" or "Investor update" later needs an admin action, not a code release.
3. **Workstreams, not version-as-everything.** A workstream is an area of work inside a project. `version` becomes one kind of workstream ("Release").
4. **Roles describe what people do.** `developer`, `tester`, `marketer`, `analyst`, `stakeholder` — not one generic "member".
5. **Archive, never destroy.** Visible items are the default view. Archived items remain readable, restorable and auditable.
6. **Users see plain language.** "Workstream" = "area of work". Setup uses templates, so a marketing user never sees "Sprint / Bug / APK" unless they chose software.
7. **Backend is the authority.** UI hides buttons for convenience; server enforces permissions and transitions.

## 3. Information architecture

```
Workspace (team)
└── Project (one initiative: kind = software | marketing | general)
    ├── Workstream: Development     (tasks, docs, assets, members)
    ├── Workstream: Deployment      (releases, runbooks, environments)
    ├── Workstream: Marketing       (campaigns, content, creatives, schedule)
    ├── Workstream: Finance         (investors, budgets, terms)
    └── Workstream: Operations      (people, vendors, admin)
        │
        ├── Tasks      — kind + status from project workflow config
        ├── Docs       — nested tree, per-doc visibility
        ├── Assets     — files and links (APK is just one asset kind)
        ├── Members    — project role + per-workstream role
        ├── Stakeholders — investors / client / vendor / partner
        ├── Activity   — audit log
        └── Archive    — archived workstreams, tasks, docs, assets
```

## 4. Data model

New tables are additive. Existing rows are migrated; nothing is dropped until phase 5.

### 4.1 Configuration (the "fixable" layer)

| Table | Key columns | Purpose |
|---|---|---|
| `project_kinds` | `id`, `key` (`software`/`marketing`/`general`), `name`, `icon`, `description` | What type of project this is. Seed rows, admin-extendable. |
| `workflow_templates` | `id`, `key`, `name`, `applies_to` (`task`/`workstream`), `project_kind_key` nullable | Reusable status sets. |
| `workflow_statuses` | `id`, `workflow_id`, `key`, `label`, `color`, `category` (`backlog`/`active`/`review`/`done`/`blocked`), `position`, `is_default`, `archived` | Status list. Order is data, not code. |
| `workflow_transitions` | `id`, `workflow_id`, `from_status_id` nullable (`null` = any), `to_status_id`, `min_role`, `guard` (`none`/`approver`/`assignee_only`) | Legal status moves. Backend validates every update. |
| `task_kinds` | `id`, `project_id` nullable, `key`, `label`, `icon`, `color`, `workflow_template_id`, `archived` | `bug`, `story`, `campaign`, `content`, `asset`, `event`, `investor_update`, etc. |
| `workstream_kinds` | `id`, `key`, `label`, `icon`, `default_template_id`, `archived` | `development`, `deployment`, `marketing`, `finance`, `operations`, `general`. |

Seed templates:

- **Software task**: `open → in_progress → development_done → testing → test_done → released`, plus `cancelled`.
- **Marketing task**: `brief → in_progress → review → approved → scheduled → published`, plus `cancelled`.
- **General task**: `todo → in_progress → review → done`, plus `cancelled`.
- **Workstream**: `planned → active → on_hold → completed`, plus `archived`.

An admin can rename, reorder or add a status in Settings → Workflows. Existing tasks keep their `status` key, so config edits never orphan data.

### 4.2 Core tables — additions

| Table | New columns | Notes |
|---|---|---|
| `projects` | `kind_key`, `workflow_template_id` nullable, `archived_at`, `archived_by` | `status = archived` already exists; `archived_at` gives exact time/actor. |
| `workstreams` | `id`, `project_id`, `parent_id` nullable, `kind_key`, `name`, `description`, `owner_id`, `status`, `start_date`, `due_date`, `position`, `archived_at`, `archived_by`, timestamps | Replaces `versions` as the container. Migration copies every version here with `kind_key = deployment` and `name` preserved. |
| `workstream_members` | `id`, `workstream_id`, `user_id`, `role` (`lead`/`contributor`/`reviewer`/`viewer`) | Per-stream assignment; project role still governs global access. |
| `tasks` | `workstream_id` nullable, `task_kind_id` nullable, `status` (now config key), `archived_at`, `archived_by`; `version_id` kept nullable for migration only | `type` kept as mirror during migration, then retired. |
| `project_stakeholders` | `id`, `project_id`, `user_id` nullable, `name`, `email`, `organization`, `role_key` (`investor`/`client`/`vendor`/`partner`/`regulator`), `amount`, `currency`, `equity_pct`, `notes`, `visibility` (`internal`/`restricted`), `archived_at` | External investors have a record, no login. Internal ones link to `profiles` and get a `viewer`/`stakeholder` project role. Financial fields are `restricted` by default. |
| `project_assets` | `id`, `project_id`, `workstream_id` nullable, `kind` (`apk`/`web_release`/`document`/`image`/`video`/`link`/`other`), `title`, `file_name`, `size_bytes`, `storage_path` nullable, `external_url` nullable, `version_label`, `uploaded_by`, `archived_at`, timestamps | Generalises APK builds. One bucket with `projectId/kind/` prefixes; `BUCKET_PATHS` in `lib/platform/client.ts` updated. |
| `project_docs` | `workstream_id` nullable, `visibility` (`team`/`stakeholder`/`private`), `archived_at`, `archived_by` | Existing nested `parent_id` tree stays. |
| `tags` | `archived_at` | Cross-cutting labels (`urgent`, `investor`, `campaign-q4`); unchanged behaviour otherwise. |
| `activity_log` | `workstream_id` nullable, `asset_id` nullable; existing `metadata` JSON carries extra context | Keeps audit trail across all entities. |
| `notifications` | `workstream_id` nullable, `entity_type`, `entity_id` | Link back to the exact workstream/item. |
| `project_access_requests` | `requested_role` | So a marketer can request a marketing-specific role instead of always `developer`. |

### 4.3 Role catalogue (final)

| Layer | Stored in | Roles | Count |
|---|---|---|---|
| Global | `profiles.role` | `super_admin`, `admin` | 2 |
| Team | `team_members.role` | `team_admin`, `developer`, `tester`, `marketer`, `viewer` | 5 |
| Project | `project_members.role` | `project_admin`, `developer`, `tester`, `marketer`, `analyst`, `viewer`, `stakeholder` | 7 |
| Workstream | `workstream_members.role` | `lead`, `contributor`, `reviewer`, `viewer` | 4 |
| Stakeholder relation | `project_stakeholders.role_key` | `investor`, `client`, `vendor`, `partner`, `regulator` | 5 (labels, not permissions) |

Assignable roles: **18 rows** across 4 layers (13 distinct strings; `viewer` appears in team, project and workstream layers). The 5 stakeholder labels are record metadata, not login roles.

Only the **7 project roles** matter to a normal user. Global/team roles are for administration; workstream roles are lightweight assignment flags; stakeholder labels describe the relationship.

Migration from current code: `profiles.role` currently holds 6 values (`super_admin`, `admin`, `project_admin`, `developer`, `tester`, `viewer`). v2 keeps only 2 global. Existing `project_admin` → project/team admin membership; existing `developer`/`tester`/`viewer` → same-named project role on each project they belong to, or `viewer` fallback. No user loses access.

### 4.4 Access model

Global roles stay: `super_admin`, `admin`.

Project roles become: `project_admin`, `developer`, `tester`, `marketer`, `analyst`, `viewer`, `stakeholder`.
Team roles become: `team_admin`, `developer`, `tester`, `marketer`, `viewer`.

Permission matrix (server-enforced):

| Action | project_admin | developer / tester / marketer / analyst | viewer | stakeholder |
|---|---|---|---|---|
| Edit project settings, workflows, members | yes | no | no | no |
| Create / edit / archive workstreams | yes | own streams (lead) | no | no |
| Create / edit tasks | yes | yes (within role's kinds) | no | no |
| Move task to next status | yes | yes, if transition allows role | no | no |
| Approve / reject | yes | reviewer/approver only | no | no |
| Upload assets | yes | yes | no | no |
| Read team docs/assets | yes | yes | yes | only `stakeholder` visibility |
| Read restricted finance docs | yes | only explicitly granted | no | no |
| Invite external stakeholder | yes | no | no | no |

Key change: today checks live in client components (`canManage` in `app/app/projects/[slug]/page.tsx`, `lib/access.ts`). v2 requires the platform API to re-check every write against project/team membership and the transition table. UI checks remain only for rendering.

## 5. User experience

### 5.1 Navigation

Sidebar unchanged (Dashboard, Teams, Calendar, Notifications, Guide, Users, Profile, Settings). No new top-level menu — keeps it learnable.

### 5.2 Create project — 3-step wizard

1. **What is this project?** name, description, client, **type** (Software / Marketing / General) — plain cards with one-line explanations.
2. **Choose a starting template** — "Software delivery" / "Marketing campaign" / "Blank". Preview shows the workstreams and statuses that will be created. Admin can save custom templates.
3. **Add people** — invite members with role, optionally add investors/stakeholders. Can skip.

Nothing here uses developer jargon for a marketing user unless they picked Software.

### 5.3 Project page tabs

`Overview | Workstreams | Tasks | Docs | Assets | People | Activity | Archive`

- **Overview**: status, kind, counts, upcoming due dates, recent activity.
- **Workstreams**: cards with name, kind icon, owner, progress, member avatars. Click opens a stream page scoped to that stream.
- **Tasks**: global list across streams with filters (stream, kind, status, assignee, tag). Default status filter follows the user's role (developer sees `open/in_progress/dev_done`, tester sees `testing/test_done`, marketer sees `review/scheduled/published`) — same idea as today's `getDefaultTaskStatuses`, now config-driven.
- **Docs**: existing tree, plus stream filter and visibility badge.
- **Assets**: cards with kind icon, preview/download/copy-link. APK is one kind in this list.
- **People**: two sections — **Team** (members + per-stream roles) and **Stakeholders** (investors/clients/vendors, with contribution/equity and restricted-note indicator).
- **Activity**: existing audit log with stream filter.
- **Archive**: archived streams/tasks/docs/assets, with **Restore** and **Export CSV**.

### 5.4 Status changes

Task detail shows a horizontal status stepper built from `workflow_statuses` + `workflow_transitions`. Illegal next steps are not offered; clicking a legal step calls backend validation. Approvals use existing `approval_status` fields, now wired to transition guards.

### 5.5 Stakeholder view

External stakeholders are not asked to use the full app. If they have an account, they get a minimal read-only "Project brief" view: overview, selected docs, published assets. Internal investors see the same view plus finance stream if granted.

## 6. Archive semantics

- Default queries exclude `archived_at IS NOT NULL` on the item **and** on archived ancestors (helper `buildVisibleQuery(scope)` in a shared lib, so every screen behaves the same).
- Archive is reversible: **Restore** clears `archived_at`.
- Archiving a workstream hides its children in normal views but does not archive them individually — unarchiving restores the whole subtree exactly as it was.
- Hard delete stays available only to `project_admin`/global admin, requires typed confirmation, and writes `activity_log`. Archived content is never auto-purged.
- Project completion = archive its workstreams, then set `projects.status = archived`. Project itself remains in Archive with all history.

## 7. Platform / backend requirements

Frontend alone cannot deliver this. The NestJS platform API must:

1. Register the new tables on `/api/pt/data/{table}` with allowlists and validation.
2. Add relation FK mappings in `lib/platform/client.ts` (`RELATION_FK`) for new aliases: `workstream`, `kind`, `stakeholder`, `asset`.
3. Add realtime topics for new entities where live updates matter (at minimum `workstream.updated`, `asset.created`).
4. Create a bucket/prefix mapping for `project_assets` and set retention/size rules.
5. Enforce permissions and workflow transitions server-side; current client-only checks are a security gap.
6. Provide an idempotent migration mechanism (schema version table) so this can be applied to local, dev, QA and prod identically.
7. Indexes: `workstreams(project_id)`, `tasks(project_id, workstream_id, status)`, `project_assets(project_id, kind)`, `project_stakeholders(project_id, role_key)`, `activity_log(project_id, created_at)`.

## 8. Migration plan (no data loss, reversible per phase)

| Phase | Work | Exit criteria |
|---|---|---|
| 0 | Add config tables, new columns, indexes, backend permissions | Migration runs twice with no error (idempotent); old app still works |
| 1 | Seed kinds/templates; replace hardcoded `TASK_TYPES`/`TASK_STATUSES` reads with config; keep old constants as fallback | Existing projects show identical labels/statuses |
| 2 | Create `workstreams`; copy every `versions` row; set `tasks.workstream_id` from `version_id`; add "Development" + "Deployment" streams for projects without versions | Every task belongs to a workstream; old Version page redirects to Workstream page |
| 3 | Add stakeholders, assets (copy `project_apks` into `project_assets` as kind `apk`), docs visibility | APK screen shows same files via Assets; investor records visible |
| 4 | Archive lifecycle, restore, archive filter, permission enforcement in backend | Archived item hidden by default, restorable, auditable; unauthorized write rejected by API |
| 5 | After a full verification cycle, stop writing legacy `version_id`/`type` and remove deprecated columns | No active code path reads legacy columns |

Each phase ships independently; rollback = revert frontend commit and keep the additive schema (new columns are nullable, new tables unused by old code).

## 9. How a project is managed inside Tracker

Tracker is the workplace itself. No external tool needed. One project holds every department involved.

### 9.1 Lifecycle — 8 steps

1. **Create** — 3-step wizard: name/type, template, people.
2. **Set up** — template creates workstreams, statuses and starter doc folders. `project_admin` assigns each stream a lead.
3. **Plan** — stream lead creates tasks (kind, title, assignee, due date, tags), writes the brief in Docs, links files in Assets.
4. **Execute** — assignee moves task through configured statuses; comments, screenshots and assets attached. Notifications fire on assignment, status change and comment.
5. **Review** — reviewer checks the work; `approval_status` goes `pending → approved/rejected`. Rejected returns to `in_progress` with reason in a comment.
6. **Deliver** — dev release or published campaign recorded as a `project_assets` entry linked to its stream/task. Calendar shows due and scheduled dates.
7. **Inform stakeholders** — investor/finance docs live in a restricted folder; stakeholders get a read-only brief view, no need to learn the whole app.
8. **Close** — archive streams, then set project `status = archived`. Everything stays readable in Archive and is restorable.

### 9.2 Same flow, different departments

| Project type | Workstreams seeded | Task kinds | Status flow |
|---|---|---|---|
| Software | Development, Deployment, General | bug, story, task | `open → in_progress → development_done → testing → test_done → released` |
| Marketing | Marketing, Content, Assets | campaign, content, asset, event | `brief → in_progress → review → approved → scheduled → published` |
| Mixed / Business | Development, Deployment, Marketing, Finance, Operations | all of the above + `investor_update` | each stream uses its own workflow |

A mixed project runs several workflows at once inside one project. That is the point of the design.

### 9.3 Who does what

| Role | Management action |
|---|---|
| `project_admin` | Create project, edit workflows, add people, approve, archive |
| workstream `lead` | Plan tasks in the stream, assign, track due dates |
| `developer` / `tester` / `marketer` / `analyst` | Execute tasks, upload assets, comment |
| workstream `reviewer` | Approve or reject; required for `review → approved` |
| `viewer` | Read team-visible content |
| `stakeholder` | Read brief + `stakeholder`-visibility docs only |

### 9.4 Management views

Dashboard (my tasks, due soon, recent activity) · Project Overview · Workstream page (task board by status) · Tasks (cross-stream filters) · Docs (nested folders + visibility) · Assets (files/links by kind) · People (team + stakeholders) · Calendar · Notifications · Activity · Archive.

### 9.5 Rules

- Status moves follow config. No free-text status.
- One item, one home: **task** = work, **doc** = knowledge, **asset** = output. No duplicate records across streams.
- Tags handle cross-cutting labels; they never duplicate a task.
- Archive hides, never deletes. Restore brings back the whole subtree.
- Every write checked server-side against role and transition config.

## 10. Decisions to confirm before development

1. **Workstream vs Version naming** — confirm "Workstream" is the user-facing word; "Release" becomes a workstream kind.
2. **Stakeholder accounts** — external investors: record-only, or invitation to a limited read-only portal?
3. **Finance sensitivity** — should contribution/equity fields be restricted to project_admin only, with encrypted notes?
4. **Template ownership** — can any project admin edit statuses for their project, or only global admins?
5. **Marketing approvals** — who is the approver for `review → approved` (project_admin only, or a configured reviewer role)?
6. **Calendar integration** — does `scheduled` need due-date/scheduling in the existing Calendar page, or is a date field enough?
7. **Backend access** — do we own the platform API repo to add tables, permissions and migration tooling? If not, that work must be scoped separately.

Confirm or adjust these, then development starts at Phase 0. No external integrations in scope.
