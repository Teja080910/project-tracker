'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

type ParamUpdate = Record<string, string | null | undefined>;

export function useUrlParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const updateParams = useCallback(
    (updates: ParamUpdate) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === 'all') sp.delete(key);
        else sp.set(key, value);
      }
      const qs = sp.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ''}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  return { searchParams, updateParams };
}

export function useUrlString(key: string, fallback = '', resetKeys: string[] = []) {
  const { searchParams, updateParams } = useUrlParams();
  const [value, setValue] = useState(() => searchParams.get(key) ?? fallback);

  useEffect(() => {
    const next = searchParams.get(key) ?? fallback;
    setValue((prev) => (prev === next ? prev : next));
  }, [searchParams, key, fallback]);

  const set = useCallback(
    (next: string) => {
      setValue(next);
      const updates: ParamUpdate = { [key]: next === fallback ? '' : next };
      for (const reset of resetKeys) updates[reset] = '';
      updateParams(updates);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, fallback, updateParams, resetKeys.join('|')]
  );

  return [value, set] as const;
}

export function useUrlArray(key: string, fallback: string[] = [], resetKeys: string[] = []) {
  const { searchParams, updateParams } = useUrlParams();
  const [value, setValue] = useState(() => {
    const raw = searchParams.get(key);
    return raw ? raw.split(',').filter(Boolean) : fallback;
  });

  useEffect(() => {
    const raw = searchParams.get(key);
    const next = raw ? raw.split(',').filter(Boolean) : fallback;
    setValue((prev) => (prev.join(',') === next.join(',') ? prev : next));
  }, [searchParams, key, fallback]);

  const set = useCallback(
    (next: string[]) => {
      setValue(next);
      const updates: ParamUpdate = { [key]: next.length ? next.join(',') : '' };
      for (const reset of resetKeys) updates[reset] = '';
      updateParams(updates);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, updateParams, resetKeys.join('|')]
  );

  return [value, set] as const;
}

export function useUrlNumber(key: string, fallback = 1) {
  const { searchParams, updateParams } = useUrlParams();
  const [value, setValue] = useState(() => {
    const parsed = Number.parseInt(searchParams.get(key) ?? '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  });

  useEffect(() => {
    const parsed = Number.parseInt(searchParams.get(key) ?? '', 10);
    const next = Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    setValue((prev) => (prev === next ? prev : next));
  }, [searchParams, key, fallback]);

  const set = useCallback(
    (next: number) => {
      const safe = Math.max(1, Math.floor(next));
      setValue(safe);
      updateParams({ [key]: safe === fallback ? '' : String(safe) });
    },
    [key, fallback, updateParams]
  );

  return [value, set] as const;
}

export function useUrlBoolean(key: string, fallback = false) {
  const { searchParams, updateParams } = useUrlParams();
  const [value, setValue] = useState(() => (searchParams.get(key) === '1' ? true : fallback));

  useEffect(() => {
    const next = searchParams.get(key) === '1' ? true : fallback;
    setValue((prev) => (prev === next ? prev : next));
  }, [searchParams, key, fallback]);

  const set = useCallback(
    (next: boolean) => {
      setValue(next);
      updateParams({ [key]: next ? '1' : '' });
    },
    [key, updateParams]
  );

  return [value, set] as const;
}
