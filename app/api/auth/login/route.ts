import { NextResponse } from 'next/server';
import { demoAuthEnabled, issueStaffSession } from '@/lib/auth';
import { getAdapter } from '@/lib/data';
import { resolvePostLoginRedirect } from '@/lib/auth/redirect';
import { authenticateSupabaseStaff, consumeSupabaseLoginAttempt, hashLoginRateLimitKey } from '@/lib/auth/supabase-provider';
import { sessionCookie, type StaffPrincipal } from '@/lib/auth/session';
import { normalizeUsername } from '@/lib/auth/username';
import { DomainError } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, { count: number; resetAt: number }>();

function clientIp(request: Request) {
  return (
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

function clientKey(request: Request, username: string) {
  return `${clientIp(request)}:${username}`;
}

function assertNotRateLimited(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) return;
  if (entry.count >= MAX_ATTEMPTS) {
    throw new DomainError('TOO_MANY_ATTEMPTS', 'Too many sign-in attempts. Try again later.', 429);
  }
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  entry.count += 1;
}

/** Local uses scrypt credentials; Supabase mode verifies staff identity through Supabase Auth. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { username?: unknown; password?: unknown; next?: unknown }
      | null;
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!username || !password) {
      throw new DomainError('VALIDATION_ERROR', 'Enter your username and password.', 400);
    }

    const adapter = await getAdapter();
    const key = clientKey(request, username);
    let account: StaffPrincipal | null;
    if (adapter.name === 'supabase') {
      if (!username.includes('@')) {
        throw new DomainError('VALIDATION_ERROR', 'Enter your staff email address.', 400);
      }
      const keyHash = hashLoginRateLimitKey(clientIp(request), username);
      if (!(await consumeSupabaseLoginAttempt(keyHash))) {
        throw new DomainError('TOO_MANY_ATTEMPTS', 'Too many sign-in attempts. Try again later.', 429);
      }
      account = await authenticateSupabaseStaff(username, password);
    } else {
      assertNotRateLimited(key);
      // File-backed credentials are local-development only; load them lazily
      // so the Cloudflare Worker never initialises the JSON account store.
      const { authenticate } = await import('@/lib/auth/accounts');
      account = await authenticate(username, password);
    }
    if (!account) {
      if (adapter.name === 'local') recordFailure(key);
      throw new DomainError('INVALID_CREDENTIALS', 'Invalid username or password.', 401);
    }
    if (adapter.name === 'local') attempts.delete(key);

    const [{ token, session }, snapshot] = await Promise.all([
      issueStaffSession(account),
      adapter.getSnapshot(),
    ]);
    const redirectTo = resolvePostLoginRedirect({
      role: session.role,
      setupCompleted: snapshot.restaurant.setupCompleted,
      next: typeof body?.next === 'string' ? body.next : null,
    });
    const response = NextResponse.json(
      {
        ok: true,
        redirectTo,
        session: {
          name: session.name,
          role: session.role,
          restaurantId: session.restaurantId,
          expiresAt: session.expiresAt,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.headers.append('Set-Cookie', sessionCookie(token));
    return response;
  } catch (error) {
    const response = errorResponse(error);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}

export async function GET() {
  const demoMode = await demoAuthEnabled();
  return NextResponse.json(
    { ok: false, message: 'Use POST with username and password.', demoMode },
    { status: 405, headers: { 'Cache-Control': 'no-store', Allow: 'POST' } },
  );
}
