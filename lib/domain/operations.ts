import { makeId } from '@/lib/utils';
import { isActiveOrder } from './rules';
import type {
  LoyaltyActivity,
  LoyaltyReward,
  NotificationEventType,
  NotificationPriority,
  NotificationRecord,
  Role,
  Snapshot,
} from './types';

export interface NotificationInput {
  event: NotificationEventType;
  title: string;
  body: string;
  roles: Role[];
  priority?: NotificationPriority;
  tableId?: string | null;
  orderId?: string | null;
  requestId?: string | null;
  /** Stable key prevents duplicate delivery for the same state change. */
  dedupeKey?: string;
}

const EVENT_PRIORITY: Record<NotificationEventType, NotificationPriority> = {
  order_new: 'high',
  order_ready: 'high',
  order_served: 'normal',
  order_received: 'normal',
  assistance_request: 'high',
  water_request: 'normal',
  bill_request: 'normal',
  payment_success: 'normal',
  payment_pending: 'normal',
  payment_failure: 'high',
  order_delay: 'urgent',
  session_force_closed: 'urgent',
  feedback_new: 'low',
};

/** Appends a notification to the shared snapshot. Callers must pass a dedupeKey for repeatable events. */
export function emitNotification(snapshot: Snapshot, input: NotificationInput): NotificationRecord | null {
  const dedupeKey = input.dedupeKey;
  if (dedupeKey && snapshot.notifications.some((entry) => entry.id === dedupeKey)) return null;
  const record: NotificationRecord = {
    id: dedupeKey ?? makeId('notify'),
    restaurantId: snapshot.restaurant.id,
    event: input.event,
    priority: input.priority ?? EVENT_PRIORITY[input.event],
    title: input.title,
    body: input.body,
    roles: input.roles,
    tableId: input.tableId ?? null,
    orderId: input.orderId ?? null,
    requestId: input.requestId ?? null,
    readBy: [],
    createdAt: new Date().toISOString(),
  };
  snapshot.notifications.unshift(record);
  return record;
}

export function notificationHref(notification: NotificationRecord) {
  if (notification.event === 'feedback_new') return '/admin/feedback';
  if (notification.requestId) return '/admin#requests';
  if (notification.orderId) return `/admin/orders?order=${notification.orderId}`;
  if (notification.tableId) return '/admin/tables';
  return '/admin';
}

export function loyaltyIdentity(input: { customerId?: string | null; guestToken?: string }) {
  return {
    customerId: input.customerId ?? null,
    guestToken: (input.guestToken ?? '').trim(),
  };
}

/** Total validated visits for a customer record or an anonymous guest token. */
export function loyaltyVisitCount(
  snapshot: Snapshot,
  identity: { customerId?: string | null; guestToken?: string },
): number {
  const customer = identity.customerId
    ? snapshot.customers.find((entry) => entry.id === identity.customerId)
    : identity.guestToken
      ? snapshot.customers.find((entry) => entry.guestToken === identity.guestToken)
      : null;
  const recorded = snapshot.loyaltyActivity
    .filter((entry) => entry.type === 'visit')
    .filter((entry) =>
      customer
        ? entry.customerId === customer.id || (Boolean(identity.guestToken) && entry.guestToken === identity.guestToken)
        : Boolean(identity.guestToken) && entry.guestToken === identity.guestToken,
    )
    .reduce((max, entry) => Math.max(max, entry.visitsAfter), 0);
  return Math.max(customer?.visits ?? 0, recorded);
}

export function loyaltyRedemptionCount(
  snapshot: Snapshot,
  identity: { customerId?: string | null; guestToken?: string },
): number {
  const customer = identity.customerId
    ? snapshot.customers.find((entry) => entry.id === identity.customerId)
    : identity.guestToken
      ? snapshot.customers.find((entry) => entry.guestToken === identity.guestToken)
      : null;
  return snapshot.loyaltyActivity.filter(
    (entry) =>
      entry.type === 'redemption' &&
      (customer
        ? entry.customerId === customer.id || (Boolean(identity.guestToken) && entry.guestToken === identity.guestToken)
        : Boolean(identity.guestToken) && entry.guestToken === identity.guestToken),
  ).length;
}

/** Rewards belonging to a customer or anonymous guest token. */
export function loyaltyRewardsFor(
  snapshot: Snapshot,
  identity: { customerId?: string | null; guestToken?: string },
): LoyaltyReward[] {
  return snapshot.loyaltyRewards.filter((reward) => {
    if (identity.customerId && reward.customerId === identity.customerId) return true;
    if (identity.guestToken && reward.guestToken === identity.guestToken) return true;
    return false;
  });
}

export function activeLoyaltyRewards(
  snapshot: Snapshot,
  identity: { customerId?: string | null; guestToken?: string },
): LoyaltyReward[] {
  return loyaltyRewardsFor(snapshot, identity).filter((reward) => reward.status === 'active');
}

const REWARD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRewardCode(snapshot: Snapshot) {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    let code = '';
    for (let index = 0; index < 6; index += 1) {
      code += REWARD_ALPHABET[Math.floor(Math.random() * REWARD_ALPHABET.length)];
    }
    const candidate = `LF-${code}`;
    if (!snapshot.loyaltyRewards.some((reward) => reward.code === candidate)) return candidate;
  }
  return `LF-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

/**
 * Marks active rewards past their expiry date as expired. Called on every
 * snapshot read so an unspent code can never be redeemed late.
 */
export function applyRewardExpiry(snapshot: Snapshot, now = Date.now()): boolean {
  let changed = false;
  for (const reward of snapshot.loyaltyRewards) {
    if (reward.status !== 'active') continue;
    if (new Date(reward.expiresAt).getTime() <= now) {
      reward.status = 'expired';
      changed = true;
    }
  }
  return changed;
}

/**
 * Records a validated visit when an order is closed. The session id is the
 * deduplication key: several orders at one table count as one visit.
 * Identification is optional; a guest token may be supplied by the browser.
 */
export function recordLoyaltyVisit(
  snapshot: Snapshot,
  input: { sessionId: string | null; orderId: string; customerId?: string | null; guestToken?: string },
): LoyaltyActivity | null {
  const settings = snapshot.restaurant.settings.loyalty;
  if (!settings.enabled || settings.qualifyingEvent !== 'order_closed') return null;
  const eventKey = input.sessionId ? `visit:${input.sessionId}` : `visit:order:${input.orderId}`;
  if (snapshot.loyaltyActivity.some((entry) => entry.eventKey === eventKey)) return null;

  const guestToken = (input.guestToken ?? '').trim();
  const customer = input.customerId
    ? snapshot.customers.find((entry) => entry.id === input.customerId && entry.restaurantId === snapshot.restaurant.id)
    : guestToken
      ? snapshot.customers.find((entry) => entry.guestToken === guestToken && entry.restaurantId === snapshot.restaurant.id)
      : null;
  if (input.customerId && !customer) return null;

  const identity = { customerId: customer?.id ?? null, guestToken };
  const priorVisits = loyaltyVisitCount(snapshot, identity);
  const visitsAfter = priorVisits + 1;
  if (customer) {
    customer.visits = visitsAfter;
    customer.lastVisit = new Date().toISOString();
  }

  const now = new Date();
  const activity: LoyaltyActivity = {
    id: makeId('loyalty'),
    restaurantId: snapshot.restaurant.id,
    customerId: customer?.id ?? null,
    guestToken,
    sessionId: input.sessionId,
    orderId: input.orderId,
    type: 'visit',
    eventKey,
    visitsAfter,
    rewardDescription: settings.rewardDescription,
    note: '',
    createdAt: now.toISOString(),
  };
  snapshot.loyaltyActivity.unshift(activity);

  // Instant reward: as soon as a qualifying visit reaches the stamp threshold,
  // issue a single-use code. It is never issued before payment/visit completion.
  const threshold = Math.max(2, settings.eligibleVisits);
  if (visitsAfter > 0 && visitsAfter % threshold === 0) {
    const expiryDays = Math.max(1, settings.rewardExpiryDays ?? 14);
    const expiresAt = new Date(now.getTime() + expiryDays * 24 * 60 * 60 * 1000);
    const reward: LoyaltyReward = {
      id: makeId('reward'),
      restaurantId: snapshot.restaurant.id,
      customerId: customer?.id ?? null,
      guestToken,
      sourceActivityId: activity.id,
      code: makeRewardCode(snapshot),
      description: settings.rewardDescription,
      status: 'active',
      issuedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      redeemedAt: null,
      redeemedBy: null,
      note: '',
    };
    snapshot.loyaltyRewards.unshift(reward);
    const earned: LoyaltyActivity = {
      id: makeId('loyalty'),
      restaurantId: snapshot.restaurant.id,
      customerId: customer?.id ?? null,
      guestToken,
      sessionId: input.sessionId,
      orderId: input.orderId,
      type: 'reward_earned',
      eventKey: `reward:${reward.id}`,
      visitsAfter,
      rewardDescription: settings.rewardDescription,
      note: `Reward code ${reward.code}`,
      rewardId: reward.id,
      createdAt: now.toISOString(),
    };
    snapshot.loyaltyActivity.unshift(earned);
    emitNotification(snapshot, {
      event: 'order_received',
      title: `Loyalty reward earned`,
      body: `A reward (${reward.code}) was issued. It expires in ${expiryDays} day${expiryDays === 1 ? '' : 's'}.`,
      priority: 'low',
      roles: ['owner', 'manager'],
      orderId: input.orderId,
      dedupeKey: `loyalty-reward:${reward.id}`,
    });
  }
  return activity;
}

/**
 * Time-based automations. Delays never change order status; they only set the
 * flag and notify the right staff. Assistance escalation is likewise visual.
 */
export function applyAutomations(snapshot: Snapshot, now = Date.now()): boolean {
  const settings = snapshot.restaurant.settings.operations;
  let changed = applyRewardExpiry(snapshot, now);

  if (settings.delayDetectionEnabled) {
    for (const order of snapshot.orders) {
      if (!isActiveOrder(order) || ['cancelled', 'closed'].includes(order.status)) continue;
      const deadline = new Date(order.createdAt).getTime() +
        (order.estimatedMinutes + Math.max(0, settings.delayGraceMinutes)) * 60_000;
      const shouldDelay = now > deadline;
      if (shouldDelay && !order.delayed) {
        order.delayed = true;
        changed = true;
        const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
        const label = table
          ? `Table ${table.label}`
          : order.fulfilmentMode === 'pickup'
            ? `Pickup ${order.pickupCode ?? `#${order.orderNumber}`}`
            : `Counter ${order.pickupCode ?? `#${order.orderNumber}`}`;
        emitNotification(snapshot, {
          event: 'order_delay',
          title: `Order #${order.orderNumber} is delayed`,
          body: `${label} has passed its ${order.estimatedMinutes} min estimate plus grace period.`,
          roles: ['owner', 'manager', 'kitchen'],
          tableId: order.tableId,
          orderId: order.id,
          dedupeKey: `delay:${order.id}`,
        });
      }
    }
  }

  for (const request of snapshot.assistance) {
    if (request.status === 'resolved' || request.escalatedAt) continue;
    const threshold = new Date(request.createdAt).getTime() + Math.max(1, settings.assistanceResponseThresholdMinutes) * 60_000;
    if (now > threshold) {
      request.escalatedAt = new Date(now).toISOString();
      changed = true;
      const table = snapshot.tables.find((entry) => entry.id === request.tableId);
      emitNotification(snapshot, {
        event: request.requestType === 'water' ? 'water_request' : request.requestType === 'bill' ? 'bill_request' : 'assistance_request',
        title: `Unanswered ${request.requestType === 'waiter' ? 'staff' : request.requestType} request`,
        body: `Table ${table?.label ?? '—'} has been waiting over ${settings.assistanceResponseThresholdMinutes} minutes.`,
        roles: ['owner', 'manager'],
        tableId: request.tableId,
        orderId: request.orderId,
        requestId: request.id,
        dedupeKey: `escalate:${request.id}`,
      });
    }
  }

  return changed;
}
