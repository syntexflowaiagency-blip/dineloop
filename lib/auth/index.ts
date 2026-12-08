import { getAdapter } from '@/lib/data';
import { DomainError } from '@/lib/domain/rules';
import type { StaffRole } from '@/lib/domain/types';
import { findAccountById } from './accounts';
import { resolveSession, type StaffSession } from './session';

export type { StaffSession } from './session';

/** Resolves the verified staff session for a request, or null for guests. */
export async function getStaffSession(request: Request): Promise<StaffSession | null> {
  try {
    return await resolveSession(request, findAccountById);
  } catch (error) {
    if (error instanceof DomainError) throw error;
    console.warn('[tableflow] session resolution failed', error);
    return null;
  }
}

/** Throws 401 when signed out and 403 when the staff role is not allowed. */
export async function requireStaff(request: Request, allow?: StaffRole[]): Promise<StaffSession> {
  const session = await getStaffSession(request);
  if (!session) {
    throw new DomainError('UNAUTHENTICATED', 'Staff sign-in is required for this resource.', 401);
  }
  if (allow && !allow.includes(session.role)) {
    throw new DomainError('FORBIDDEN', 'Your staff role cannot access this resource.', 403);
  }
  return session;
}

/** Demo-only convenience login, available strictly on the local adapter in development. */
export async function demoAuthEnabled(): Promise<boolean> {
  if (process.env.NODE_ENV === 'production') return false;
  if (process.env.TF_DEMO_AUTH === 'off') return false;
  try {
    const adapter = await getAdapter();
    return adapter.name === 'local';
  } catch {
    return false;
  }
}
