# Trackflow v2 local UI test plan

Base URL: http://localhost:3305
Login: `admin@arkasodhara.local` / `Admin@12345`

## A. Existing data still works
1. Sign in. Sidebar has **Projects** → list shows seeded projects.
2. Open **Arkasodhara Platform** — Overview shows kind badge + Workstreams section migrated from old versions (v1.0, v1.1 become Release workstreams).
3. Open a workstream → tasks from old versions visible with old status labels unchanged.
4. Open an existing task → comments, test cases, approval flow still work.

## B. Marketing demo project (seeded)
Project: **Greenfield Marketing Launch** → `/app/projects/greenfield-marketing-launch`
1. Kind badge shows **Marketing**.
2. Workstreams tab: Campaigns, Content Calendar, Creative Assets, Investors & Budget, Development, Deployment.
3. Open Campaigns → task columns use `brief / in_progress / review / approved / scheduled / published`. "Q4 launch campaign brief" and other demo tasks present.
4. Try to move a task two steps at once → API must reject. One step → works.
5. Stakeholders tab → investor Anita Desai (restricted), client Rahul Mehta.
6. Assets tab → Brand guidelines (link), Landing page v1 (web release).
7. Archive tab → archive a workstream as admin, confirm it disappears from Workstreams and appears in Archive, then Restore.

## C. Create a project from scratch
1. **Projects → New project** → 3-step wizard.
2. Choose Marketing, preview shows workstreams + statuses; rename a workstream chip; optional member; create.
3. Confirm workstreams created and kind badge correct.

## D. Permissions
1. Sign out, sign in as `priya@arkasodhara.local` / `Admin@12345` (developer).
2. Confirm admin-only actions (settings, archive, stakeholder edit) not visible.
3. Confirm she can create/move tasks in her project.

## E. API smoke (already run locally, all green)
- Config tables read-only (403 on write).
- 3 project kinds, 4 workflow templates, 24 statuses, 9 task kinds.
- 25 workstreams, 2 stakeholders, 3 assets.
- Illegal task jump `brief → published` blocked; legal `brief → in_progress` accepted.
