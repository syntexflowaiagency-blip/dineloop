import { NextResponse } from 'next/server';
import { getStaffSession } from '@/lib/auth';
import { clearedSessionCookie, requestCookie, revokeSessionToken, SESSION_COOKIE } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

/** Ends the server-side session record and clears the cookie. */
export async function POST(request: Request) {
  try {
    const session = await getStaffSession(request);
    const token = requestCookie(request, SESSION_COOKIE);
    await revokeSessionToken(token);
    const response = NextResponse.json(
      { ok: true, signedOut: Boolean(session) || Boolean(token) },
      { headers: { 'Cache-Control': 'no-store' } },
    );
    response.headers.append('Set-Cookie', clearedSessionCookie());
    return response;
  } catch {
    const response = NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
    response.headers.append('Set-Cookie', clearedSessionCookie());
    return response;
  }
}
