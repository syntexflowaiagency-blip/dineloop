import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '@/lib/domain/rules';
import type { StaffRole } from '@/lib/domain/types';
import { createSessionRecord, findActiveSession, revokeSession } from './session-store';
import type { StaffAccount } from './accounts';

export const SESSION_COOKIE = 'tf_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface SessionTokenPayload {
  v: 1;
  sid: string;
  staffId: string;
  iat: number;
  exp: number;
}

export interface StaffSession {
  sid: string;
  staffId: string;
  name: string;
  role: StaffRole;
  restaurantId: string;
  expiresAt: string;
}

/**
 * Server-only signing secret. In production the app refuses to create or read
 * sessions without it instead of falling back to a known value.
 */
function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET ?? '';
  if (secret.length >= 16) return secret;
  if (process.env.NODE_ENV !== 'production') {
    return 'tableflow-development-session-secret-do-not-use-in-production';
  }
  throw new DomainError('AUTH_CONFIG', 'SESSION_SECRET is not configured on the server.', 503);
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('base64url');
}

function encode(payload: SessionTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function createSessionToken(payload: SessionTokenPayload): string {
  const body = encode(payload);
  return `${body}.${sign(body)}`;
}

/** Verifies signature and expiry only; session registry checks happen in `readSessionToken`. */
export function decodeSessionToken(token: string): SessionTokenPayload | null {
  const [body, signature] = (token ?? '').split('.');
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (payload?.v !== 1 || typeof payload.sid !== 'string' || typeof payload.staffId !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function issueSession(account: StaffAccount): Promise<{ token: string; session: StaffSession }> {
  const record = await createSessionRecord(account.id, SESSION_TTL_SECONDS);
  const now = Math.floor(Date.now() / 1000);
  const token = createSessionToken({
    v: 1,
    sid: record.sid,
    staffId: account.id,
    iat: now,
    exp: Math.floor(new Date(record.expiresAt).getTime() / 1000),
  });
  return {
    token,
    session: {
      sid: record.sid,
      staffId: account.id,
      name: account.name,
      role: account.role,
      restaurantId: account.restaurantId,
      expiresAt: record.expiresAt,
    },
  };
}

export async function revokeSessionToken(token: string | null): Promise<void> {
  if (!token) return;
  const [body] = token.split('.');
  if (!body) return;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (payload?.sid) await revokeSession(payload.sid);
  } catch {
    // A malformed token has nothing to revoke.
  }
}

export function readCookieFromHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.split('=');
    if (rawKey.trim() !== name) continue;
    const value = rest.join('=').trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

export function requestCookie(request: Request, name: string): string | null {
  return readCookieFromHeader(request.headers.get('cookie'), name);
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearedSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

/**
 * Resolves the current staff session. The role and restaurant identity come
 * from the server-side staff record on every request, never from the token or
 * the request body.
 */
export async function resolveSession(
  request: Request,
  lookup: (staffId: string) => Promise<StaffAccount | null>,
): Promise<StaffSession | null> {
  const token = requestCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const payload = decodeSessionToken(token);
  if (!payload) return null;
  const record = await findActiveSession(payload.sid);
  if (!record || record.staffId !== payload.staffId) return null;
  const account = await lookup(payload.staffId);
  if (!account || account.accountStatus !== 'active') return null;
  return {
    sid: record.sid,
    staffId: account.id,
    name: account.name,
    role: account.role,
    restaurantId: account.restaurantId,
    expiresAt: record.expiresAt,
  };
}
