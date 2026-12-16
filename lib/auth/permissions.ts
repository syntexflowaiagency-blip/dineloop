import { inferDataAdapterMode } from '@/lib/data/configuration';
import type { Mutation } from '@/lib/domain/reducer';
import { DomainError } from '@/lib/domain/rules';
import type { StaffRole } from '@/lib/domain/types';
import { isDemoResetAllowed } from './demo-mode';

/**
 * Permission table for the mutation surface. Authorization is enforced here, at
 * the API/domain boundary, so the UI is never the security control.
 */
export type Permission =
  | 'public'
  | 'staff'
  | 'admin:manage'
  | 'reset';

export const ADMIN_ROLES: StaffRole[] = ['owner', 'manager'];

export function roleHasPermission(role: StaffRole, permission: Permission): boolean {
  if (permission === 'public') return true;
  if (permission === 'reset') return role === 'owner';
  if (permission === 'staff') return true;
  return role === 'owner' || role === 'manager';
}

export function permissionForMutation(mutation: Mutation): Permission | 'server-only' | 'forbidden' {
  switch (mutation.type) {
    // Guest-facing actions. The server pins the actor to the customer role.
    case 'PLACE_ORDER':
    case 'CREATE_ASSISTANCE':
    case 'CREATE_FEEDBACK':
    case 'IDENTIFY_LOYALTY':
    case 'CONFIRM_ORDER_SERVED':
    case 'REPORT_ORDER_NOT_SERVED':
    case 'CONFIRM_ORDER_RECEIVED':
    case 'REPORT_ORDER_NOT_RECEIVED':
    case 'REQUEST_BILL':
    case 'REQUEST_CASH_PAYMENT':
    case 'RECORD_RECOMMENDATION_EVENTS':
      return 'public';

    // Payment settlement is only reachable through the verified payment
    // endpoints (signed webhook / server-verified checkout). It is never a
    // public mutation.
    case 'RECORD_PAYMENT':
      return 'forbidden';

    // Order transitions need a staff session; the domain layer still enforces
    // which role may perform which transition (kitchen vs manager).
    case 'TRANSITION_ORDER':
    case 'MARK_NOTIFICATION_READ':
      return 'staff';

    case 'RESET':
      return 'reset';

    case 'CREATE_PAYMENT_INTENT':
    case 'APPLY_PAYMENT_EVENT':
    case 'CANCEL_PAYMENT_INTENT':
      return 'server-only';

    case 'UPDATE_RESTAURANT_PROFILE':
    case 'UPDATE_BUSINESS_PROFILE':
    case 'UPDATE_BRANDING':
    case 'UPDATE_PAIRINGS':
    case 'IMPORT_MENU':
    case 'SET_TABLE_COUNT':
    case 'SET_DELAY':
    case 'UPSERT_MENU_ITEM':
    case 'DUPLICATE_MENU_ITEM':
    case 'SET_MENU_AVAILABILITY':
    case 'DELETE_MENU_ITEM':
    case 'UPSERT_CATEGORY':
    case 'UPSERT_GROUP':
    case 'UPSERT_TABLE':
    case 'REGENERATE_TABLE_QR_TOKEN':
    case 'DELETE_TABLE':
    case 'CLOSE_SESSION':
    case 'UPDATE_SETTINGS':
    case 'UPSERT_STAFF':
    case 'UPSERT_CUSTOMER':
    case 'REDEEM_LOYALTY_REWARD':
    case 'CONFIRM_CASH_PAYMENT':
    case 'REFUND_PAYMENT':
    case 'REPLY_FEEDBACK':
    case 'FLAG_FEEDBACK':
      return 'admin:manage';

    default:
      return 'admin:manage';
  }
}

export interface AuthorizeMutationContext {
  env?: Record<string, string | undefined>;
  adapterName?: 'local' | 'supabase';
}

/**
 * Rejects unauthenticated or under-privileged mutations and rewrites the actor
 * role from the verified session. Client-supplied role and restaurant ids are
 * discarded before the reducer runs.
 */
export function authorizeMutation<T extends { type: string; role?: unknown; restaurantId?: unknown }>(
  mutation: T,
  session: { role: StaffRole } | null,
  context?: AuthorizeMutationContext,
): T {
  const permission = permissionForMutation(mutation as unknown as Mutation);

  if (permission === 'forbidden') {
    throw new DomainError(
      'PAYMENT_VERIFICATION_REQUIRED',
      'Payment settlement is only available through the verified payment flow.',
      403,
    );
  }
  if (permission === 'server-only') {
    throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Use the verified payment endpoints for this action.', 403);
  }
  if (permission === 'reset') {
    const env = context?.env ?? process.env;
    const adapterName = context?.adapterName ?? inferDataAdapterMode(env);
    if (!isDemoResetAllowed(env, adapterName)) {
      throw new DomainError(
        'FORBIDDEN_DEMO_ACTION',
        'Demo reset is disabled in production and when using Supabase.',
        403,
      );
    }
  }

  const withoutRestaurantId = { ...(mutation as T & { restaurantId?: unknown }) };
  delete withoutRestaurantId.restaurantId;

  if (permission === 'public') {
    return { ...withoutRestaurantId, role: 'customer' } as unknown as T;
  }

  if (!session) {
    throw new DomainError('UNAUTHENTICATED', 'Staff sign-in is required for this action.', 401);
  }
  if (!roleHasPermission(session.role, permission)) {
    throw new DomainError('FORBIDDEN', 'Your staff role cannot perform this action.', 403);
  }

  return { ...withoutRestaurantId, role: session.role } as unknown as T;
}
