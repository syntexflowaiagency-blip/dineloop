import { NextResponse } from 'next/server';
import { findAccountByUsername } from '@/lib/auth/accounts';
import { demoAuthEnabled } from '@/lib/auth';
import { issueSession, sessionCookie } from '@/lib/auth/session';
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
  const nextParam = url.searchParams.get('next') ?? '/admin';
  const next = nextParam.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/admin';

  if (!(await demoAuthEnabled()) || !DEMO_ROLES.includes(requested)) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url.origin), 303);
  }

  const account = await findAccountByUsername(requested);
  if (!account || account.accountStatus !== 'active') {
    return NextResponse.redirect(new URL('/login', url.origin), 303);
  }

  const { token } = await issueSession(account);
  const response = NextResponse.redirect(new URL(next, url.origin), 303);
  response.headers.append('Set-Cookie', sessionCookie(token));
  return response;
}
