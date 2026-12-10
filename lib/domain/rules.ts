import type {
  BusinessType,
  CartLine,
  CartPricing,
  CustomizationGroup,
  FulfilmentMode,
  MenuItem,
  Order,
  OrderStatus,
  PaymentStatus,
  RequestStatus,
  Restaurant,
  Role,
  Snapshot,
  TableDerivedStatus,
} from './types';

export class DomainError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const MAX_QUANTITY_PER_ITEM = 10;

/**
 * Multi-business foundation. One shared domain serves restaurants, cafés and
 * bakeries; only the enabled fulfilment modes change. The restaurant table flow
 * remains the primary, fully exercised path.
 */
export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  restaurant: 'Restaurant',
  cafe: 'Café',
  bakery: 'Bakery',
};

export const FULFILMENT_LABELS: Record<FulfilmentMode, string> = {
  table: 'Table service',
  counter: 'Counter service',
  pickup: 'Pickup / preorder',
};

export const ALLOWED_FULFILMENT_MODES: Record<BusinessType, FulfilmentMode[]> = {
  restaurant: ['table', 'counter'],
  cafe: ['table', 'counter', 'pickup'],
  bakery: ['counter', 'pickup'],
};

export const DEFAULT_FULFILMENT_MODES: Record<BusinessType, FulfilmentMode[]> = {
  restaurant: ['table'],
  cafe: ['counter'],
  bakery: ['pickup'],
};

export function allowedFulfilmentModes(type: BusinessType): FulfilmentMode[] {
  return ALLOWED_FULFILMENT_MODES[type] ?? DEFAULT_FULFILMENT_MODES.restaurant;
}

/** Canonical, de-duplicated mode list for a business type. */
export function normalizeFulfilmentModes(type: BusinessType, modes: unknown): FulfilmentMode[] {
  const allowed = allowedFulfilmentModes(type);
  const requested = Array.isArray(modes) ? modes : [];
  const chosen = allowed.filter((mode) => requested.includes(mode));
  return chosen.length > 0 ? chosen : [...DEFAULT_FULFILMENT_MODES[type]];
}

/** Enforces the per-dish cap on the server; the UI mirrors this limit for early feedback. */
export function assertQuantityLimit(lines: CartLine[]) {
  const totals = new Map<string, number>();
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new DomainError('VALIDATION_ERROR', 'Each item needs a quantity of at least 1.');
    }
    totals.set(line.menuItemId, (totals.get(line.menuItemId) ?? 0) + line.quantity);
  }
  for (const quantity of totals.values()) {
    if (quantity > MAX_QUANTITY_PER_ITEM) {
      throw new DomainError(
        'VALIDATION_ERROR',
        `You can order up to ${MAX_QUANTITY_PER_ITEM} of any one item. Please reduce the quantity.`,
      );
    }
  }
}

export const ORDER_FLOW: Record<OrderStatus, OrderStatus | null> = {
  new: 'preparing',
  preparing: 'ready',
  ready: 'served',
  served: 'received',
  received: 'closed',
  closed: null,
  cancelled: null,
};

export const ORDER_LABELS: Record<OrderStatus, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  received: 'Received',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Unpaid',
  cash_pending: 'Cash pending',
  pending: 'Pending',
  paid: 'Paid',
  failed: 'Failed',
  refunded: 'Refunded',
};

export const REQUEST_LABELS: Record<RequestStatus, string> = {
  pending: 'Pending',
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
};

export function statusPillClass(status: OrderStatus | PaymentStatus | RequestStatus) {
  const map: Record<string, string> = {
    new: 'bg-amber/25 text-[#7a551c] border-amber/50',
    preparing: 'bg-sage text-forest border-sage',
    ready: 'bg-success/10 text-success border-success/25',
    served: 'bg-forest/10 text-forest border-forest/20',
    received: 'bg-forest/15 text-forest border-forest/30',
    closed: 'bg-[#eceae3] text-muted border-line',
    cancelled: 'bg-terracotta/10 text-terracotta border-terracotta/30',
    unpaid: 'bg-[#eceae3] text-muted border-line',
    cash_pending: 'bg-amber/25 text-[#7a551c] border-amber/50',
    pending: 'bg-amber/25 text-[#7a551c] border-amber/50',
    paid: 'bg-success/10 text-success border-success/25',
    failed: 'bg-terracotta/10 text-terracotta border-terracotta/30',
    refunded: 'bg-sage text-forest border-sage',
    acknowledged: 'bg-sage text-forest border-sage',
    resolved: 'bg-success/10 text-success border-success/25',
  };
  return map[status] ?? 'bg-[#eceae3] text-muted border-line';
}

export type DomainAction =
  | 'order:create'
  | 'order:payment'
  | 'order:feedback'
  | 'order:receive'
  | 'assistance:create'
  | 'assistance:resolve'
  | 'order:start'
  | 'order:ready'
  | 'order:serve'
  | 'order:close'
  | 'order:cancel'
  | 'loyalty:identify'
  | 'admin:view'
  | 'admin:manage';

export function can(role: Role, action: DomainAction) {
  if (role === 'owner') return true;
  if (role === 'manager') {
    return [
      'assistance:create',
      'assistance:resolve',
      'order:serve',
      'order:close',
      'order:cancel',
      'order:start',
      'order:ready',
      'order:payment',
      'loyalty:identify',
      'admin:view',
      'admin:manage',
    ].includes(action);
  }
  if (role === 'waiter') {
    return ['assistance:create', 'assistance:resolve', 'order:serve', 'admin:view'].includes(action);
  }
  if (role === 'kitchen') {
    return ['order:start', 'order:ready', 'admin:view'].includes(action);
  }
  return ['order:create', 'order:payment', 'order:feedback', 'order:receive', 'assistance:create', 'loyalty:identify'].includes(action);
}

export function assertCan(role: Role, action: DomainAction) {
  if (!can(role, action)) {
    throw new DomainError('FORBIDDEN_DEMO_ACTION', `The ${role} demo role cannot perform this action.`, 403);
  }
}

export type OrderAction = 'start_preparation' | 'mark_ready' | 'mark_served' | 'close' | 'cancel';

export function assertTransition(order: Order, action: OrderAction, role: Role) {
  if (order.status === 'cancelled') {
    throw new DomainError('INVALID_TRANSITION', 'A cancelled order cannot be changed.', 409);
  }

  const allowed: Record<OrderAction, { from: OrderStatus[]; roles: Role[]; action: DomainAction }> = {
    start_preparation: { from: ['new'], roles: ['kitchen', 'manager', 'owner'], action: 'order:start' },
    mark_ready: { from: ['preparing'], roles: ['kitchen', 'manager', 'owner'], action: 'order:ready' },
    mark_served: { from: ['ready'], roles: ['waiter', 'manager', 'owner'], action: 'order:serve' },
    // Guests confirm receipt through their own mutation. Closing a served order
    // is still a staff decision so a non-responding guest never blocks service.
    close: { from: ['served', 'received'], roles: ['manager', 'owner'], action: 'order:close' },
    cancel: { from: ['new', 'preparing'], roles: ['manager', 'owner'], action: 'order:cancel' },
  };

  const rule = allowed[action];
  if (!rule.from.includes(order.status)) {
    throw new DomainError(
      'INVALID_TRANSITION',
      `Cannot ${action.replace('_', ' ')} an order that is ${order.status}.`,
      409,
    );
  }
  assertCan(role, rule.action);
  if (!rule.roles.includes(role)) {
    throw new DomainError('FORBIDDEN_DEMO_ACTION', `The ${role} demo role cannot ${action.replace('_', ' ')}.`, 403);
  }
}

export function priceCartLine(
  line: CartLine,
  menuItems: MenuItem[],
  groups: CustomizationGroup[],
): CartPricing {
  const item = menuItems.find((entry) => entry.id === line.menuItemId);
  if (!item) throw new DomainError('VALIDATION_ERROR', 'Menu item not found.');
  if (!item.available) throw new DomainError('VALIDATION_ERROR', `${item.name} is currently unavailable.`);
  if (!Number.isInteger(line.quantity) || line.quantity < 1) {
    throw new DomainError('VALIDATION_ERROR', 'Quantity must be at least 1.');
  }

  const itemGroups = item.groupIds
    .map((id) => groups.find((group) => group.id === id))
    .filter((group): group is CustomizationGroup => Boolean(group));

  const optionLabels: string[] = [];
  let modifierPaise = 0;

  for (const group of itemGroups) {
    const groupSelections = line.options.filter((selection) => selection.groupId === group.id);
    const validSelections = groupSelections.filter((selection) => {
      const option = group.options.find((entry) => entry.id === selection.optionId && entry.active);
      return Boolean(option);
    });

    if (validSelections.length !== groupSelections.length) {
      throw new DomainError('VALIDATION_ERROR', `Invalid option selected for ${group.name}.`);
    }
    if (group.required && validSelections.length < Math.max(1, group.minSelection)) {
      throw new DomainError('VALIDATION_ERROR', `Please choose ${group.name}.`);
    }
    if (validSelections.length > group.maxSelection) {
      throw new DomainError('VALIDATION_ERROR', `Too many selections for ${group.name}.`);
    }
    if (group.selectionType === 'single' && validSelections.length > 1) {
      throw new DomainError('VALIDATION_ERROR', `${group.name} allows only one selection.`);
    }

    for (const selection of validSelections) {
      const option = group.options.find((entry) => entry.id === selection.optionId)!;
      modifierPaise += option.priceModifierPaise;
      optionLabels.push(option.name);
    }
  }

  const unitPricePaise = item.pricePaise + modifierPaise;
  return {
    unitPricePaise,
    lineTotalPaise: unitPricePaise * line.quantity,
    optionLabels,
  };
}

export function calculateTotals(
  pricedLines: Array<{ menuItemId: string; lineTotalPaise: number }>,
  restaurant: Restaurant,
  menuItems: MenuItem[],
) {
  let subtotal = 0;
  let tax = 0;

  for (const line of pricedLines) {
    subtotal += line.lineTotalPaise;
    const item = menuItems.find((entry) => entry.id === line.menuItemId);
    const bps = item?.taxOverrideBps ?? restaurant.settings.taxBps;
    tax += Math.round((line.lineTotalPaise * bps) / 10000);
  }

  const service = Math.round((subtotal * restaurant.settings.serviceChargeBps) / 10000);
  return {
    subtotalPaise: subtotal,
    taxPaise: tax,
    serviceChargePaise: service,
    totalPaise: subtotal + tax + service,
  };
}

export function deriveTableStatus(tableId: string, snapshot: Snapshot): TableDerivedStatus {
  const openSession = snapshot.sessions.find(
    (session) => session.tableId === tableId && session.status === 'open',
  );
  if (!openSession) return 'available';

  const sessionOrders = snapshot.orders.filter(
    (order) => order.sessionId === openSession.id && order.status !== 'cancelled',
  );
  const active = sessionOrders.some((order) => ['new', 'preparing', 'ready'].includes(order.status));
  if (active) return 'occupied';

  const unpaidServed = sessionOrders.some(
    (order) => ['served', 'received'].includes(order.status) && order.paymentStatus !== 'paid',
  );
  return unpaidServed ? 'payment_pending' : 'occupied';
}

export function isActiveOrder(order: Order) {
  return ['new', 'preparing', 'ready'].includes(order.status);
}

/** Orders in a session that still owe money. Paid, refunded and cancelled orders are excluded. */
export function outstandingSessionOrders(snapshot: Snapshot, sessionId: string) {
  return snapshot.orders.filter(
    (order) =>
      order.sessionId === sessionId &&
      order.status !== 'cancelled' &&
      order.paymentStatus !== 'paid' &&
      order.paymentStatus !== 'refunded',
  );
}

/** Outstanding orders not already reserved by a live payment intent or a cash-pending promise. */
export function payableSessionOrders(snapshot: Snapshot, sessionId: string) {
  const reserved = new Set(
    snapshot.paymentIntents
      .filter((intent) => ['created', 'pending', 'succeeded'].includes(intent.status))
      .flatMap((intent) => intent.orderIds),
  );
  return outstandingSessionOrders(snapshot, sessionId).filter(
    (order) => !reserved.has(order.id) && order.paymentStatus !== 'cash_pending' && order.paymentStatus !== 'pending',
  );
}

/**
 * Payable check for an independent non-table order (counter / pickup / preorder).
 * Table orders must always settle through `payableSessionOrders`.
 */
export function payableOrderForDirectBill(snapshot: Snapshot, orderId: string): Order[] {
  const reserved = new Set(
    snapshot.paymentIntents
      .filter((intent) => ['created', 'pending', 'succeeded'].includes(intent.status))
      .flatMap((intent) => intent.orderIds),
  );
  const order = snapshot.orders.find((entry) => entry.id === orderId);
  if (!order || order.status === 'cancelled' || order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
    return [];
  }
  if (reserved.has(order.id) || order.paymentStatus === 'cash_pending' || order.paymentStatus === 'pending') {
    return [];
  }
  return [order];
}

export interface SessionBillItem {
  name: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  options: string[];
  notes: string;
}

export interface SessionBillOrder {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotalPaise: number;
  taxPaise: number;
  serviceChargePaise: number;
  /** Discounts are not part of this sprint; the field keeps the preview honest. */
  discountPaise: number;
  totalPaise: number;
  paid: boolean;
  received: boolean;
  items: SessionBillItem[];
}

/**
 * Authoritative, read-only preview of a table session bill. It never mutates an
 * order or payment: settlement only happens through the verified payment flow.
 */
export interface SessionBillPreview {
  sessionId: string;
  /** Orders that still owe money (used by the payment intent flow). */
  orderIds: string[];
  orderNumbers: number[];
  amountPaise: number;
  paidPaise: number;
  totalPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  serviceChargePaise: number;
  discountPaise: number;
  orders: SessionBillOrder[];
}

export function buildBillPreview(
  snapshot: Snapshot,
  billKey: string,
  targetOrders: Order[],
): SessionBillPreview {
  const activeOrders = targetOrders.filter((order) => order.status !== 'cancelled');
  const outstanding = activeOrders.filter(
    (order) => order.paymentStatus !== 'paid' && order.paymentStatus !== 'refunded',
  );
  const paidPaise = snapshot.payments
    .filter(
      (payment) =>
        payment.status === 'succeeded' &&
        activeOrders.some((order) => order.id === payment.orderId || (Boolean(order.sessionId) && payment.sessionId === order.sessionId)),
    )
    .reduce((sum, payment) => sum + payment.amountPaise, 0);

  return {
    sessionId: billKey,
    orderIds: outstanding.map((order) => order.id),
    orderNumbers: outstanding.map((order) => order.orderNumber),
    amountPaise: outstanding.reduce((sum, order) => sum + order.totalPaise, 0),
    paidPaise,
    totalPaise: activeOrders.reduce((sum, order) => sum + order.totalPaise, 0),
    subtotalPaise: activeOrders.reduce((sum, order) => sum + order.subtotalPaise, 0),
    taxPaise: activeOrders.reduce((sum, order) => sum + order.taxPaise, 0),
    serviceChargePaise: activeOrders.reduce((sum, order) => sum + order.serviceChargePaise, 0),
    discountPaise: 0,
    orders: activeOrders
      .slice()
      .sort((a, b) => a.orderNumber - b.orderNumber)
      .map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        subtotalPaise: order.subtotalPaise,
        taxPaise: order.taxPaise,
        serviceChargePaise: order.serviceChargePaise,
        discountPaise: 0,
        totalPaise: order.totalPaise,
        paid: order.paymentStatus === 'paid',
        received:
          Boolean(order.receivedAt) ||
          order.servedResponse === 'received' ||
          order.status === 'received',
        items: order.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unitPricePaise: item.unitPricePaise,
          lineTotalPaise: item.lineTotalPaise,
          options: item.options.map((option) => option.optionName),
          notes: item.notes,
        })),
      })),
  };
}

export function sessionBill(snapshot: Snapshot, sessionId: string): SessionBillPreview {
  const sessionOrders = snapshot.orders.filter(
    (order) => order.sessionId === sessionId && order.status !== 'cancelled',
  );
  return buildBillPreview(snapshot, sessionId, sessionOrders);
}

/** Authoritative read-only bill preview for standalone counter or pickup orders. */
export function orderBill(snapshot: Snapshot, orderId: string): SessionBillPreview {
  const order = snapshot.orders.find((entry) => entry.id === orderId);
  return buildBillPreview(snapshot, order?.sessionId ?? orderId, order ? [order] : []);
}
