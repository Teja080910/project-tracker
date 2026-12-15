'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import { Check, Search, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { platform } from '@/lib/platform/client';
import { usePermissions } from '@/lib/use-permissions';

type RoleRow = { id: string; name: string; description: string | null };
type RoleScopeRow = { role_id: string; scope: string };
type PermissionRow = { id: string; group_key: string; name: string; description: string | null };
type RolePermissionRow = { role_id: string; permission_id: string };

const ROLE_ORDER = [
  'super_admin',
  'admin',
  'team_admin',
  'project_admin',
  'workstream_admin',
  'developer',
  'devops',
  'tester',
  'marketer',
  'analyst',
  'viewer',
];

const GROUP_ORDER = ['platform', 'team', 'project', 'workstream', 'milestone', 'task'];

const GROUP_LABELS: Record<string, string> = {
  platform: 'Platform',
  team: 'Team',
  project: 'Project',
  workstream: 'Workstream',
  milestone: 'Milestone',
  task: 'Task',
};

function roleSortIndex(roleId: string) {
  const index = ROLE_ORDER.indexOf(roleId);
  return index === -1 ? ROLE_ORDER.length : index;
}

export default function RolesPermissionsPage() {
  const { can, loading: permissionsLoading } = usePermissions({ scope: 'platform' });
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [roleScopes, setRoleScopes] = useState<RoleScopeRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');

  const hasAccess = !permissionsLoading && can('platform.roles.view');

  useEffect(() => {
    if (permissionsLoading) return;
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const [rolesRes, scopesRes, permissionsRes, rolePermissionsRes] = await Promise.all([
        platform.from('roles').select('*').limit(1000),
        platform.from('role_scopes').select('*').limit(1000),
        platform.from('permissions').select('*').limit(1000),
        platform.from('role_permissions').select('*').limit(1000),
      ]);
      if (cancelled) return;
      const error =
        rolesRes.error?.message ??
        scopesRes.error?.message ??
        permissionsRes.error?.message ??
        rolePermissionsRes.error?.message;
      if (error) {
        setLoadError(error);
        setLoading(false);
        return;
      }
      setRoles((rolesRes.data as RoleRow[]) ?? []);
      setRoleScopes((scopesRes.data as RoleScopeRow[]) ?? []);
      setPermissions((permissionsRes.data as PermissionRow[]) ?? []);
      setRolePermissions((rolePermissionsRes.data as RolePermissionRow[]) ?? []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [hasAccess, permissionsLoading]);

  const scopesByRole = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const row of roleScopes) {
      const list = map.get(row.role_id) ?? [];
      list.push(row.scope);
      map.set(row.role_id, list);
    }
    return map;
  }, [roleScopes]);

  const accessRoles = useMemo(
    () =>
      roles
        .filter((role) => (scopesByRole.get(role.id) ?? []).some((scope) => scope !== 'stakeholder'))
        .sort((a, b) => roleSortIndex(a.id) - roleSortIndex(b.id)),
    [roles, scopesByRole]
  );

  const stakeholderRoles = useMemo(
    () =>
      roles.filter((role) =>
        (scopesByRole.get(role.id) ?? []).every((scope) => scope === 'stakeholder')
      ),
    [roles, scopesByRole]
  );

  const grantedByRole = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const row of rolePermissions) {
      const set = map.get(row.role_id) ?? new Set<string>();
      set.add(row.permission_id);
      map.set(row.role_id, set);
    }
    return map;
  }, [rolePermissions]);

  const groupedPermissions = useMemo(() => {
    const term = search.trim().toLowerCase();
    const groups = new Map<string, PermissionRow[]>();
    for (const permission of permissions) {
      if (
        term &&
        !permission.id.toLowerCase().includes(term) &&
        !permission.name.toLowerCase().includes(term)
      ) {
        continue;
      }
      const list = groups.get(permission.group_key) ?? [];
      list.push(permission);
      groups.set(permission.group_key, list);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => {
        const ai = GROUP_ORDER.indexOf(a);
        const bi = GROUP_ORDER.indexOf(b);
        return (ai === -1 ? GROUP_ORDER.length : ai) - (bi === -1 ? GROUP_ORDER.length : bi);
      })
      .map(([key, rows]) => ({
        key,
        label: GROUP_LABELS[key] ?? key.replace(/_/g, ' '),
        rows: rows.sort((a, b) => a.id.localeCompare(b.id)),
      }));
  }, [permissions, search]);

  if (permissionsLoading || loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-24" />
        <Skeleton className="h-[480px]" />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <div className="text-center py-12">
        <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">You don&apos;t have permission to view roles and permissions.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="animate-fade-in-up">
        <h1 className="text-2xl font-semibold tracking-tight">Roles &amp; Permissions</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Check which permission is assigned to each role. Read-only view from the permissions catalog.
        </p>
      </div>

      {loadError && (
        <Card className="border-destructive/30">
          <CardContent className="py-4 text-sm text-destructive">
            Could not load roles and permissions: {loadError}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Access roles</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{accessRoles.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Permissions</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{permissions.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Role mappings</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">{rolePermissions.length}</p>
          </CardContent>
        </Card>
      </div>

      {stakeholderRoles.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Stakeholder roles</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {stakeholderRoles.map((role) => (
              <Badge key={role.id} variant="outline" className="text-xs">
                {role.name}
                <span className="ml-1.5 font-mono text-[10px] text-muted-foreground">{role.id}</span>
              </Badge>
            ))}
            <p className="w-full text-xs text-muted-foreground">
              These are stakeholder record types, not login/access roles.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2 text-sm">
            <ShieldCheck className="h-4 w-4" />
            Permission matrix
          </CardTitle>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search permissions..."
              className="h-9 pl-8 text-xs"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[70vh] overflow-auto rounded-b-xl border-t border-border">
            <table className="w-full min-w-[1100px] border-collapse text-xs">
              <thead className="sticky top-0 z-20 bg-card">
                <tr className="border-b border-border">
                  <th className="sticky left-0 z-30 min-w-[280px] border-r border-border bg-card px-4 py-3 text-left font-medium">
                    Permission
                  </th>
                  {accessRoles.map((role) => {
                    const count = grantedByRole.get(role.id)?.size ?? 0;
                    const scopes = scopesByRole.get(role.id) ?? [];
                    return (
                      <th key={role.id} className="min-w-[86px] px-2 py-3 text-center align-top font-medium">
                        <span className="block whitespace-nowrap">{role.name}</span>
                        <span className="mt-1 block text-[10px] font-normal text-muted-foreground tabular-nums">
                          {count}
                        </span>
                        <span className="mt-1 flex flex-wrap justify-center gap-0.5">
                          {scopes.map((scope) => (
                            <span
                              key={scope}
                              className="rounded bg-muted px-1 py-0.5 text-[9px] font-normal text-muted-foreground"
                            >
                              {scope}
                            </span>
                          ))}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {groupedPermissions.length === 0 ? (
                  <tr>
                    <td colSpan={accessRoles.length + 1} className="px-4 py-10 text-center text-sm text-muted-foreground">
                      No permissions match your search.
                    </td>
                  </tr>
                ) : (
                  groupedPermissions.map((group) => (
                    <Fragment key={group.key}>
                      <tr className="border-y border-border bg-muted/50">
                        <td
                          colSpan={accessRoles.length + 1}
                          className="sticky left-0 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                        >
                          {group.label}
                        </td>
                      </tr>
                      {group.rows.map((permission) => (
                        <tr key={permission.id} className="border-b border-border/50 hover:bg-accent/30">
                          <td className="sticky left-0 z-10 border-r border-border bg-card px-4 py-2 align-top">
                            <span className="block font-medium">{permission.name}</span>
                            <code className="text-[10px] text-muted-foreground">{permission.id}</code>
                          </td>
                          {accessRoles.map((role) => {
                            const granted = grantedByRole.get(role.id)?.has(permission.id) ?? false;
                            return (
                              <td key={role.id} className="px-2 py-2 text-center align-middle">
                                {granted ? (
                                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-green-500/10 text-green-600 dark:text-green-400">
                                    <Check className="h-3 w-3" />
                                    <span className="sr-only">Granted</span>
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground/30" aria-hidden>
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
