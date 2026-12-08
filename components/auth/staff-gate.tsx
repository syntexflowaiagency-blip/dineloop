'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { StaffRole } from '@/lib/domain/types';

type GateState = 'checking' | 'allowed' | 'denied' | 'signed-out';

/**
 * Route-level gate for Admin and Kitchen screens. It is a UX guard only: every
 * API those screens call independently verifies the session and role.
 */
export function StaffGate({ allow, children }: { allow: StaffRole[]; children: React.ReactNode }) {
  const pathname = usePathname();
  const [state, setState] = useState<GateState>('checking');

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/auth/session', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { authenticated?: boolean; session?: { role?: StaffRole } | null }) => {
        if (cancelled) return;
        if (!data?.authenticated || !data.session) setState('signed-out');
        else if (data.session.role && allow.includes(data.session.role)) setState('allowed');
        else setState('denied');
      })
      .catch(() => {
        if (!cancelled) setState('signed-out');
      });
    return () => {
      cancelled = true;
    };
    // `allow` is a static list per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (state === 'allowed') return <>{children}</>;

  if (state === 'checking') {
    return <div className="p-8 text-sm text-muted">Checking staff access…</div>;
  }

  if (state === 'denied') {
    return (
      <div className="mx-auto max-w-md p-8">
        <div className="rounded-card border border-line bg-card p-6">
          <h1 className="text-lg font-semibold text-ink">This staff area is restricted</h1>
          <p className="mt-2 text-sm text-muted">
            Your signed-in staff role does not include access to this screen.
          </p>
          <Link href="/" className="tf-btn-secondary mt-4 inline-flex px-3 py-2 text-xs">Back to start</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md p-8">
      <div className="rounded-card border border-line bg-card p-6">
        <h1 className="text-lg font-semibold text-ink">Staff sign-in required</h1>
        <p className="mt-2 text-sm text-muted">
          This screen shows live restaurant data. Sign in with a staff account to continue.
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(pathname || '/admin')}`}
          className="tf-btn-primary mt-4 inline-flex px-3 py-2 text-xs"
        >
          Go to staff sign-in
        </Link>
      </div>
    </div>
  );
}
