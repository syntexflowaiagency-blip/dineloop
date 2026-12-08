import { NextResponse } from 'next/server';
import { authenticate, normalizeUsername } from '@/lib/auth/accounts';
import { demoAuthEnabled } from '@/lib/auth';
import { issueSession, sessionCookie } from '@/lib/auth/session';
import { DomainError } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request, username: string) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = forwarded || 'local';
  return `${ip}:${username}`;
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

/** Staff sign-in. Passwords are verified against salted scrypt hashes server-side. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { username?: unknown; password?: unknown }
      | null;
    const username = normalizeUsername(body?.username);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!username || !password) {
      throw new DomainError('VALIDATION_ERROR', 'Enter your username and password.', 400);
    }

    const key = clientKey(request, username);
    assertNotRateLimited(key);

    const account = await authenticate(username, password);
    if (!account) {
      recordFailure(key);
      throw new DomainError('INVALID_CREDENTIALS', 'Invalid username or password.', 401);
    }
    attempts.delete(key);

    const { token, session } = await issueSession(account);
    const response = NextResponse.json(
      {
        ok: true,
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
