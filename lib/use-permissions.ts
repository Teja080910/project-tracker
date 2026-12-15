'use client';

import { useCallback, useEffect, useState } from 'react';
import { platform } from '@/lib/platform/client';

export type PermissionScope =
  | { scope: 'platform' }
  | { scope: 'team'; id: string }
  | { scope: 'project'; id: string }
  | { scope: 'workstream'; id: string };

export function usePermissions(input: PermissionScope) {
  const [permissions, setPermissions] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const scopeKey = input.scope === 'platform' ? 'platform' : `${input.scope}:${input.id}`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void platform.permissions
      .forScope(input.scope === 'platform' ? { scope: 'platform' } : { scope: input.scope, id: input.id })
      .then(({ data }) => {
        if (cancelled) return;
        setPermissions(new Set(data));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  const can = useCallback((permission: string) => permissions.has(permission), [permissions]);

  return { permissions, loading, can };
}
