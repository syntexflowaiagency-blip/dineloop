import type { StaffRole } from '@/lib/domain/types';

export function sanitizeNextPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

/**
 * Resolves the post-sign-in route based on staff role and venue setup state.
 * - kitchen -> /kitchen (or an explicit /kitchen sub-route)
 * - owner/manager with incomplete setup -> /setup (unless an explicit staff deep-link was requested)
 * - owner/manager with completed setup -> /admin (or an explicit staff deep-link)
 */
export function resolvePostLoginRedirect({
  role,
  setupCompleted,
  next,
}: {
  role: StaffRole;
  setupCompleted: boolean;
  next?: string | null;
}): string {
  const safeNext = sanitizeNextPath(next);

  if (role === 'kitchen') {
    if (safeNext && (safeNext === '/kitchen' || safeNext.startsWith('/kitchen/'))) {
      return safeNext;
    }
    return '/kitchen';
  }

  if (role === 'owner' || role === 'manager') {
    const defaultTarget = setupCompleted ? '/admin' : '/setup';
    if (!safeNext || safeNext === '/' || safeNext === '/demo' || safeNext === '/login') {
      return defaultTarget;
    }
    return safeNext;
  }

  return safeNext ?? '/';
}
