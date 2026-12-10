import type { Snapshot } from '@/lib/domain/types';
import { DomainError } from '@/lib/domain/rules';

/**
 * Customer/guest data boundary.
 *
 * The full restaurant snapshot is a staff view. Guests receive only:
 *  - public menu and table metadata
 *  - orders for the table they presented (`?table=`) plus their own guest token
 *  - the payments / payment intents attached to those orders
 *  - their own loyalty activity and customer record (no phone, no consent)
 *
 * Never included for guests: other customers (phone, consent, spend), staff
 * records, notifications, payment event ledgers, Wi-Fi passwords, or QR tokens.
 */
export interface CustomerScope {
  tableNumbers: number[];
  guestToken: string;
}

const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,120}$/;

export function sanitizeGuestToken(value: unknown): string {
  return typeof value === 'string' && GUEST_TOKEN_PATTERN.test(value.trim()) ? value.trim() : '';
}

export function customerScopeFromRequest(request: Request): CustomerScope {
  let tableNumbers: number[] = [];
  try {
    const url = new URL(request.url);
    tableNumbers = (url.searchParams.get('table') ?? '')
      .split(',')
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
      .slice(0, 20);
  } catch {
    tableNumbers = [];
  }
  return {
    tableNumbers,
    guestToken: sanitizeGuestToken(request.headers.get('x-guest-token')),
  };
}

export function customerScopeFromMutation(mutation: {
  tableNumber?: unknown;
  tableId?: unknown;
  orderId?: unknown;
  guestToken?: unknown;
}): CustomerScope {
  const tableNumber = Number(mutation.tableNumber);
  return {
    tableNumbers: Number.isInteger(tableNumber) && tableNumber > 0 ? [tableNumber] : [],
    guestToken: sanitizeGuestToken(mutation.guestToken),
  };
}

/**
 * Scope for a guest mutation response. The table is resolved from the payload
 * (table number, table id, or the order an action refers to) so the guest sees
 * only the data their own action touched.
 */
export function customerScopeForGuest(
  mutation: { tableNumber?: unknown; tableId?: unknown; orderId?: unknown; sessionId?: unknown; guestToken?: unknown },
  snapshot: Snapshot,
): CustomerScope {
  const scope = customerScopeFromMutation(mutation);
  if (scope.tableNumbers.length > 0) return scope;

  let tableId: string | null = null;
  if (typeof mutation.tableId === 'string') tableId = mutation.tableId;
  if (!tableId && typeof mutation.orderId === 'string') {
    tableId = snapshot.orders.find((order) => order.id === mutation.orderId)?.tableId ?? null;
  }
  if (!tableId && typeof mutation.sessionId === 'string') {
    tableId = snapshot.sessions.find((session) => session.id === mutation.sessionId)?.tableId ?? null;
  }
  if (tableId) {
    const table = snapshot.tables.find((entry) => entry.id === tableId);
    if (table) scope.tableNumbers = [table.tableNumber];
  }
  return scope;
}

function publicOrder<T extends { guestToken?: string; customerPhone?: string }>(order: T) {
  const rest = { ...order };
  delete rest.guestToken;
  delete rest.customerPhone;
  return rest as T;
}

const ORDER_BOUND_GUEST_MUTATIONS = new Set([
  'CONFIRM_ORDER_SERVED',
  'REPORT_ORDER_NOT_SERVED',
  'CONFIRM_ORDER_RECEIVED',
  'REPORT_ORDER_NOT_RECEIVED',
  'CREATE_FEEDBACK',
  'REQUEST_CASH_PAYMENT',
]);

const SESSION_BOUND_GUEST_MUTATIONS = new Set(['REQUEST_BILL', 'REQUEST_CASH_PAYMENT']);

/**
 * IDOR guard for public (guest) mutations. An order/session that carries a
 * guest token can only be acted on by that browser token. Legacy rows with no
 * guest token stay accessible so demo data keeps working, but anything created
 * by a token-bearing guest is bound to it.
 */
export function assertGuestMutationScope(
  mutation: { type: string; orderId?: unknown; sessionId?: unknown },
  snapshot: Snapshot,
  presentedToken: unknown,
) {
  const guestToken = sanitizeGuestToken(presentedToken);
  const orderId = typeof mutation.orderId === 'string' ? mutation.orderId : '';
  const sessionId = typeof mutation.sessionId === 'string' ? mutation.sessionId : '';

  if (ORDER_BOUND_GUEST_MUTATIONS.has(mutation.type) && orderId) {
    const order = snapshot.orders.find((entry) => entry.id === orderId);
    if (order?.guestToken && order.guestToken !== guestToken) {
      throw new DomainError('NOT_FOUND', 'Order not found.', 404);
    }
    return;
  }

  if (SESSION_BOUND_GUEST_MUTATIONS.has(mutation.type) && sessionId) {
    const session = snapshot.sessions.find((entry) => entry.id === sessionId);
    if (!session) return;
    const boundTokens = new Set(
      snapshot.orders
        .filter((order) => order.sessionId === session.id && Boolean(order.guestToken))
        .map((order) => order.guestToken as string),
    );
    if (boundTokens.size > 0 && !boundTokens.has(guestToken)) {
      throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
    }
  }
}

/**
 * Prevents cross-guest IDOR when a mismatched guest token probes session/order
 * billing or payment endpoints while preserving table-shared and test-client calls.
 */
export function assertGuestPaymentTargetScope(
  target: { sessionId?: string | null; orderId?: string | null; intentId?: string | null },
  snapshot: Snapshot,
  presentedToken: unknown,
) {
  const guestToken = sanitizeGuestToken(presentedToken);
  if (!guestToken) return;

  if (target.intentId) {
    const intent = snapshot.paymentIntents.find((entry) => entry.id === target.intentId);
    if (!intent) return;
    const bound = new Set(
      snapshot.orders
        .filter((order) => intent.orderIds.includes(order.id) && Boolean(order.guestToken))
        .map((order) => order.guestToken as string),
    );
    if (bound.size > 0 && !bound.has(guestToken)) {
      throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
    }
    return;
  }

  if (target.sessionId) {
    const bound = new Set(
      snapshot.orders
        .filter((order) => order.sessionId === target.sessionId && Boolean(order.guestToken))
        .map((order) => order.guestToken as string),
    );
    if (bound.size > 0 && !bound.has(guestToken)) {
      throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
    }
    return;
  }

  if (target.orderId) {
    const order = snapshot.orders.find((entry) => entry.id === target.orderId);
    if (order?.guestToken && order.guestToken !== guestToken) {
      throw new DomainError('NOT_FOUND', 'Order not found.', 404);
    }
  }
}

export function sanitizeSnapshotForViewer(snapshot: Snapshot, scope: CustomerScope): Snapshot {
  const tables = snapshot.tables
    .filter((table) => table.active && scope.tableNumbers.includes(table.tableNumber))
    .map((table) => ({
      id: table.id,
      restaurantId: snapshot.restaurant.id,
      tableNumber: table.tableNumber,
      label: table.label,
      qrCode: '',
      active: table.active,
    }));

  const tableIds = new Set(tables.map((table) => table.id));
  const tokenSessionIds = new Set(
    scope.guestToken
      ? snapshot.orders
          .filter((order) => order.guestToken === scope.guestToken && Boolean(order.sessionId))
          .map((order) => order.sessionId as string)
      : [],
  );
  // Only expose open sessions for bare `?table=N` QR scans so subsequent diners
  // never inherit previous closed diners' orders or loyalty codes.
  const sessions = snapshot.sessions.filter(
    (session) =>
      (tableIds.has(session.tableId) && session.status === 'open') ||
      tokenSessionIds.has(session.id),
  );
  const sessionIds = new Set(sessions.map((session) => session.id));

  const orders = snapshot.orders
    .filter(
      (order) =>
        (Boolean(order.sessionId) && sessionIds.has(order.sessionId as string)) ||
        Boolean(scope.guestToken && order.guestToken === scope.guestToken),
    )
    .map(publicOrder);

  const orderIds = new Set(orders.map((order) => order.id));
  for (const order of orders) {
    if (order.sessionId) sessionIds.add(order.sessionId);
  }

  const payments = snapshot.payments
    .filter(
      (payment) =>
        orderIds.has(payment.orderId) || Boolean(payment.sessionId && sessionIds.has(payment.sessionId)),
    )
    .map((payment) => ({
      id: payment.id,
      restaurantId: snapshot.restaurant.id,
      orderId: payment.orderId,
      method: payment.method,
      amountPaise: payment.amountPaise,
      tipPaise: payment.tipPaise,
      status: payment.status,
      transactionReference: payment.receiptNumber ?? '',
      createdAt: payment.createdAt,
      confirmedAt: payment.confirmedAt,
      sessionId: payment.sessionId,
      receiptNumber: payment.receiptNumber,
    }));

  const paymentIntents = snapshot.paymentIntents
    .filter(
      (intent) =>
        (Boolean(intent.sessionId) && sessionIds.has(intent.sessionId as string)) ||
        intent.orderIds.some((id) => orderIds.has(id)),
    )
    .map((intent) => ({
      id: intent.id,
      restaurantId: snapshot.restaurant.id,
      sessionId: intent.sessionId,
      orderId: intent.orderId ?? null,
      orderIds: intent.orderIds,
      amountPaise: intent.amountPaise,
      tipPaise: intent.tipPaise,
      gateway: intent.gateway,
      gatewayOrderId: intent.gatewayOrderId,
      status: intent.status,
      attempts: intent.attempts,
      createdAt: intent.createdAt,
      updatedAt: intent.updatedAt,
      confirmedAt: intent.confirmedAt,
      failureReason: intent.failureReason,
      receiptNumber: intent.receiptNumber,
      processedEventIds: [],
      checkoutKeyId: intent.checkoutKeyId,
    }));

  const loyaltyActivity = snapshot.loyaltyActivity.filter(
    (activity) =>
      (Boolean(activity.sessionId) && sessionIds.has(activity.sessionId as string)) ||
      orderIds.has(activity.orderId) ||
      Boolean(scope.guestToken && activity.guestToken === scope.guestToken),
  );

  const visibleActivityIds = new Set(loyaltyActivity.map((activity) => activity.id));
  const loyaltyRewards = snapshot.loyaltyRewards.filter(
    (reward) =>
      Boolean(scope.guestToken && reward.guestToken === scope.guestToken) ||
      visibleActivityIds.has(reward.sourceActivityId),
  );

  const customers = scope.guestToken
    ? snapshot.customers
        .filter((customer) => customer.guestToken === scope.guestToken)
        .map((customer) => ({
          id: customer.id,
          restaurantId: snapshot.restaurant.id,
          name: customer.name,
          phone: '',
          guestToken: customer.guestToken ?? '',
          consentStatus: 'none' as const,
          loyaltyPoints: customer.loyaltyPoints,
          visits: customer.visits,
          lastVisit: customer.lastVisit,
          createdAt: customer.createdAt,
        }))
    : [];

  return {
    version: snapshot.version,
    adapter: snapshot.adapter,
    generatedAt: snapshot.generatedAt,
    restaurant: {
      ...snapshot.restaurant,
      settings: {
        ...snapshot.restaurant.settings,
        wifi: {
          ...snapshot.restaurant.settings.wifi,
          password: '',
        },
      },
    },
    tables,
    sessions,
    categories: snapshot.categories.filter((category) => category.active),
    menuItems: snapshot.menuItems.filter((item) => item.restaurantId === snapshot.restaurant.id),
    groups: snapshot.groups,
    orders,
    payments,
    paymentIntents,
    notifications: [],
    loyaltyActivity,
    loyaltyRewards,
    pairings: snapshot.pairings ?? [],
    recommendationEvents: [],
    feedback: snapshot.feedback.filter((entry) => orderIds.has(entry.orderId)),
    assistance: snapshot.assistance.filter((request) => tableIds.has(request.tableId)),
    customers,
    staff: [],
  };
}
