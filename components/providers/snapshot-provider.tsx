'use client';

import { createClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  createPollingRefreshStrategy,
  createSubscriptionRefreshStrategy,
  type RefreshStrategy,
} from '@/lib/client/refresh-strategy';
import type { Mutation } from '@/lib/domain/reducer';
import { DEMO_RESTAURANT_ID } from '@/lib/domain/seed';
import type { Role, Snapshot, StaffRole } from '@/lib/domain/types';

type MutateResult = { ok: boolean; error?: string; snapshot?: Snapshot };
type ThemeMode = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

export interface StaffIdentity {
  name: string;
  role: StaffRole;
}

interface SnapshotContextValue {
  snapshot: Snapshot | null;
  loading: boolean;
  error: string | null;
  role: Role;
  staff: StaffIdentity | null;
  tableNumber: number;
  mode: ThemeMode;
  resolvedMode: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  setRole: (role: Role) => void;
  setTableNumber: (table: number) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  mutate: (mutation: Mutation) => Promise<MutateResult>;
}

const SnapshotContext = createContext<SnapshotContextValue | null>(null);

const GUEST_KEY = 'tf_guest_token';

function readCookie(name: string) {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=86400; samesite=lax`;
}

function readGuestToken() {
  try {
    const token = window.localStorage.getItem(GUEST_KEY) ?? '';
    return /^[A-Za-z0-9_-]{8,120}$/.test(token) ? token : '';
  } catch {
    return '';
  }
}

/** The table presented in the URL wins over the remembered table. */
function requestTable(fallback: number) {
  try {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('table'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  } catch {
    // Ignore malformed URLs.
  }
  return fallback;
}

export function SnapshotProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRoleState] = useState<Role>('customer');
  const [staff, setStaff] = useState<StaffIdentity | null>(null);
  const [tableNumber, setTableState] = useState(7);
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [systemDark, setSystemDark] = useState(false);
  const tableRef = useRef(tableNumber);
  tableRef.current = tableNumber;

  const syncSession = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/session', { cache: 'no-store' });
      const data = (await response.json()) as {
        authenticated?: boolean;
        session?: { name?: string; role?: StaffRole } | null;
      };
      if (data?.authenticated && data.session?.role) {
        setStaff({ name: data.session.name ?? data.session.role, role: data.session.role });
        // The signed-in staff role is what the UI should present. The API still
        // re-derives it from the session on every request.
        setRoleState(data.session.role as Role);
        return;
      }
    } catch {
      // Fall through to the demo/default role below.
    }
    setStaff(null);
    const demoRole = readCookie('tf_demo_role') as Role | null;
    if (demoRole && ['customer', 'owner', 'manager', 'kitchen'].includes(demoRole)) {
      setRoleState(demoRole);
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const url = new URL('/api/state', window.location.origin);
      const table = requestTable(tableRef.current);
      if (Number.isInteger(table) && table > 0) url.searchParams.set('table', String(table));
      const guestToken = readGuestToken();
      const response = await fetch(url.toString(), {
        cache: 'no-store',
        headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
      });
      if (!response.ok) throw new Error('Could not load restaurant data.');
      const data = (await response.json()) as Snapshot;
      setSnapshot(data);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load restaurant data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const savedTable = Number(readCookie('tf_table'));
    if (Number.isInteger(savedTable) && savedTable > 0) setTableState(savedTable);
    const savedMode = window.localStorage.getItem('tf_theme');
    if (savedMode === 'dark' || savedMode === 'light' || savedMode === 'system') setModeState(savedMode);
    void syncSession();
    void refresh();
  }, [refresh, syncSession]);

  useEffect(() => {
    const fromUrl = requestTable(0);
    if (fromUrl > 0) {
      writeCookie('tf_table', String(fromUrl));
      setTableState(fromUrl);
    }
    void syncSession();
    void refresh();
  }, [pathname, refresh, syncSession]);

  useEffect(() => {
    void refresh();
  }, [tableNumber, refresh]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const resolvedMode: ResolvedTheme = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedMode;
    window.localStorage.setItem('tf_theme', mode);
  }, [mode, resolvedMode]);

  const brand = snapshot?.restaurant.themePreset;
  useEffect(() => {
    if (!brand) return;
    document.documentElement.dataset.brand = brand;
    try {
      window.localStorage.setItem('tf_brand', brand);
    } catch {
      // Private mode may block storage; the server preset still applies for this render.
    }
  }, [brand]);

  const refreshStrategy = useMemo<RefreshStrategy>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!url || !key) return createPollingRefreshStrategy();

    return createSubscriptionRefreshStrategy('realtime', (onChange) => {
      const client = createClient(url, key, { auth: { persistSession: false } });
      const channel = client
        .channel(`tableflow-${DEMO_RESTAURANT_ID}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'app_states', filter: `restaurant_id=eq.${DEMO_RESTAURANT_ID}` },
          onChange,
        )
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    });
  }, []);

  useEffect(() => refreshStrategy.start(() => void refresh()), [refreshStrategy, refresh]);

  const toggleMode = useCallback(() => {
    setModeState((current) => (current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light'));
  }, []);

  const setRole = useCallback((next: Role) => {
    writeCookie('tf_demo_role', next);
    setRoleState(next);
  }, []);

  const setTableNumber = useCallback((next: number) => {
    writeCookie('tf_table', String(next));
    setTableState(next);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setStaff(null);
      setRoleState('customer');
      await refresh();
    }
  }, [refresh]);

  const mutate = useCallback(
    async (mutation: Mutation): Promise<MutateResult> => {
      try {
        const guestToken = readGuestToken();
        const response = await fetch('/api/mutations', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(guestToken ? { 'x-guest-token': guestToken } : {}),
          },
          body: JSON.stringify(mutation),
        });
        const data = await response.json();
        if (!response.ok) {
          const message = data?.error?.message ?? 'The action could not be completed.';
          setError(message);
          return { ok: false, error: message };
        }
        setSnapshot(data as Snapshot);
        setError(null);
        return { ok: true, snapshot: data as Snapshot };
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'The action could not be completed.';
        setError(message);
        return { ok: false, error: message };
      }
    },
    [],
  );

  const value = useMemo<SnapshotContextValue>(
    () => ({
      snapshot,
      loading,
      error,
      role,
      staff,
      tableNumber,
      mode,
      resolvedMode,
      setMode: setModeState,
      toggleMode,
      setRole,
      setTableNumber,
      refresh,
      signOut,
      mutate,
    }),
    [snapshot, loading, error, role, staff, tableNumber, mode, resolvedMode, toggleMode, setRole, setTableNumber, refresh, signOut, mutate],
  );

  return <SnapshotContext.Provider value={value}>{children}</SnapshotContext.Provider>;
}

export function useTableFlow() {
  const context = useContext(SnapshotContext);
  if (!context) throw new Error('useTableFlow must be used inside SnapshotProvider');
  return context;
}
