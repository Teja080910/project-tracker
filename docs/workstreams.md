# Workstreams: roles and statuses

Source of truth:

- `WORKSTREAM_PRESETS`
- `getWorkstreamRoles(kindKey)` in `lib/constants.ts`
- `WORKSTREAM_STATUSES` / `getWorkstreamStatuses(kindKey)` in `lib/constants.ts`

## Presets

| Workstream | Kind | Roles | Statuses |
| --- | --- | --- | --- |
| Product & Design | `general` | Project Admin, Developer, Tester, Marketer, Analyst, Viewer | Planned, Active, Blocked, In Review, On Hold, Pending, Approved, Completed, Cancelled |
| Development | `development` | Project Admin, Developer, Tester, Viewer | Planned, Active, Blocked, In Review, Completed, Cancelled |
| QA & Testing | `development` | Project Admin, Developer, Tester, Viewer | Planned, Active, Blocked, In Review, Completed, Cancelled |
| DevOps & Infrastructure | `deployment` | Project Admin, Developer, Tester, Viewer | Planned, Active, Blocked, In Review, Completed, Cancelled |
| Marketing & Content | `marketing` | Project Admin, Marketer, Analyst, Viewer | Planned, Active, In Review, Approved, Completed, Cancelled |
| Sales & Partnerships | `marketing` | Project Admin, Marketer, Analyst, Viewer | Planned, Active, In Review, Approved, Completed, Cancelled |
| Customer Support | `operations` | Project Admin, Developer, Analyst, Viewer | Planned, Active, On Hold, Completed, Cancelled |
| Finance & Admin | `finance` | Project Admin, Analyst, Viewer | Planned, Pending, Approved, Completed, Cancelled |
| People & HR | `operations` | Project Admin, Developer, Analyst, Viewer | Planned, Active, On Hold, Completed, Cancelled |
| Research & Innovation | `general` | Project Admin, Developer, Tester, Marketer, Analyst, Viewer | Planned, Active, Blocked, In Review, On Hold, Pending, Approved, Completed, Cancelled |
| Data & Analytics | `general` | Project Admin, Developer, Tester, Marketer, Analyst, Viewer | Planned, Active, Blocked, In Review, On Hold, Pending, Approved, Completed, Cancelled |
| Executive / Strategy | `general` | Project Admin, Developer, Tester, Marketer, Analyst, Viewer | Planned, Active, Blocked, In Review, On Hold, Pending, Approved, Completed, Cancelled |
| Custom workstream | `general` | All project roles | All workstream statuses |

## Project roles

`project_admin`, `developer`, `tester`, `marketer`, `analyst`, `viewer`

## All workstream statuses

`planned`, `active`, `blocked`, `in_review`, `on_hold`, `pending`, `approved`, `completed`, `cancelled`

## Task status labels by workstream

Task lifecycle stays the same internally; labels change by workstream kind.

| Workstream kind | Label overrides |
| --- | --- |
| `development` | Open, In Progress, Development Completed, Testing, Testing Completed, Released, Cancelled |
| `deployment` | Open, In Progress, Deployment Completed, Deployment Check, Deployment Check Completed, Deployed, Cancelled |
| `marketing` | Open, In Progress, Ready, In Review, Approved, Published, Cancelled |
| `finance` | Pending, In Progress, Completed, Review, Approved, Paid, Cancelled |
| `operations` | Open, In Progress, Completed, Review, Approved, Closed, Cancelled |
| `general` / custom | Default task labels |

## Notes

- Roles and statuses are selected by the workstream `kind_key`.
- Custom/general workstreams expose every project role and every workstream status.
- `blocked`, `in_review`, `pending`, `approved`, and `cancelled` are new statuses; existing rows keep their old value and appear as-is until changed.
