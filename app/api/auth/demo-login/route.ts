import { NextResponse } from 'next/server';
import { demoAuthEnabled } from '@/lib/auth';
import { resolvePostLoginRedirect, sanitizeNextPath } from '@/lib/auth/redirect';
import { issueSession, sessionCookie } from '@/lib/auth/session';
import { getAdapter } from '@/lib/data';
import type { StaffRole } from '@/lib/domain/types';

export const dynamic = 'force-dynamic';

const DEMO_ROLES: StaffRole[] = ['owner', 'manager', 'kitchen'];

/**
 * Development-only shortcut that signs in a seeded demo staff account. It is
 * disabled when the local adapter is not in use, when NODE_ENV is production, or
 * when TF_DEMO_AUTH=off. It is never an authentication fallback for pilots.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const requested = (url.searchParams.get('role') ?? 'manager') as StaffRole;
  const rawNext = url.searchParams.get('next');
  const fallbackNext = sanitizeNextPath(rawNext) ?? '/admin';

  if (!(await demoAuthEnabled()) || !DEMO_ROLES.includes(requested)) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(fallbackNext)}`, url.origin), 303);
  }

  const { findAccountByUsername } = await import('@/lib/auth/accounts');
  const account = await findAccountByUsername(requested);
  if (!account || account.accountStatus !== 'active') {
    return NextResponse.redirect(new URL('/login', url.origin), 303);
  }

  const [{ token }, adapter] = await Promise.all([issueSession(account), getAdapter()]);
  const snapshot = await adapter.getSnapshot();
  const redirectTo = resolvePostLoginRedirect({
    role: account.role,
    setupCompleted: snapshot.restaurant.setupCompleted,
    next: rawNext,
  });
  const response = NextResponse.redirect(new URL(redirectTo, url.origin), 303);
  response.headers.append('Set-Cookie', sessionCookie(token));
  return response;
}
