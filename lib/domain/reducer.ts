import { estimateOrderMinutes } from './eta';
import {
  emitNotification,
  loyaltyIdentity,
  loyaltyRedemptionCount,
  loyaltyVisitCount,
  recordLoyaltyVisit,
} from './operations';
import {
  assertCan,
  assertQuantityLimit,
  assertTransition,
  calculateTotals,
  DomainError,
  FULFILMENT_LABELS,
  normalizeFulfilmentModes,
  payableOrderForDirectBill,
  payableSessionOrders,
  priceCartLine,
  sessionBill,
  type OrderAction,
} from './rules';
import { createSeedSnapshot, DEMO_RESTAURANT_ID } from './seed';
import { sanitizeRestaurantSettings } from './settings';
import { isThemePresetId, themeForPreset } from '../theme/presets';
import { menuCsvErrorSummary, parseMenuCsv, type ParsedGroup } from '../setup/csv';
import { formatINR, makeId } from '../utils';
import { createQrToken, matchesQrToken } from './qr-token';
import type {
  AssistanceRequest,
  BrandTheme,
  BusinessType,
  CartLine,
  CustomizationGroup,
  CustomizationOption,
  CustomerRecord,
  Feedback,
  FulfilmentMode,
  LoyaltyActivity,
  Payment,
  PaymentIntent,
  MenuCategory,
  MenuItem,
  MenuItemPairing,
  Order,
  RestaurantProfile,
  RestaurantSettings,
  RestaurantTable,
  Role,
  Snapshot,
  StaffRecord,
  StaffRole,
  TableSession,
  ThemePresetId,
} from './types';

export type Mutation =
  | { type: 'RESET' }
  | { type: 'UPDATE_RESTAURANT_PROFILE'; role: Role; profile: RestaurantProfile }
  | {
      type: 'UPDATE_BUSINESS_PROFILE';
      role: Role;
      businessType: BusinessType;
      fulfilmentModes: FulfilmentMode[];
    }
  | { type: 'UPDATE_BRANDING'; role: Role; logoUrl: string; theme: BrandTheme; themePreset?: ThemePresetId }
  | {
      type: 'UPDATE_PAIRINGS';
      role: Role;
      pairings: Array<{
        menuItemId: string;
        recommendedMenuItemId: string;
        weight: number;
        source: MenuItemPairing['source'];
      }>;
    }
  | {
      type: 'RECORD_RECOMMENDATION_EVENTS';
      role: Role;
      menuItemIds: string[];
      event: 'impression' | 'accept';
      contextMenuItemIds?: string[];
    }
  | { type: 'IMPORT_MENU'; role: Role; csv: string; mode: 'replace' | 'merge' }
  | { type: 'SET_TABLE_COUNT'; role: Role; count: number }
  | {
      type: 'PLACE_ORDER';
      role: Role;
      tableNumber?: number | null;
      fulfilmentMode?: FulfilmentMode;
      customerName?: string;
      customerPhone?: string;
      pickupAt?: string | null;
      lines: CartLine[];
      notes?: string;
      guestToken?: string;
      tableToken?: string;
    }
  | { type: 'TRANSITION_ORDER'; role: Role; orderId: string; action: OrderAction; customerId?: string | null; guestToken?: string }
  | { type: 'CONFIRM_ORDER_SERVED'; role: Role; orderId: string }
  | { type: 'REPORT_ORDER_NOT_SERVED'; role: Role; orderId: string; note?: string }
  | { type: 'CONFIRM_ORDER_RECEIVED'; role: Role; orderId: string }
  | { type: 'REPORT_ORDER_NOT_RECEIVED'; role: Role; orderId: string; note?: string }
  | { type: 'REQUEST_BILL'; role: Role; sessionId: string; orderId?: string | null }
  | { type: 'SET_DELAY'; role: Role; orderId: string; delayed: boolean }
  | { type: 'RECORD_PAYMENT'; role: Role; orderId: string; outcome: 'success' | 'failure'; tipPaise: number }
  | {
      type: 'CREATE_ASSISTANCE';
      role: Role;
      tableId: string;
      orderId?: string | null;
      requestType: AssistanceRequest['requestType'];
      note?: string;
    }
  | { type: 'TRANSITION_ASSISTANCE'; role: Role; requestId: string; action: 'acknowledge' | 'resolve' }
  | { type: 'CREATE_FEEDBACK'; role: Role; orderId: string; rating: number; message?: string }
  | { type: 'REPLY_FEEDBACK'; role: Role; feedbackId: string; reply: string }
  | { type: 'FLAG_FEEDBACK'; role: Role; feedbackId: string; flagged: boolean }
  | { type: 'UPSERT_MENU_ITEM'; role: Role; item: MenuItem }
  | { type: 'DUPLICATE_MENU_ITEM'; role: Role; itemId: string }
  | { type: 'SET_MENU_AVAILABILITY'; role: Role; itemIds: string[]; available: boolean }
  | { type: 'DELETE_MENU_ITEM'; role: Role; itemId: string }
  | { type: 'UPSERT_CATEGORY'; role: Role; category: MenuCategory }
  | { type: 'UPSERT_GROUP'; role: Role; group: CustomizationGroup }
  | { type: 'UPSERT_TABLE'; role: Role; table: RestaurantTable }
  | { type: 'REGENERATE_TABLE_QR_TOKEN'; role: Role; tableId: string }
  | { type: 'DELETE_TABLE'; role: Role; tableId: string }
  | { type: 'CLOSE_SESSION'; role: Role; sessionId: string; forceReason?: string }
  | { type: 'UPDATE_SETTINGS'; role: Role; settings: RestaurantSettings }
  | { type: 'UPSERT_STAFF'; role: Role; staff: StaffRecord }
  | { type: 'UPSERT_CUSTOMER'; role: Role; customer: CustomerRecord }
  | { type: 'MARK_NOTIFICATION_READ'; role: Role; notificationId?: string | null }
  | { type: 'IDENTIFY_LOYALTY'; role: Role; guestToken: string; name: string; phone?: string; consent?: boolean }
  | {
      type: 'REDEEM_LOYALTY_REWARD';
      role: Role;
      /** Prefer a reward code/id. The legacy activity id path remains supported. */
      rewardId?: string;
      code?: string;
      activityId?: string;
      /** Optional menu item or open table override when generating the complimentary kitchen ticket. */
      menuItemId?: string;
      tableNumber?: number | null;
      note?: string;
    }
  | { type: 'REQUEST_CASH_PAYMENT'; role: Role; sessionId?: string | null; orderId?: string | null }
  | { type: 'CONFIRM_CASH_PAYMENT'; role: Role; paymentId: string }
  | {
      type: 'CREATE_PAYMENT_INTENT';
      role: Role;
      sessionId: string | null;
      orderId?: string | null;
      tipPaise: number;
      /** Filled by the server gateway adapter; the client never supplies amounts. */
      gateway: 'razorpay_sandbox' | 'local_simulator';
      gatewayOrderId: string;
      /** Server-calculated before gateway order creation; rejects stale/raced amounts. */
      expectedAmountPaise: number;
      checkoutKeyId?: string;
    }
  | {
      /** Server-only. Must be preceded by verified gateway signature + amount checks. */
      type: 'APPLY_PAYMENT_EVENT';
      eventId: string;
      intentId: string;
      status: 'succeeded' | 'failed' | 'pending';
      amountPaise: number;
      gatewayReference?: string;
      failureReason?: string;
    }
  | {
      type: 'CANCEL_PAYMENT_INTENT';
      role: Role;
      intentId: string;
      reason?: string;
    }
  | {
      type: 'REFUND_PAYMENT';
      role: Role;
      intentId: string;
      amountPaise: number;
      reason?: string;
      gatewayRefundId?: string;
    };

function nextVersion(snapshot: Snapshot): Snapshot {
  return { ...snapshot, version: snapshot.version + 1, generatedAt: new Date().toISOString() };
}

function requireAdmin(role: Role) {
  assertCan(role, 'admin:manage');
}

function nextOrderNumber(orders: Order[]) {
  return orders.reduce((max, order) => Math.max(max, order.orderNumber), 100) + 1;
}

function orderLocationLabel(
  snapshot: Snapshot,
  order: Pick<Order, 'tableId' | 'fulfilmentMode' | 'pickupCode' | 'orderNumber'>,
) {
  const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
  if (table) return `Table ${table.label}`;
  if (order.fulfilmentMode === 'pickup') return `Pickup ${order.pickupCode || `#${order.orderNumber}`}`;
  return `Counter ${order.pickupCode || `#${order.orderNumber}`}`;
}

/**
 * Once staff serve the order (or the guest confirms it), any "not served"
 * assistance alert the guest raised for that order is no longer actionable.
 */
function resolveGuestServiceAlerts(snapshot: Snapshot, orderId: string, now: string) {
  for (const request of snapshot.assistance) {
    if (
      request.orderId === orderId &&
      request.status !== 'resolved' &&
      request.note.startsWith('Guest reports')
    ) {
      request.status = 'resolved';
      request.resolvedAt = now;
    }
  }
}

/**
 * A loyalty stamp qualifies only when the visit's order is both closed and
 * paid. This helper is called from every paid path so a pay-after-close visit
 * still earns its stamp exactly once (recordLoyaltyVisit de-duplicates by
 * session eventKey).
 */
function recordVisitForPaidClosedOrder(
  snapshot: Snapshot,
  order: Order,
  customerId: string | null = null,
  guestToken?: string,
) {
  if (order.isComplimentary || order.status !== 'closed' || order.paymentStatus !== 'paid') return;
  recordLoyaltyVisit(snapshot, {
    sessionId: order.sessionId,
    orderId: order.id,
    customerId,
    guestToken: guestToken ?? order.guestToken ?? '',
  });
}

const normalize = (value: string) => value.trim().toLowerCase();

function cleanProfile(input: RestaurantProfile): RestaurantProfile {
  if (!input || typeof input !== 'object') {
    throw new DomainError('VALIDATION_ERROR', 'Restaurant details are missing.');
  }
  const name = (input.name ?? '').trim();
  const slug = (input.slug ?? '').trim().toLowerCase();
  if (!name || name.length > 80) throw new DomainError('VALIDATION_ERROR', 'Café name must be 1–80 characters.');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
    throw new DomainError('VALIDATION_ERROR', 'Café URL must use lowercase letters, numbers and hyphens.');
  }
  const email = (input.email ?? '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('VALIDATION_ERROR', 'Enter a valid email address or leave it blank.');
  }
  const phone = (input.phone ?? '').trim();
  const address = (input.address ?? '').trim();
  const gstin = (input.gstin ?? '').trim();
  if (phone.length > 24 || address.length > 300 || gstin.length > 24) {
    throw new DomainError('VALIDATION_ERROR', 'Contact details are too long.');
  }
  const source = (input.logoText ?? name).trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 6) || name.slice(0, 4).toUpperCase();
  const tagline = (input.tagline ?? '').trim();
  if (tagline.length > 120) throw new DomainError('VALIDATION_ERROR', 'Tagline is too long.');
  return { name, slug, tagline, logoText: source, address, phone, email, gstin };
}

function cleanBusinessProfile(
  businessType: unknown,
  fulfilmentModes: unknown,
): { businessType: BusinessType; fulfilmentModes: FulfilmentMode[] } {
  const allowedTypes: BusinessType[] = ['restaurant', 'cafe', 'bakery'];
  if (!allowedTypes.includes(businessType as BusinessType)) {
    throw new DomainError('VALIDATION_ERROR', 'Choose restaurant, café or bakery.');
  }
  const type = businessType as BusinessType;
  return { businessType: type, fulfilmentModes: normalizeFulfilmentModes(type, fulfilmentModes) };
}

function validateLogoUrl(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value !== 'string') throw new DomainError('VALIDATION_ERROR', 'Logo file is invalid.');
  if (value.length > 2_000_000) throw new DomainError('VALIDATION_ERROR', 'Logo is too large. Use an image under 1.5 MB.');
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) {
    throw new DomainError('VALIDATION_ERROR', 'Logo must be a PNG, JPEG or WebP data image.');
  }
  return value;
}

function collectParsedGroups(items: ParsedGroup[]) {
  const byName = new Map<string, ParsedGroup>();
  for (const group of items) {
    const key = normalize(group.name);
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, structuredClone(group));
      continue;
    }
    if (existing.selectionType !== group.selectionType) {
      existing.required = existing.required || group.required;
    }
    for (const option of group.options) {
      if (!existing.options.some((entry) => normalize(entry.name) === normalize(option.name))) {
        existing.options.push({ ...option });
      }
    }
  }
  return byName;
}

function fallbackDishImage() {
  return '/menu/snacks.svg';
}

export function reduceMutation(input: Snapshot, mutation: Mutation): Snapshot {
  const snapshot = structuredClone(input);

  switch (mutation.type) {
    case 'RESET': {
      const env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {};
      if (
        input.adapter === 'supabase' ||
        env.DATA_ADAPTER?.trim() === 'supabase' ||
        env.NODE_ENV === 'production'
      ) {
        throw new DomainError(
          'FORBIDDEN_DEMO_ACTION',
          'Demo reset is disabled in production and when using Supabase.',
          403,
        );
      }
      return createSeedSnapshot();
    }

    case 'UPDATE_RESTAURANT_PROFILE': {
      requireAdmin(mutation.role);
      const profile = cleanProfile(mutation.profile);
      snapshot.restaurant = { ...snapshot.restaurant, ...profile, setupCompleted: true };
      return nextVersion(snapshot);
    }

    case 'REGENERATE_TABLE_QR_TOKEN': {
      requireAdmin(mutation.role);
      const table = snapshot.tables.find((entry) => entry.id === mutation.tableId);
      if (!table) throw new DomainError('NOT_FOUND', 'Table not found.', 404);
      table.qrToken = createQrToken();
      return nextVersion(snapshot);
    }

    case 'UPDATE_BUSINESS_PROFILE': {
      requireAdmin(mutation.role);
      const business = cleanBusinessProfile(mutation.businessType, mutation.fulfilmentModes);
      snapshot.restaurant = { ...snapshot.restaurant, ...business };
      return nextVersion(snapshot);
    }

    case 'UPDATE_BRANDING': {
      requireAdmin(mutation.role);
      const logoUrl = validateLogoUrl(mutation.logoUrl);
      if (mutation.themePreset !== undefined && !isThemePresetId(mutation.themePreset)) {
        throw new DomainError('VALIDATION_ERROR', 'Choose one of the available brand themes.');
      }
      const preset = mutation.themePreset ?? (isThemePresetId(snapshot.restaurant.themePreset) ? snapshot.restaurant.themePreset : 'neutral');
      snapshot.restaurant.logoUrl = logoUrl;
      snapshot.restaurant.themePreset = preset;
      // The stored palette always follows the selected preset so QR codes and
      // the payment gateway receive the same brand colours as the interface.
      snapshot.restaurant.theme = themeForPreset(preset);
      snapshot.restaurant.setupCompleted = true;
      return nextVersion(snapshot);
    }

    case 'UPDATE_PAIRINGS': {
      requireAdmin(mutation.role);
      const menuIds = new Set(snapshot.menuItems.map((item) => item.id));
      const seen = new Set<string>();
      const next: MenuItemPairing[] = [];
      for (const entry of mutation.pairings ?? []) {
        const source = entry.source;
        if (!['manual', 'category', 'cooccurrence'].includes(source)) {
          throw new DomainError('VALIDATION_ERROR', 'Unknown pairing source.');
        }
        if (!menuIds.has(entry.menuItemId) || !menuIds.has(entry.recommendedMenuItemId)) {
          throw new DomainError('VALIDATION_ERROR', 'Pairings must reference menu items in this restaurant.');
        }
        if (entry.menuItemId === entry.recommendedMenuItemId) {
          throw new DomainError('VALIDATION_ERROR', 'An item cannot be paired with itself.');
        }
        const weight = Math.round(Number(entry.weight));
        if (!Number.isFinite(weight) || weight < 1 || weight > 100) {
          throw new DomainError('VALIDATION_ERROR', 'Pairing weight must be between 1 and 100.');
        }
        const key = `${entry.menuItemId}|${entry.recommendedMenuItemId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({
          id: makeId('pair'),
          restaurantId: snapshot.restaurant.id,
          menuItemId: entry.menuItemId,
          recommendedMenuItemId: entry.recommendedMenuItemId,
          weight,
          source,
        });
      }
      snapshot.pairings = next;
      return nextVersion(snapshot);
    }

    case 'RECORD_RECOMMENDATION_EVENTS': {
      // Telemetry only: unknown items are ignored, never rejected, so a stale
      // strip can never block ordering or checkout.
      if (mutation.event !== 'impression' && mutation.event !== 'accept') {
        throw new DomainError('VALIDATION_ERROR', 'Unknown recommendation event.');
      }
      const available = new Set(snapshot.menuItems.filter((item) => item.available).map((item) => item.id));
      const context = [...new Set((mutation.contextMenuItemIds ?? []).filter((id) => available.has(id)))];
      const now = new Date().toISOString();
      snapshot.recommendationEvents ??= [];
      for (const menuItemId of [...new Set(mutation.menuItemIds ?? [])]) {
        if (!available.has(menuItemId)) continue;
        snapshot.recommendationEvents.unshift({
          id: makeId('recevent'),
          restaurantId: snapshot.restaurant.id,
          menuItemId,
          event: mutation.event,
          contextMenuItemIds: context,
          createdAt: now,
        });
      }
      if (snapshot.recommendationEvents.length > 2000) {
        snapshot.recommendationEvents.length = 2000;
      }
      return nextVersion(snapshot);
    }

    case 'IMPORT_MENU': {
      requireAdmin(mutation.role);
      if (mutation.mode !== 'replace' && mutation.mode !== 'merge') {
        throw new DomainError('VALIDATION_ERROR', 'Choose replace or merge for the menu import.');
      }
      const parsed = parseMenuCsv(mutation.csv ?? '');
      if (parsed.errors.length > 0) {
        throw new DomainError('VALIDATION_ERROR', menuCsvErrorSummary(parsed), 400, {
          errors: parsed.errors,
          warnings: parsed.warnings,
        });
      }
      if (parsed.items.length === 0) {
        throw new DomainError('VALIDATION_ERROR', 'The CSV has no valid menu items.');
      }

      const replace = mutation.mode === 'replace';
      const restaurantId = snapshot.restaurant.id;
      const referencedItemIds = new Set(
        snapshot.orders.flatMap((order) => order.items.map((item) => item.menuItemId)),
      );
      const referencedGroupIds = new Set(
        snapshot.orders.flatMap((order) => order.items.flatMap((item) => item.options.map((option) => option.groupId))),
      );

      const categories = replace ? [] : [...snapshot.categories];
      const groups = replace ? [] : [...snapshot.groups];
      const items = replace ? [] : [...snapshot.menuItems];

      const upsert = <T extends { id: string }>(list: T[], value: T) => {
        const index = list.findIndex((entry) => entry.id === value.id);
        if (index >= 0) list[index] = value;
        else list.push(value);
      };

      const categoryByName = new Map(snapshot.categories.map((category) => [normalize(category.name), category]));
      const itemByName = new Map(snapshot.menuItems.map((item) => [normalize(item.name), item]));
      const groupByName = new Map(snapshot.groups.map((group) => [normalize(group.name), group]));

      parsed.categories.forEach((name, index) => {
        const existing = categoryByName.get(normalize(name));
        upsert(categories, {
          id: existing?.id ?? makeId('cat'),
          restaurantId,
          name,
          sortOrder: index + 1,
          active: true,
        });
      });

      const groupIdByName = new Map<string, string>();
      for (const [key, definition] of collectParsedGroups(parsed.items.flatMap((item) => item.groups))) {
        const existing = groupByName.get(key);
        const id = existing?.id ?? makeId('group');
        groupIdByName.set(key, id);
        const options: CustomizationOption[] = definition.options.map((option, optionIndex) => {
          const existingOption = existing?.options.find((entry) => normalize(entry.name) === normalize(option.name));
          return {
            id: existingOption?.id ?? makeId('opt'),
            groupId: id,
            name: option.name,
            priceModifierPaise: option.priceModifierPaise,
            sortOrder: existingOption?.sortOrder ?? optionIndex + 1,
            active: true,
          };
        });
        upsert(groups, {
          id,
          restaurantId,
          name: definition.name,
          selectionType: definition.selectionType,
          required: definition.required,
          minSelection: definition.required ? 1 : 0,
          maxSelection: definition.selectionType === 'single' ? 1 : Math.max(1, options.length),
          sortOrder: groups.length + 1,
          options,
        });
      }

      parsed.items.forEach((row, index) => {
        const existing = itemByName.get(normalize(row.name));
        const category = categories.find((entry) => normalize(entry.name) === normalize(row.category));
        if (!category) throw new DomainError('VALIDATION_ERROR', `Category "${row.category}" could not be created.`);
        const groupIds = row.groups
          .map((group) => groupIdByName.get(normalize(group.name)))
          .filter((id): id is string => Boolean(id));
        upsert(items, {
          id: existing?.id ?? makeId('item'),
          restaurantId,
          categoryId: category.id,
          name: row.name,
          description: row.description,
          pricePaise: row.pricePaise,
          imageUrl: row.imageUrl || existing?.imageUrl || fallbackDishImage(),
          available: row.available,
          sortOrder: index + 1,
          preparationMinutes: row.preparationMinutes,
          taxOverrideBps: existing?.taxOverrideBps ?? null,
          groupIds,
          featured: row.featured,
        });
      });

      if (replace) {
        for (const item of snapshot.menuItems) {
          if (referencedItemIds.has(item.id) && !items.some((entry) => entry.id === item.id)) {
            items.push({ ...item, available: false });
          }
        }
        for (const group of snapshot.groups) {
          if (referencedGroupIds.has(group.id) && !groups.some((entry) => entry.id === group.id)) groups.push(group);
        }
        const retainedCategoryIds = new Set(items.map((item) => item.categoryId));
        for (const category of snapshot.categories) {
          if (retainedCategoryIds.has(category.id) && !categories.some((entry) => entry.id === category.id)) {
            categories.push(category);
          }
        }
      }

      snapshot.categories = categories.sort((a, b) => a.sortOrder - b.sortOrder);
      snapshot.groups = groups.sort((a, b) => a.sortOrder - b.sortOrder);
      snapshot.menuItems = items.sort((a, b) => a.sortOrder - b.sortOrder);
      snapshot.restaurant.setupCompleted = true;
      return nextVersion(snapshot);
    }

    case 'SET_TABLE_COUNT': {
      requireAdmin(mutation.role);
      const count = mutation.count;
      if (!Number.isInteger(count) || count < 1 || count > 60) {
        throw new DomainError('VALIDATION_ERROR', 'Table count must be between 1 and 60.');
      }
      const desired = new Set(Array.from({ length: count }, (_, index) => index + 1));
      const removed = snapshot.tables.filter((table) => !desired.has(table.tableNumber));
      const blocked = removed.some((table) => {
        const openSession = snapshot.sessions.some(
          (session) => session.tableId === table.id && session.status === 'open',
        );
        const activeOrder = snapshot.orders.some(
          (order) => order.tableId === table.id && !['closed', 'cancelled'].includes(order.status),
        );
        return openSession || activeOrder;
      });
      if (blocked) {
        throw new DomainError('CONFLICT', 'Close active sessions on removed tables before saving.', 409);
      }

      snapshot.tables = snapshot.tables.filter((table) => desired.has(table.tableNumber));
      for (let number = 1; number <= count; number += 1) {
        const existing = snapshot.tables.find((table) => table.tableNumber === number);
        if (existing) {
          existing.label = `T${number}`;
          existing.qrCode = `${snapshot.restaurant.slug}-table-${number}`;
        } else {
          snapshot.tables.push({
            id: makeId('table'),
            restaurantId: snapshot.restaurant.id,
            tableNumber: number,
            label: `T${number}`,
            qrCode: `${snapshot.restaurant.slug}-table-${number}`,
            qrToken: createQrToken(),
            active: true,
          });
        }
      }
      snapshot.tables.sort((a, b) => a.tableNumber - b.tableNumber);
      snapshot.restaurant.setupCompleted = true;
      return nextVersion(snapshot);
    }

    case 'PLACE_ORDER': {
      assertCan(mutation.role, 'order:create');
      if (snapshot.restaurant.settings.operations.orderingPaused) {
        throw new DomainError(
          'CONFLICT',
          snapshot.restaurant.settings.operations.orderingPausedMessage?.trim() ||
            'Ordering is temporarily paused by the restaurant. Please check back shortly.',
          409,
        );
      }

      const requestedMode: FulfilmentMode =
        mutation.fulfilmentMode ??
        (Number.isInteger(mutation.tableNumber) && (mutation.tableNumber ?? 0) > 0
          ? 'table'
          : (snapshot.restaurant.fulfilmentModes[0] ?? 'table'));
      if (!snapshot.restaurant.fulfilmentModes.includes(requestedMode)) {
        throw new DomainError(
          'CONFLICT',
          `${FULFILMENT_LABELS[requestedMode]} is not enabled for this venue.`,
          409,
        );
      }

      let table: RestaurantTable | null = null;
      let session: TableSession | null = null;
      const customerName = (mutation.customerName ?? '').trim().slice(0, 80);
      const customerPhone = (mutation.customerPhone ?? '').trim().slice(0, 24);
      if (customerPhone && !/^[+0-9 ()-]+$/.test(customerPhone)) {
        throw new DomainError('VALIDATION_ERROR', 'Enter a valid phone number or leave it blank.');
      }

      let pickupAt: string | null = null;
      let isPreorder = false;
      if (requestedMode === 'table') {
        table =
          snapshot.tables.find(
            (entry) => entry.tableNumber === mutation.tableNumber && entry.active,
          ) ?? null;
        if (!table) throw new DomainError('NOT_FOUND', 'Table not found.', 404);
        if (!matchesQrToken(table.qrToken, mutation.tableToken)) {
          throw new DomainError('NOT_FOUND', 'Table not found.', 404);
        }
      } else {
        if (requestedMode === 'pickup' && !customerName) {
          throw new DomainError('VALIDATION_ERROR', 'Enter a customer name for pickup or preorder.');
        }
        if (requestedMode === 'pickup' && mutation.pickupAt) {
          const parsed = Date.parse(mutation.pickupAt);
          if (!Number.isFinite(parsed)) {
            throw new DomainError('VALIDATION_ERROR', 'Enter a valid pickup date and time.');
          }
          if (parsed < Date.now() - 5 * 60_000) {
            throw new DomainError('VALIDATION_ERROR', 'Pickup time must be in the future.');
          }
          pickupAt = new Date(parsed).toISOString();
          isPreorder = true;
        }
      }

      if (!Array.isArray(mutation.lines) || mutation.lines.length === 0) {
        throw new DomainError('VALIDATION_ERROR', 'Your cart is empty.');
      }
      assertQuantityLimit(mutation.lines);

      const priced = mutation.lines.map((line) => ({
        line,
        pricing: priceCartLine(line, snapshot.menuItems, snapshot.groups),
        item: snapshot.menuItems.find((entry) => entry.id === line.menuItemId)!,
      }));

      const totals = calculateTotals(
        priced.map((entry) => ({ menuItemId: entry.item.id, lineTotalPaise: entry.pricing.lineTotalPaise })),
        snapshot.restaurant,
        snapshot.menuItems,
      );

      if (table) {
        session =
          snapshot.sessions.find(
            (entry) => entry.tableId === table!.id && entry.status === 'open',
          ) ?? null;
        if (!session) {
          session = {
            id: makeId('session'),
            restaurantId: snapshot.restaurant.id,
            tableId: table.id,
            openedAt: new Date().toISOString(),
            closedAt: null,
            status: 'open',
            closedBy: null,
          };
          snapshot.sessions.push(session);
        }
      }

      const now = new Date().toISOString();
      const orderNumber = nextOrderNumber(snapshot.orders);
      const pickupCode =
        requestedMode === 'table'
          ? ''
          : `${requestedMode === 'pickup' ? 'PK' : 'CT'}-${orderNumber}`;

      const order: Order = {
        id: makeId('order'),
        restaurantId: snapshot.restaurant.id,
        tableId: table?.id ?? null,
        sessionId: session?.id ?? null,
        fulfilmentMode: requestedMode,
        customerName: customerName || (requestedMode === 'counter' ? 'Counter guest' : ''),
        customerPhone,
        pickupAt,
        isPreorder,
        pickupCode,
        guestToken: mutation.guestToken?.trim().slice(0, 120) || '',
        orderNumber,
        status: 'new',
        paymentStatus: 'unpaid',
        delayed: false,
        estimatedMinutes: estimateOrderMinutes({ items: mutation.lines }, snapshot.menuItems),
        subtotalPaise: totals.subtotalPaise,
        taxPaise: totals.taxPaise,
        serviceChargePaise: totals.serviceChargePaise,
        totalPaise: totals.totalPaise,
        notes: mutation.notes ?? '',
        createdAt: now,
        startedPreparingAt: null,
        readyAt: null,
        servedAt: null,
        receivedAt: null,
        servedResponse: null,
        servedResponseAt: null,
        closedAt: null,
        cancelledAt: null,
        cancelledBy: null,
        items: priced.map((entry) => ({
          id: makeId('orderitem'),
          menuItemId: entry.item.id,
          name: entry.item.name,
          description: entry.item.description,
          imageUrl: entry.item.imageUrl,
          quantity: entry.line.quantity,
          unitPricePaise: entry.pricing.unitPricePaise,
          options: entry.line.options.flatMap((selection) => {
            const group = snapshot.groups.find((item) => item.id === selection.groupId)!;
            const option = group.options.find((item) => item.id === selection.optionId)!;
            return [{
              id: makeId('opt'),
              groupId: group.id,
              groupName: group.name,
              optionId: option.id,
              optionName: option.name,
              priceModifierPaise: option.priceModifierPaise,
            }];
          }),
          notes: entry.line.notes,
          lineTotalPaise: entry.pricing.lineTotalPaise,
        })),
      };

      snapshot.orders.unshift(order);
      const sourceLabel = table
        ? `Table ${table.label}`
        : requestedMode === 'pickup'
          ? `Pickup ${pickupCode}${isPreorder ? ' (preorder)' : ''}${customerName ? ` · ${customerName}` : ''}`
          : `Counter ${pickupCode}${customerName ? ` · ${customerName}` : ''}`;
      emitNotification(snapshot, {
        event: 'order_new',
        title: `New order #${order.orderNumber}`,
        body: `${sourceLabel} placed a new order with ${order.items.reduce((sum, item) => sum + item.quantity, 0)} items.`,
        roles: ['owner', 'manager', 'kitchen'],
        tableId: table?.id ?? null,
        orderId: order.id,
        dedupeKey: `order-new:${order.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'TRANSITION_ORDER': {
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      assertTransition(order, mutation.action, mutation.role);

      const now = new Date().toISOString();
      if (mutation.action === 'start_preparation') {
        order.status = 'preparing';
        order.startedPreparingAt = now;
      } else if (mutation.action === 'mark_ready') {
        order.status = 'ready';
        order.readyAt = now;
        const label = orderLocationLabel(snapshot, order);
        emitNotification(snapshot, {
          event: 'order_ready',
          title: `Order #${order.orderNumber} is ready`,
          body:
            order.fulfilmentMode === 'pickup' || order.fulfilmentMode === 'counter'
              ? `${label} is ready for pickup.`
              : `${label} is ready for service.`,
          roles: ['owner', 'manager'],
          tableId: order.tableId,
          orderId: order.id,
          dedupeKey: `order-ready:${order.id}`,
        });
      } else if (mutation.action === 'mark_served') {
        order.status = 'served';
        order.servedAt = now;
        resolveGuestServiceAlerts(snapshot, order.id, now);
      } else if (mutation.action === 'close') {
        order.status = 'closed';
        order.closedAt = now;
        // A visit stamp is only recorded for a paid order. If the guest pays
        // after the order is closed, the payment path records the visit instead.
        recordVisitForPaidClosedOrder(snapshot, order, mutation.customerId ?? null, mutation.guestToken);
      } else {
        order.status = 'cancelled';
        order.cancelledAt = now;
        order.cancelledBy = mutation.role === 'owner' || mutation.role === 'manager' ? mutation.role : null;
      }
      return nextVersion(snapshot);
    }

    case 'CONFIRM_ORDER_SERVED': {
      assertCan(mutation.role, 'order:receive');
      if (mutation.role !== 'customer') {
        throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Only the guest can confirm that an order was served.', 403);
      }
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      // Late taps after staff already served (or after receipt) are no-ops.
      if (order.status === 'served' || order.status === 'received' || order.status === 'closed') return snapshot;
      if (order.status !== 'ready') {
        throw new DomainError('INVALID_TRANSITION', 'Only a ready order can be confirmed as served.', 409);
      }
      const now = new Date().toISOString();
      order.status = 'served';
      order.servedAt = now;
      resolveGuestServiceAlerts(snapshot, order.id, now);
      emitNotification(snapshot, {
        event: 'order_served',
        title: `Order #${order.orderNumber} served`,
        body: 'The guest confirmed the ready order reached the table.',
        roles: ['owner', 'manager'],
        tableId: order.tableId,
        orderId: order.id,
        dedupeKey: `order-served:${order.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'REPORT_ORDER_NOT_SERVED': {
      assertCan(mutation.role, 'order:receive');
      if (mutation.role !== 'customer') {
        throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Only the guest can report an unserved order.', 403);
      }
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      // A stale tap after the order was served or closed is a no-op.
      if (order.status === 'served' || order.status === 'received' || order.status === 'closed') return snapshot;
      if (order.status !== 'ready') {
        throw new DomainError('INVALID_TRANSITION', 'Only a ready order can be reported as not served.', 409);
      }

      const existingAlert = snapshot.assistance.find(
        (request) =>
          request.orderId === order.id &&
          request.requestType === 'other' &&
          request.status !== 'resolved' &&
          request.note.startsWith('Guest reports'),
      );
      if (existingAlert) return snapshot;

      const now = new Date().toISOString();
      // The order deliberately stays READY until staff serve it.
      const request: AssistanceRequest = {
        id: makeId('assist'),
        restaurantId: snapshot.restaurant.id,
        tableId: order.tableId ?? '',
        orderId: order.id,
        requestType: 'other',
        status: 'pending',
        note: (mutation.note?.trim() || `Guest reports order #${order.orderNumber} has not been served yet.`).slice(0, 160),
        createdAt: now,
        acknowledgedAt: null,
        resolvedAt: null,
      };
      snapshot.assistance.unshift(request);
      emitNotification(snapshot, {
        event: 'assistance_request',
        priority: 'urgent',
        title: `Order #${order.orderNumber} not served`,
        body: 'The guest says this ready order has not reached the table. It stays READY until staff resolve it.',
        roles: ['owner', 'manager'],
        tableId: order.tableId,
        orderId: order.id,
        requestId: request.id,
        dedupeKey: `not-served:${order.id}:${request.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'CONFIRM_ORDER_RECEIVED': {
      assertCan(mutation.role, 'order:receive');
      if (mutation.role !== 'customer') {
        throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Only the guest can confirm that an order was received.', 403);
      }
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      // Double taps are idempotent: keep the first timestamp and never emit a
      // second confirmation notification.
      if (order.status === 'received') return snapshot;
      if (order.status !== 'served') {
        throw new DomainError('INVALID_TRANSITION', 'Only a served order can be marked as received.', 409);
      }
      const now = new Date().toISOString();
      order.status = 'received';
      order.receivedAt = now;
      order.servedResponse = 'received';
      order.servedResponseAt = now;
      resolveGuestServiceAlerts(snapshot, order.id, now);
      emitNotification(snapshot, {
        event: 'order_received',
        title: `Order #${order.orderNumber} received by the guest`,
        body: 'The guest confirmed they received the served order.',
        roles: ['owner', 'manager'],
        tableId: order.tableId,
        orderId: order.id,
        dedupeKey: `order-received:${order.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'REPORT_ORDER_NOT_RECEIVED': {
      assertCan(mutation.role, 'order:receive');
      if (mutation.role !== 'customer') {
        throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Only the guest can report a missing order.', 403);
      }
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      // A stale tap after the guest already confirmed is a no-op.
      if (order.status === 'received' || order.status === 'closed') return snapshot;
      if (order.status !== 'served') {
        throw new DomainError('INVALID_TRANSITION', 'Only a served order can be reported as not received.', 409);
      }

      const existingAlert = snapshot.assistance.find(
        (request) =>
          request.orderId === order.id &&
          request.requestType === 'other' &&
          request.status !== 'resolved' &&
          request.note.startsWith('Guest reports'),
      );
      if (order.servedResponse === 'not_yet' && existingAlert) return snapshot;

      const now = new Date().toISOString();
      order.servedResponse = 'not_yet';
      order.servedResponseAt = now;
      // The order deliberately stays SERVED: no timer, no automatic advance.
      if (!existingAlert) {
        const request: AssistanceRequest = {
          id: makeId('assist'),
          restaurantId: snapshot.restaurant.id,
          tableId: order.tableId ?? '',
          orderId: order.id,
          requestType: 'other',
          status: 'pending',
          note: (mutation.note?.trim() || `Guest reports order #${order.orderNumber} has not been received yet.`).slice(0, 160),
          createdAt: now,
          acknowledgedAt: null,
          resolvedAt: null,
        };
        snapshot.assistance.unshift(request);
        emitNotification(snapshot, {
          event: 'assistance_request',
          priority: 'urgent',
          title: `Order #${order.orderNumber} not received`,
          body: `Table guest says the served order has not reached them. Order stays SERVED until staff resolve it.`,
          roles: ['owner', 'manager'],
          tableId: order.tableId,
          orderId: order.id,
          requestId: request.id,
          dedupeKey: `not-received:${order.id}:${request.id}`,
        });
      }
      return nextVersion(snapshot);
    }

    case 'REQUEST_BILL': {
      assertCan(mutation.role, 'assistance:create');
      const session = snapshot.sessions.find((entry) => entry.id === mutation.sessionId);
      if (!session || session.status !== 'open') {
        throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
      }
      let order = mutation.orderId
        ? snapshot.orders.find((entry) => entry.id === mutation.orderId)
        : undefined;
      if (mutation.orderId && (!order || order.sessionId !== session.id)) {
        throw new DomainError('VALIDATION_ERROR', 'That order does not belong to this table session.');
      }
      if (!order) {
        order = snapshot.orders
          .filter((entry) => entry.sessionId === session.id && entry.status !== 'cancelled')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      }
      // One unresolved bill request per table is enough; pressing again is a no-op.
      const existing = snapshot.assistance.find(
        (request) =>
          request.tableId === session.tableId &&
          request.requestType === 'bill' &&
          request.status !== 'resolved',
      );
      if (existing) return snapshot;

      const request: AssistanceRequest = {
        id: makeId('assist'),
        restaurantId: snapshot.restaurant.id,
        tableId: session.tableId,
        orderId: order?.id ?? null,
        requestType: 'bill',
        status: 'pending',
        note: 'Guest requested the bill (read-only preview shown in the app).',
        createdAt: new Date().toISOString(),
        acknowledgedAt: null,
        resolvedAt: null,
      };
      snapshot.assistance.unshift(request);
      const table = snapshot.tables.find((entry) => entry.id === session.tableId);
      emitNotification(snapshot, {
        event: 'bill_request',
        title: `${table?.label ?? 'Table'} requested the bill`,
        body: 'The guest opened the bill preview. No payment has been taken.',
        roles: ['owner', 'manager'],
        tableId: session.tableId,
        orderId: request.orderId,
        requestId: request.id,
        dedupeKey: `bill-request:${request.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'SET_DELAY': {
      requireAdmin(mutation.role);
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      order.delayed = mutation.delayed;
      if (mutation.delayed) {
        const label = orderLocationLabel(snapshot, order);
        emitNotification(snapshot, {
          event: 'order_delay',
          title: `Order #${order.orderNumber} marked delayed`,
          body: `${label} was manually flagged as delayed. The order status is unchanged.`,
          roles: ['owner', 'manager', 'kitchen'],
          tableId: order.tableId,
          orderId: order.id,
          dedupeKey: `delay:${order.id}`,
        });
      }
      return nextVersion(snapshot);
    }

    case 'RECORD_PAYMENT': {
      assertCan(mutation.role, 'order:payment');
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      if (order.status === 'cancelled') {
        throw new DomainError('CONFLICT', 'A cancelled order cannot be paid.', 409);
      }
      if (!Number.isInteger(mutation.tipPaise) || mutation.tipPaise < 0) {
        throw new DomainError('VALIDATION_ERROR', 'Tip must be a non-negative amount.');
      }
      if (order.paymentStatus === 'paid') {
        throw new DomainError('CONFLICT', 'This order is already paid.', 409);
      }

      const now = new Date().toISOString();
      const payment: Payment = {
        id: makeId('payment'),
        restaurantId: snapshot.restaurant.id,
        orderId: order.id,
        method: 'upi_demo',
        amountPaise: order.totalPaise + mutation.tipPaise,
        tipPaise: mutation.tipPaise,
        status: mutation.outcome === 'success' ? 'succeeded' : 'failed',
        transactionReference: `DEMO-UPI-${Math.floor(10000 + Math.random() * 89999)}`,
        createdAt: now,
        confirmedAt: mutation.outcome === 'success' ? now : null,
      };
      snapshot.payments.unshift(payment);
      order.paymentStatus = mutation.outcome === 'success' ? 'paid' : 'failed';
      const table = snapshot.tables.find((entry) => entry.id === order.tableId);
      emitNotification(snapshot, {
        event: mutation.outcome === 'success' ? 'payment_success' : 'payment_failure',
        title: mutation.outcome === 'success' ? `Payment received for #${order.orderNumber}` : `Payment failed for #${order.orderNumber}`,
        body: `Table ${table?.label ?? '—'} · demo payment ${mutation.outcome}.`,
        roles: ['owner', 'manager'],
        tableId: order.tableId,
        orderId: order.id,
        dedupeKey: `demo-payment:${payment.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'CREATE_ASSISTANCE': {
      assertCan(mutation.role, 'assistance:create');
      const table = snapshot.tables.find((entry) => entry.id === mutation.tableId);
      if (!table) throw new DomainError('NOT_FOUND', 'Table not found.', 404);
      const request: AssistanceRequest = {
        id: makeId('assist'),
        restaurantId: snapshot.restaurant.id,
        tableId: table.id,
        orderId: mutation.orderId ?? null,
        requestType: mutation.requestType,
        status: 'pending',
        note: mutation.note?.slice(0, 160) ?? '',
        createdAt: new Date().toISOString(),
        acknowledgedAt: null,
        resolvedAt: null,
      };
      snapshot.assistance.unshift(request);
      const event = request.requestType === 'water'
        ? 'water_request'
        : request.requestType === 'bill'
          ? 'bill_request'
          : 'assistance_request';
      emitNotification(snapshot, {
        event,
        title: `${table.label} requested ${request.requestType === 'waiter' ? 'staff assistance' : request.requestType}`,
        body: request.note || `A guest at ${table.label} asked for assistance.`,
        roles: ['owner', 'manager'],
        tableId: table.id,
        orderId: request.orderId,
        requestId: request.id,
        dedupeKey: `assist:${request.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'TRANSITION_ASSISTANCE': {
      assertCan(mutation.role, 'assistance:resolve');
      const request = snapshot.assistance.find((entry) => entry.id === mutation.requestId);
      if (!request) throw new DomainError('NOT_FOUND', 'Request not found.', 404);
      const now = new Date().toISOString();
      if (mutation.action === 'acknowledge') {
        if (request.status !== 'pending') throw new DomainError('INVALID_TRANSITION', 'Request is not pending.', 409);
        request.status = 'acknowledged';
        request.acknowledgedAt = now;
      } else {
        if (request.status === 'resolved') throw new DomainError('INVALID_TRANSITION', 'Request is already resolved.', 409);
        request.status = 'resolved';
        request.resolvedAt = now;
      }
      return nextVersion(snapshot);
    }

    case 'CREATE_FEEDBACK': {
      assertCan(mutation.role, 'order:feedback');
      const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
      if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      if (!Number.isInteger(mutation.rating) || mutation.rating < 1 || mutation.rating > 5) {
        throw new DomainError('VALIDATION_ERROR', 'Rating must be between 1 and 5.');
      }
      if (snapshot.feedback.some((entry) => entry.orderId === order.id)) {
        throw new DomainError('CONFLICT', 'Feedback already submitted for this order.', 409);
      }
      const feedback: Feedback = {
        id: makeId('feedback'),
        restaurantId: snapshot.restaurant.id,
        orderId: order.id,
        rating: mutation.rating,
        message: mutation.message?.slice(0, 800) ?? '',
        createdAt: new Date().toISOString(),
      };
      snapshot.feedback.unshift(feedback);
      emitNotification(snapshot, {
        event: 'feedback_new',
        title: `New ${feedback.rating}-star feedback`,
        body: feedback.message || 'A guest left a rating without a comment.',
        roles: ['owner', 'manager'],
        orderId: order.id,
        dedupeKey: `feedback:${feedback.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'REPLY_FEEDBACK': {
      requireAdmin(mutation.role);
      const feedback = snapshot.feedback.find((entry) => entry.id === mutation.feedbackId);
      if (!feedback) throw new DomainError('NOT_FOUND', 'Feedback not found.', 404);
      if (typeof mutation.reply !== 'string') {
        throw new DomainError('VALIDATION_ERROR', 'Reply must be text.');
      }
      const reply = mutation.reply.trim().slice(0, 1000);
      feedback.reply = reply;
      feedback.repliedAt = reply ? new Date().toISOString() : null;
      feedback.repliedBy = reply ? mutation.role : null;
      return nextVersion(snapshot);
    }

    case 'FLAG_FEEDBACK': {
      requireAdmin(mutation.role);
      const feedback = snapshot.feedback.find((entry) => entry.id === mutation.feedbackId);
      if (!feedback) throw new DomainError('NOT_FOUND', 'Feedback not found.', 404);
      if (typeof mutation.flagged !== 'boolean') {
        throw new DomainError('VALIDATION_ERROR', 'Flag must be true or false.');
      }
      feedback.flagged = mutation.flagged;
      feedback.flaggedAt = mutation.flagged ? new Date().toISOString() : null;
      feedback.flaggedBy = mutation.flagged ? mutation.role : null;
      return nextVersion(snapshot);
    }

    case 'UPSERT_MENU_ITEM': {
      requireAdmin(mutation.role);
      if (mutation.item.pricePaise < 0) throw new DomainError('VALIDATION_ERROR', 'Price cannot be negative.');
      const groupIds = mutation.item.groupIds.filter((id) => snapshot.groups.some((group) => group.id === id));
      const item: MenuItem = { ...mutation.item, restaurantId: snapshot.restaurant.id, groupIds };
      const index = snapshot.menuItems.findIndex((entry) => entry.id === item.id);
      if (index >= 0) snapshot.menuItems[index] = item;
      else snapshot.menuItems.push(item);
      return nextVersion(snapshot);
    }

    case 'DELETE_MENU_ITEM': {
      requireAdmin(mutation.role);
      if (snapshot.orders.some((order) => order.items.some((item) => item.menuItemId === mutation.itemId))) {
        throw new DomainError('CONFLICT', 'This item is referenced by historical orders.', 409);
      }
      snapshot.menuItems = snapshot.menuItems.filter((entry) => entry.id !== mutation.itemId);
      return nextVersion(snapshot);
    }

    case 'UPSERT_CATEGORY': {
      requireAdmin(mutation.role);
      const category: MenuCategory = {
        ...mutation.category,
        restaurantId: snapshot.restaurant.id,
        name: mutation.category.name.trim(),
      };
      if (!category.name || category.name.length > 60) {
        throw new DomainError('VALIDATION_ERROR', 'Category name must be 1–60 characters.');
      }
      const index = snapshot.categories.findIndex((entry) => entry.id === category.id);
      if (index >= 0) snapshot.categories[index] = category;
      else snapshot.categories.push(category);
      return nextVersion(snapshot);
    }

    case 'UPSERT_GROUP': {
      requireAdmin(mutation.role);
      const group: CustomizationGroup = { ...mutation.group, restaurantId: snapshot.restaurant.id };
      const index = snapshot.groups.findIndex((entry) => entry.id === group.id);
      if (index >= 0) snapshot.groups[index] = group;
      else snapshot.groups.push(group);
      return nextVersion(snapshot);
    }

    case 'UPSERT_TABLE': {
      requireAdmin(mutation.role);
      const duplicate = snapshot.tables.some(
        (entry) => entry.tableNumber === mutation.table.tableNumber && entry.id !== mutation.table.id,
      );
      if (duplicate) throw new DomainError('CONFLICT', 'That table number already exists.', 409);
      const existing = snapshot.tables.find((entry) => entry.id === mutation.table.id);
      const table: RestaurantTable = {
        ...mutation.table,
        restaurantId: snapshot.restaurant.id,
        qrCode: mutation.table.qrCode || `olive-kitchen-table-${mutation.table.tableNumber}`,
        qrToken: existing?.qrToken ?? createQrToken(),
      };
      const index = snapshot.tables.findIndex((entry) => entry.id === table.id);
      if (index >= 0) snapshot.tables[index] = table;
      else snapshot.tables.push(table);
      return nextVersion(snapshot);
    }

    case 'DELETE_TABLE': {
      requireAdmin(mutation.role);
      const table = snapshot.tables.find((entry) => entry.id === mutation.tableId);
      if (!table) throw new DomainError('NOT_FOUND', 'Table not found.', 404);
      if (snapshot.sessions.some((session) => session.tableId === table.id && session.status === 'open')) {
        throw new DomainError('CONFLICT', 'Close the active session before removing this table.', 409);
      }
      snapshot.tables = snapshot.tables.filter((entry) => entry.id !== table.id);
      return nextVersion(snapshot);
    }

    case 'CLOSE_SESSION': {
      requireAdmin(mutation.role);
      const session = snapshot.sessions.find((entry) => entry.id === mutation.sessionId);
      if (!session || session.status !== 'open') throw new DomainError('NOT_FOUND', 'Open session not found.', 404);
      const active = snapshot.orders.some(
        (order) => order.sessionId === session.id && ['new', 'preparing', 'ready'].includes(order.status),
      );
      if (active) throw new DomainError('CONFLICT', 'There are still active orders on this table.', 409);

      const bill = sessionBill(snapshot, session.id);
      const forceReason = typeof mutation.forceReason === 'string' ? mutation.forceReason.trim() : '';
      if (bill.amountPaise > 0) {
        if (mutation.role !== 'manager' && mutation.role !== 'owner') {
          throw new DomainError('FORBIDDEN', 'Only a manager or owner can force-close an unpaid table.', 403);
        }
        if (forceReason.length < 5) {
          throw new DomainError(
            mutation.forceReason !== undefined ? 'VALIDATION_ERROR' : 'CONFLICT',
            'Cannot close an unpaid table while an amount is due. Provide a forceReason (min 5 characters) to override.',
            mutation.forceReason !== undefined ? 400 : 409,
          );
        }
      }

      session.status = 'closed';
      session.closedAt = new Date().toISOString();
      session.closedBy = mutation.role;
      if (bill.amountPaise > 0) {
        const cleanReason = forceReason.slice(0, 300);
        session.forceClosedReason = cleanReason;
        session.forceClosedAmountPaise = bill.amountPaise;
        const table = snapshot.tables.find((entry) => entry.id === session.tableId);
        const label = table ? table.label : session.tableId;
        emitNotification(snapshot, {
          event: 'session_force_closed',
          priority: 'urgent',
          title: `Unpaid table force-closed · ${label}`,
          body: `${mutation.role} force-closed ${label} with ${formatINR(bill.amountPaise)} due. Reason: ${cleanReason}`,
          roles: ['owner', 'manager'],
          tableId: session.tableId,
          dedupeKey: `session-force-close:${session.id}`,
        });
      }
      return nextVersion(snapshot);
    }

    case 'UPDATE_SETTINGS': {
      requireAdmin(mutation.role);
      snapshot.restaurant.settings = sanitizeRestaurantSettings(
        snapshot.restaurant.settings,
        mutation.settings,
        snapshot.menuItems.map((item) => item.id),
      );
      return nextVersion(snapshot);
    }

    case 'UPSERT_STAFF': {
      requireAdmin(mutation.role);
      const staff: StaffRecord = { ...mutation.staff, restaurantId: snapshot.restaurant.id };
      const index = snapshot.staff.findIndex((entry) => entry.id === staff.id);
      if (index >= 0) snapshot.staff[index] = staff;
      else snapshot.staff.push(staff);
      return nextVersion(snapshot);
    }

    case 'UPSERT_CUSTOMER': {
      requireAdmin(mutation.role);
      const customer: CustomerRecord = { ...mutation.customer, restaurantId: snapshot.restaurant.id };
      const index = snapshot.customers.findIndex((entry) => entry.id === customer.id);
      if (index >= 0) snapshot.customers[index] = customer;
      else snapshot.customers.push(customer);
      return nextVersion(snapshot);
    }

    case 'SET_MENU_AVAILABILITY': {
      requireAdmin(mutation.role);
      if (!Array.isArray(mutation.itemIds) || mutation.itemIds.length === 0) {
        throw new DomainError('VALIDATION_ERROR', 'Select at least one menu item.');
      }
      if (typeof mutation.available !== 'boolean') {
        throw new DomainError('VALIDATION_ERROR', 'Choose whether selected items are available.');
      }
      const known = new Set(snapshot.menuItems.map((item) => item.id));
      if (!mutation.itemIds.every((id) => known.has(id))) {
        throw new DomainError('NOT_FOUND', 'One or more selected items no longer exist.', 404);
      }
      for (const item of snapshot.menuItems) {
        if (mutation.itemIds.includes(item.id)) item.available = mutation.available;
      }
      return nextVersion(snapshot);
    }

    case 'DUPLICATE_MENU_ITEM': {
      requireAdmin(mutation.role);
      const source = snapshot.menuItems.find((item) => item.id === mutation.itemId);
      if (!source) throw new DomainError('NOT_FOUND', 'Menu item not found.', 404);
      const copy: MenuItem = {
        ...structuredClone(source),
        id: makeId('item'),
        name: `${source.name} (copy)`,
        sortOrder: snapshot.menuItems.length + 1,
        available: false,
      };
      snapshot.menuItems.push(copy);
      return nextVersion(snapshot);
    }

    case 'MARK_NOTIFICATION_READ': {
      if (!['owner', 'manager', 'waiter', 'kitchen', 'customer'].includes(mutation.role)) {
        throw new DomainError('FORBIDDEN_DEMO_ACTION', 'Unknown demo role.', 403);
      }
      let updated = false;
      for (const notification of snapshot.notifications) {
        if (mutation.notificationId && notification.id !== mutation.notificationId) continue;
        if (!notification.readBy.includes(mutation.role)) {
          notification.readBy.push(mutation.role);
          updated = true;
        }
      }
      return updated ? nextVersion(snapshot) : snapshot;
    }

    case 'IDENTIFY_LOYALTY': {
      assertCan(mutation.role, 'loyalty:identify');
      const guestToken = (mutation.guestToken ?? '').trim();
      const name = (mutation.name ?? '').trim();
      const phone = (mutation.phone ?? '').trim();
      if (!guestToken) throw new DomainError('VALIDATION_ERROR', 'A guest token is required.');
      if (!name || name.length > 80) throw new DomainError('VALIDATION_ERROR', 'Enter a name up to 80 characters.');
      if (phone && (phone.length > 24 || !/^[+0-9 ()-]+$/.test(phone))) {
        throw new DomainError('VALIDATION_ERROR', 'Enter a valid phone number or leave it blank.');
      }
      if (!snapshot.restaurant.settings.loyalty.enabled) {
        throw new DomainError('CONFLICT', 'Loyalty is disabled for this restaurant.', 409);
      }
      const existing = snapshot.customers.find(
        (entry) => entry.guestToken === guestToken || (phone && entry.phone === phone),
      );
      const customer: CustomerRecord = existing ?? {
        id: makeId('customer'),
        restaurantId: snapshot.restaurant.id,
        name,
        phone,
        guestToken,
        consentStatus: 'none',
        loyaltyPoints: 0,
        visits: 0,
        lastVisit: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      customer.name = name;
      if (phone) customer.phone = phone;
      customer.guestToken = guestToken;
      customer.restaurantId = snapshot.restaurant.id;
      // Consent is optional and explicit. Absence keeps the existing status.
      if (typeof mutation.consent === 'boolean') {
        customer.loyaltyConsent = mutation.consent;
        customer.loyaltyConsentAt = new Date().toISOString();
        customer.consentStatus = mutation.consent ? 'marketing_opt_in' : 'marketing_opt_out';
      }
      if (!existing) snapshot.customers.push(customer);

      const guestVisits = snapshot.loyaltyActivity
        .filter((entry) => entry.type === 'visit' && entry.guestToken === guestToken)
        .reduce((max, entry) => Math.max(max, entry.visitsAfter), 0);
      customer.visits = Math.max(customer.visits, guestVisits);
      customer.lastVisit = new Date().toISOString();
      for (const activity of snapshot.loyaltyActivity) {
        if (activity.guestToken === guestToken && !activity.customerId) activity.customerId = customer.id;
      }
      return nextVersion(snapshot);
    }

    case 'REDEEM_LOYALTY_REWARD': {
      assertCan(mutation.role, 'admin:manage');
      const settings = snapshot.restaurant.settings.loyalty;
      if (!settings.enabled) throw new DomainError('CONFLICT', 'Loyalty is disabled for this restaurant.', 409);

      const requestedCode = (mutation.code ?? '').trim().toUpperCase();
      let reward = mutation.rewardId
        ? snapshot.loyaltyRewards.find((entry) => entry.id === mutation.rewardId)
        : requestedCode
          ? snapshot.loyaltyRewards.find((entry) => entry.code.toUpperCase() === requestedCode)
          : undefined;

      // Legacy path: redeem by the qualifying visit activity. A reward issued
      // for that visit is used when present so codes stay single-use.
      const activity = mutation.activityId
        ? snapshot.loyaltyActivity.find((entry) => entry.id === mutation.activityId && entry.type === 'visit')
        : undefined;
      if (mutation.activityId && !activity) throw new DomainError('NOT_FOUND', 'Qualifying visit not found.', 404);
      if (!reward && activity) {
        reward = snapshot.loyaltyRewards.find((entry) => entry.sourceActivityId === activity.id);
      }
      if ((mutation.rewardId || requestedCode) && !reward) {
        throw new DomainError('NOT_FOUND', 'Reward code not found. Check the code and try again.', 404);
      }
      if (reward && reward.restaurantId !== snapshot.restaurant.id) {
        throw new DomainError('NOT_FOUND', 'Reward code not found. Check the code and try again.', 404);
      }
      if (activity && activity.restaurantId !== snapshot.restaurant.id) {
        throw new DomainError('NOT_FOUND', 'Qualifying visit not found.', 404);
      }

      // Resolve optional menu item override BEFORE changing any reward status so failures stay atomic.
      let matchedItem = mutation.menuItemId
        ? snapshot.menuItems.find((entry) => entry.id === mutation.menuItemId)
        : undefined;
      if (mutation.menuItemId && !matchedItem) {
        throw new DomainError('VALIDATION_ERROR', 'Selected complimentary menu item not found.', 400);
      }

      // Resolve optional open table session (explicit tableNumber override, or guest's currently open table session).
      const findTargetSession = (guestToken: string, sourceSessionId?: string | null) => {
        if (Number.isInteger(mutation.tableNumber) && (mutation.tableNumber ?? 0) > 0) {
          const table = snapshot.tables.find((entry) => entry.tableNumber === mutation.tableNumber && entry.active);
          if (!table) throw new DomainError('NOT_FOUND', 'Selected table not found.', 404);
          return snapshot.sessions.find((entry) => entry.tableId === table.id && entry.status === 'open') ?? null;
        }
        if (sourceSessionId) {
          const sameSession = snapshot.sessions.find((entry) => entry.id === sourceSessionId && entry.status === 'open');
          if (sameSession) return sameSession;
        }
        if (guestToken) {
          const activeOrder = snapshot.orders.find(
            (entry) =>
              entry.guestToken === guestToken &&
              Boolean(entry.sessionId) &&
              snapshot.sessions.some((s) => s.id === entry.sessionId && s.status === 'open'),
          );
          if (activeOrder?.sessionId) {
            return snapshot.sessions.find((entry) => entry.id === activeOrder.sessionId && entry.status === 'open') ?? null;
          }
        }
        return null;
      };

      if (reward) {
        if (reward.status === 'redeemed' || snapshot.orders.some((o) => o.loyaltyRewardId === reward.id)) {
          throw new DomainError('CONFLICT', 'This reward has already been redeemed.', 409);
        }
        const expired = reward.status === 'expired' || new Date(reward.expiresAt).getTime() <= Date.now();
        if (expired) {
          throw new DomainError('CONFLICT', 'This reward has expired.', 409);
        }

        const source = snapshot.loyaltyActivity.find((entry) => entry.id === reward.sourceActivityId);
        const targetSession = findTargetSession(reward.guestToken, source?.sessionId);
        const customer = reward.customerId
          ? snapshot.customers.find((entry) => entry.id === reward.customerId)
          : reward.guestToken
            ? snapshot.customers.find((entry) => entry.guestToken === reward.guestToken)
            : null;
        if (!matchedItem) {
          const descNorm = reward.description.trim().toLowerCase();
          matchedItem = snapshot.menuItems.find((entry) => entry.available && descNorm.includes(entry.name.toLowerCase()));
        }

        const now = new Date().toISOString();
        const orderNumber = nextOrderNumber(snapshot.orders);
        const pickupCode = targetSession ? '' : `RW-${orderNumber}`;
        const rewardTitle = matchedItem ? `${matchedItem.name} (Loyalty Reward)` : `Loyalty Reward — ${reward.description}`;
        const complimentaryOrder: Order = {
          id: makeId('order'),
          restaurantId: snapshot.restaurant.id,
          tableId: targetSession?.tableId ?? null,
          sessionId: targetSession?.id ?? null,
          fulfilmentMode: targetSession ? 'table' : 'counter',
          customerName: customer?.name ?? (targetSession ? '' : 'Loyalty guest'),
          pickupCode,
          isComplimentary: true,
          loyaltyRewardId: reward.id,
          loyaltyRewardCode: reward.code,
          guestToken: reward.guestToken,
          orderNumber,
          status: 'new',
          paymentStatus: 'paid',
          delayed: false,
          estimatedMinutes: matchedItem?.preparationMinutes ?? 10,
          subtotalPaise: 0,
          taxPaise: 0,
          serviceChargePaise: 0,
          totalPaise: 0,
          notes: `Complimentary loyalty reward (${reward.code})${mutation.note?.trim() ? ` · ${mutation.note.trim()}` : ''}`.slice(0, 300),
          createdAt: now,
          startedPreparingAt: null,
          readyAt: null,
          servedAt: null,
          receivedAt: null,
          servedResponse: null,
          servedResponseAt: null,
          closedAt: null,
          cancelledAt: null,
          cancelledBy: null,
          items: [
            {
              id: makeId('orderitem'),
              menuItemId: matchedItem?.id ?? 'loyalty_reward',
              name: rewardTitle,
              description: reward.description,
              imageUrl: matchedItem?.imageUrl ?? '/menu/dessert.svg',
              quantity: 1,
              unitPricePaise: 0,
              options: [],
              notes: `Complimentary loyalty reward · Code ${reward.code}`,
              lineTotalPaise: 0,
            },
          ],
        };

        reward.status = 'redeemed';
        reward.redeemedAt = now;
        reward.redeemedBy = mutation.role === 'owner' || mutation.role === 'manager' ? mutation.role : null;
        reward.redeemedOrderId = complimentaryOrder.id;
        reward.note = mutation.note?.slice(0, 160) ?? '';

        snapshot.orders.unshift(complimentaryOrder);

        const redemption: LoyaltyActivity = {
          id: makeId('loyalty'),
          restaurantId: snapshot.restaurant.id,
          customerId: reward.customerId,
          guestToken: reward.guestToken,
          sessionId: complimentaryOrder.sessionId ?? source?.sessionId ?? '',
          orderId: complimentaryOrder.id,
          type: 'redemption',
          eventKey: `redemption:${reward.id}`,
          visitsAfter: source?.visitsAfter ?? loyaltyVisitCount(snapshot, {
            customerId: reward.customerId,
            guestToken: reward.guestToken,
          }),
          rewardDescription: reward.description,
          note: mutation.note?.slice(0, 160) ?? '',
          redeemedActivityId: reward.sourceActivityId,
          rewardId: reward.id,
          redeemedOrderId: complimentaryOrder.id,
          createdAt: now,
        };
        snapshot.loyaltyActivity.unshift(redemption);

        emitNotification(snapshot, {
          event: 'order_new',
          title: `Loyalty ticket #${complimentaryOrder.orderNumber}`,
          body: `${orderLocationLabel(snapshot, complimentaryOrder)} · Complimentary ${reward.description} (${reward.code})`,
          priority: 'high',
          roles: ['owner', 'manager', 'kitchen'],
          tableId: complimentaryOrder.tableId,
          orderId: complimentaryOrder.id,
          dedupeKey: `loyalty-ticket:${reward.id}`,
        });
        return nextVersion(snapshot);
      }

      // Fallback for threshold changes made after visits were recorded: still
      // enforce the earned-vs-redeemed arithmetic before creating a redemption.
      if (!activity) throw new DomainError('VALIDATION_ERROR', 'Provide a reward code or a qualifying visit.', 400);
      const threshold = Math.max(2, settings.eligibleVisits);
      const identity = loyaltyIdentity({ customerId: activity.customerId, guestToken: activity.guestToken });
      const totalVisits = loyaltyVisitCount(snapshot, identity);
      const redemptions = loyaltyRedemptionCount(snapshot, identity);
      if (totalVisits < threshold) {
        throw new DomainError('CONFLICT', 'This visit has not reached the reward threshold.', 409);
      }
      if (redemptions >= Math.floor(totalVisits / threshold)) {
        throw new DomainError('CONFLICT', 'No unredeemed reward is available for this guest.', 409);
      }
      const alreadyRedeemed = snapshot.loyaltyActivity.some(
        (entry) => entry.type === 'redemption' && entry.redeemedActivityId === activity.id,
      );
      if (alreadyRedeemed) throw new DomainError('CONFLICT', 'This reward has already been redeemed.', 409);

      const now = new Date().toISOString();
      const targetSession = findTargetSession(activity.guestToken, activity.sessionId);
      const orderNumber = nextOrderNumber(snapshot.orders);
      const complimentaryOrder: Order = {
        id: makeId('order'),
        restaurantId: snapshot.restaurant.id,
        tableId: targetSession?.tableId ?? null,
        sessionId: targetSession?.id ?? null,
        fulfilmentMode: targetSession ? 'table' : 'counter',
        customerName: targetSession ? '' : 'Loyalty guest',
        pickupCode: targetSession ? '' : `RW-${orderNumber}`,
        isComplimentary: true,
        loyaltyRewardId: null,
        loyaltyRewardCode: null,
        guestToken: activity.guestToken,
        orderNumber,
        status: 'new',
        paymentStatus: 'paid',
        delayed: false,
        estimatedMinutes: matchedItem?.preparationMinutes ?? 10,
        subtotalPaise: 0,
        taxPaise: 0,
        serviceChargePaise: 0,
        totalPaise: 0,
        notes: `Complimentary loyalty reward${mutation.note?.trim() ? ` · ${mutation.note.trim()}` : ''}`.slice(0, 300),
        createdAt: now,
        startedPreparingAt: null,
        readyAt: null,
        servedAt: null,
        receivedAt: null,
        servedResponse: null,
        servedResponseAt: null,
        closedAt: null,
        cancelledAt: null,
        cancelledBy: null,
        items: [
          {
            id: makeId('orderitem'),
            menuItemId: matchedItem?.id ?? 'loyalty_reward',
            name: matchedItem ? `${matchedItem.name} (Loyalty Reward)` : `Loyalty Reward — ${settings.rewardDescription}`,
            description: settings.rewardDescription,
            imageUrl: matchedItem?.imageUrl ?? '/menu/dessert.svg',
            quantity: 1,
            unitPricePaise: 0,
            options: [],
            notes: 'Complimentary loyalty reward',
            lineTotalPaise: 0,
          },
        ],
      };
      snapshot.orders.unshift(complimentaryOrder);

      const legacyRedemption: LoyaltyActivity = {
        id: makeId('loyalty'),
        restaurantId: snapshot.restaurant.id,
        customerId: activity.customerId,
        guestToken: activity.guestToken,
        sessionId: complimentaryOrder.sessionId ?? activity.sessionId,
        orderId: complimentaryOrder.id,
        type: 'redemption',
        eventKey: `redemption:${activity.id}`,
        visitsAfter: activity.visitsAfter,
        rewardDescription: settings.rewardDescription,
        note: mutation.note?.slice(0, 160) ?? '',
        redeemedActivityId: activity.id,
        redeemedOrderId: complimentaryOrder.id,
        createdAt: now,
      };
      snapshot.loyaltyActivity.unshift(legacyRedemption);
      emitNotification(snapshot, {
        event: 'order_new',
        title: `Loyalty ticket #${complimentaryOrder.orderNumber}`,
        body: `${orderLocationLabel(snapshot, complimentaryOrder)} · Complimentary ${settings.rewardDescription}`,
        priority: 'high',
        roles: ['owner', 'manager', 'kitchen'],
        tableId: complimentaryOrder.tableId,
        orderId: complimentaryOrder.id,
        dedupeKey: `loyalty-ticket-legacy:${activity.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'REQUEST_CASH_PAYMENT': {
      assertCan(mutation.role, 'order:payment');
      const settings = snapshot.restaurant.settings.payments;
      if (!settings.cashEnabled) {
        throw new DomainError('CONFLICT', 'Cash payment is not enabled for this restaurant.', 409);
      }

      let targetSessionId: string | null = null;
      let targetTableId: string | null = null;
      let payable: Order[] = [];

      if (mutation.sessionId) {
        const session = snapshot.sessions.find((entry) => entry.id === mutation.sessionId);
        if (!session || session.status !== 'open') {
          throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
        }
        targetSessionId = session.id;
        targetTableId = session.tableId;
        const existing = snapshot.payments.find(
          (payment) => payment.method === 'cash' && payment.status === 'pending' && payment.sessionId === session.id,
        );
        if (existing) return snapshot;
        payable = payableSessionOrders(snapshot, session.id);
      } else if (mutation.orderId) {
        const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
        if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
        targetSessionId = order.sessionId ?? null;
        targetTableId = order.tableId ?? null;
        if (targetSessionId) {
          const session = snapshot.sessions.find((entry) => entry.id === targetSessionId && entry.status === 'open');
          if (!session) throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
          const existing = snapshot.payments.find(
            (payment) => payment.method === 'cash' && payment.status === 'pending' && payment.sessionId === session.id,
          );
          if (existing) return snapshot;
          payable = payableSessionOrders(snapshot, session.id);
        } else {
          const existing = snapshot.payments.find(
            (payment) => payment.method === 'cash' && payment.status === 'pending' && payment.orderId === order.id,
          );
          if (existing) return snapshot;
          payable = payableOrderForDirectBill(snapshot, order.id);
        }
      } else {
        throw new DomainError('VALIDATION_ERROR', 'A table session or order is required.');
      }

      if (payable.length === 0) {
        throw new DomainError('CONFLICT', 'This bill is settled or already has a payment in progress.', 409);
      }
      const now = new Date().toISOString();
      const amountPaise = payable.reduce((sum, order) => sum + order.totalPaise, 0);
      if (amountPaise <= 0) {
        throw new DomainError('CONFLICT', 'This complimentary order requires no payment.', 409);
      }
      const payment: Payment = {
        id: makeId('payment'),
        restaurantId: snapshot.restaurant.id,
        orderId: payable[0].id,
        method: 'cash',
        amountPaise,
        tipPaise: 0,
        status: 'pending',
        transactionReference: `CASH-${Math.floor(100000 + Math.random() * 899999)}`,
        createdAt: now,
        confirmedAt: null,
        sessionId: targetSessionId,
        receiptNumber: `TF-CASH-${Math.floor(100000 + Math.random() * 899999)}`,
        reconciliationState: 'not_required',
        cashConfirmedBy: null,
      };
      snapshot.payments.unshift(payment);
      for (const order of payable) order.paymentStatus = 'cash_pending';
      const label = orderLocationLabel(snapshot, payable[0]);
      emitNotification(snapshot, {
        event: 'payment_pending',
        title: `Cash payment requested · ${label}`,
        body: `${formatINR(amountPaise)} is due in cash. Confirm receipt from the admin dashboard once collected.`,
        priority: 'high',
        roles: ['owner', 'manager'],
        tableId: targetTableId,
        orderId: payable[0].id,
        dedupeKey: `cash-request:${payment.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'CONFIRM_CASH_PAYMENT': {
      requireAdmin(mutation.role);
      const payment = snapshot.payments.find((entry) => entry.id === mutation.paymentId);
      if (!payment) throw new DomainError('NOT_FOUND', 'Cash payment not found.', 404);
      if (payment.method !== 'cash') {
        throw new DomainError('VALIDATION_ERROR', 'Only a cash payment can be confirmed here.', 400);
      }
      // Double confirmation is idempotent.
      if (payment.status === 'succeeded') return snapshot;
      if (payment.status !== 'pending') {
        throw new DomainError('CONFLICT', 'This cash payment is no longer awaiting confirmation.', 409);
      }
      const now = new Date().toISOString();
      payment.status = 'succeeded';
      payment.confirmedAt = now;
      payment.cashConfirmedBy = mutation.role === 'owner' || mutation.role === 'manager' ? mutation.role : null;
      const orders = payment.sessionId
        ? snapshot.orders.filter((order) => order.sessionId === payment.sessionId && order.paymentStatus === 'cash_pending')
        : snapshot.orders.filter((order) => order.id === payment.orderId && order.paymentStatus === 'cash_pending');
      for (const order of orders) order.paymentStatus = 'paid';
      for (const order of orders) recordVisitForPaidClosedOrder(snapshot, order);
      const targetOrder = orders[0] ?? snapshot.orders.find((entry) => entry.id === payment.orderId);
      const label = targetOrder ? orderLocationLabel(snapshot, targetOrder) : 'table';
      emitNotification(snapshot, {
        event: 'payment_success',
        title: `Cash received · ${label}`,
        body: `Receipt ${payment.receiptNumber} for ${formatINR(payment.amountPaise)} was confirmed by ${mutation.role}.`,
        roles: ['owner', 'manager'],
        tableId: targetOrder?.tableId ?? null,
        orderId: targetOrder?.id ?? payment.orderId,
        dedupeKey: `cash-confirmed:${payment.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'CREATE_PAYMENT_INTENT': {
      assertCan(mutation.role, 'order:payment');
      const configured = snapshot.restaurant.settings.payments;
      if (configured.provider === 'none') {
        throw new DomainError('CONFLICT', 'Payments are not configured for this restaurant.', 409);
      }
      if (configured.mode !== 'sandbox' || mutation.gateway !== configured.provider) {
        throw new DomainError('CONFLICT', 'Only the configured sandbox gateway can be used.', 409);
      }
      if (!Number.isInteger(mutation.tipPaise) || mutation.tipPaise < 0 || mutation.tipPaise > 100_000) {
        throw new DomainError('VALIDATION_ERROR', 'Tip must be a non-negative amount under ₹1,000.');
      }
      const tipPaise = snapshot.restaurant.settings.tippingEnabled ? mutation.tipPaise : 0;

      let resolvedSessionId: string | null = null;
      let resolvedOrderId: string | null = null;
      let resolvedTableId: string | null = null;
      let payable: Order[] = [];

      if (mutation.sessionId) {
        const session = snapshot.sessions.find((entry) => entry.id === mutation.sessionId);
        if (!session || session.status !== 'open') {
          throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
        }
        resolvedSessionId = session.id;
        resolvedTableId = session.tableId;
        payable = payableSessionOrders(snapshot, session.id);
      } else if (mutation.orderId) {
        const order = snapshot.orders.find((entry) => entry.id === mutation.orderId);
        if (!order) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
        if (order.sessionId) {
          const session = snapshot.sessions.find((entry) => entry.id === order.sessionId && entry.status === 'open');
          if (!session) throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
          resolvedSessionId = session.id;
          resolvedTableId = session.tableId;
          payable = payableSessionOrders(snapshot, session.id);
        } else {
          resolvedOrderId = order.id;
          resolvedTableId = order.tableId ?? null;
          payable = payableOrderForDirectBill(snapshot, order.id);
        }
      } else {
        throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
      }

      if (!mutation.gatewayOrderId?.trim()) {
        throw new DomainError('VALIDATION_ERROR', 'A gateway order reference is required.');
      }
      if (!Number.isInteger(mutation.expectedAmountPaise) || mutation.expectedAmountPaise < 100) {
        throw new DomainError('VALIDATION_ERROR', 'The bill must be at least ₹1.', 400);
      }
      if (snapshot.paymentIntents.some((intent) => intent.gatewayOrderId === mutation.gatewayOrderId && intent.status !== 'failed')) {
        throw new DomainError('CONFLICT', 'This payment request already exists.', 409);
      }
      if (payable.length === 0) {
        throw new DomainError('CONFLICT', 'This bill is settled or already has a payment in progress.', 409);
      }
      const amountPaise = payable.reduce((sum, order) => sum + order.totalPaise, 0) + tipPaise;
      if (mutation.expectedAmountPaise !== amountPaise) {
        throw new DomainError('CONFLICT', 'The bill changed while payment was starting. Please retry.', 409, {
          expectedPaise: amountPaise,
          receivedPaise: mutation.expectedAmountPaise,
        });
      }
      const nowIso = new Date().toISOString();
      const intent: PaymentIntent = {
        id: makeId('intent'),
        restaurantId: snapshot.restaurant.id,
        sessionId: resolvedSessionId,
        orderId: resolvedOrderId,
        orderIds: payable.map((order) => order.id),
        amountPaise,
        tipPaise,
        gateway: mutation.gateway,
        gatewayOrderId: mutation.gatewayOrderId,
        status: 'created',
        attempts: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
        confirmedAt: null,
        failureReason: '',
        receiptNumber: `TF-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`,
        processedEventIds: [],
        checkoutKeyId: mutation.checkoutKeyId,
      };
      snapshot.paymentIntents.unshift(intent);
      for (const order of payable) order.paymentStatus = 'pending';
      const label = orderLocationLabel(snapshot, payable[0]);
      emitNotification(snapshot, {
        event: 'payment_pending',
        title: `Payment started · ${label}`,
        body: `A sandbox payment for ${formatINR(intent.amountPaise)} is awaiting verification.`,
        roles: ['owner', 'manager'],
        tableId: resolvedTableId,
        orderId: payable[0].id,
        dedupeKey: `payment-pending:${intent.id}`,
      });
      return nextVersion(snapshot);
    }

    case 'APPLY_PAYMENT_EVENT': {
      const intent = snapshot.paymentIntents.find((entry) => entry.id === mutation.intentId);
      if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
      if (intent.processedEventIds.includes(mutation.eventId)) return nextVersion(snapshot);
      if (mutation.amountPaise !== intent.amountPaise) {
        throw new DomainError('VALIDATION_ERROR', 'Gateway amount does not match the server-calculated bill.', 400, {
          expectedPaise: intent.amountPaise,
          receivedPaise: mutation.amountPaise,
        });
      }
      if (intent.status === 'succeeded' || intent.status === 'cancelled' || intent.status === 'refunded') {
        intent.processedEventIds.push(mutation.eventId);
        return nextVersion(snapshot);
      }
      // Out-of-order delivery: a stale pending event must not revive a failed attempt.
      if (intent.status === 'failed' && mutation.status === 'pending') {
        intent.processedEventIds.push(mutation.eventId);
        return nextVersion(snapshot);
      }

      const nowIso = new Date().toISOString();
      intent.processedEventIds.push(mutation.eventId);
      intent.updatedAt = nowIso;
      intent.status = mutation.status;
      const orders = snapshot.orders.filter((order) => intent.orderIds.includes(order.id));
      if (orders.length === 0) {
        throw new DomainError('CONFLICT', 'The orders for this payment no longer exist.', 409);
      }
      const label = orderLocationLabel(snapshot, orders[0]);

      if (mutation.status === 'succeeded') {
        intent.confirmedAt = nowIso;
        for (const order of orders) order.paymentStatus = 'paid';
        for (const order of orders) recordVisitForPaidClosedOrder(snapshot, order);
        const payment: Payment = {
          id: makeId('payment'),
          restaurantId: snapshot.restaurant.id,
          orderId: orders[0].id,
          method: 'gateway_sandbox',
          amountPaise: intent.amountPaise,
          tipPaise: intent.tipPaise,
          status: 'succeeded',
          transactionReference: intent.receiptNumber,
          createdAt: nowIso,
          confirmedAt: nowIso,
          intentId: intent.id,
          sessionId: intent.sessionId,
          receiptNumber: intent.receiptNumber,
          reconciliationState: 'matched',
          gatewayReference: mutation.gatewayReference ?? '',
        };
        snapshot.payments.unshift(payment);
        emitNotification(snapshot, {
          event: 'payment_success',
          title: `Payment verified · ${label}`,
          body: `Receipt ${intent.receiptNumber} for ${formatINR(intent.amountPaise)}.`,
          roles: ['owner', 'manager'],
          tableId: orders[0].tableId ?? null,
          orderId: orders[0].id,
          dedupeKey: `payment-success:${intent.id}`,
        });
      } else if (mutation.status === 'failed') {
        intent.failureReason = mutation.failureReason ?? 'Payment failed at the gateway.';
        for (const order of orders) order.paymentStatus = 'failed';
        const payment: Payment = {
          id: makeId('payment'),
          restaurantId: snapshot.restaurant.id,
          orderId: orders[0].id,
          method: 'gateway_sandbox',
          amountPaise: intent.amountPaise,
          tipPaise: intent.tipPaise,
          status: 'failed',
          transactionReference: intent.gatewayOrderId,
          createdAt: nowIso,
          confirmedAt: null,
          intentId: intent.id,
          sessionId: intent.sessionId,
          reconciliationState: 'not_required',
          gatewayReference: mutation.gatewayReference ?? '',
        };
        snapshot.payments.unshift(payment);
        emitNotification(snapshot, {
          event: 'payment_failure',
          title: `Payment failed · ${label}`,
          body: `${intent.failureReason} The guest can retry.`,
          roles: ['owner', 'manager'],
          tableId: orders[0].tableId ?? null,
          orderId: orders[0].id,
          dedupeKey: `payment-failed:${mutation.eventId}`,
        });
      } else {
        for (const order of orders) order.paymentStatus = 'pending';
        emitNotification(snapshot, {
          event: 'payment_pending',
          title: `Payment still pending · ${label}`,
          body: `Gateway has not confirmed the charge yet. Do not serve as paid.`,
          roles: ['owner', 'manager'],
          tableId: orders[0].tableId ?? null,
          orderId: orders[0].id,
          dedupeKey: `payment-pending:${mutation.eventId}`,
        });
      }
      return nextVersion(snapshot);
    }

    case 'CANCEL_PAYMENT_INTENT': {
      assertCan(mutation.role, 'order:payment');
      const intent = snapshot.paymentIntents.find((entry) => entry.id === mutation.intentId);
      if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
      if (intent.status === 'cancelled') return nextVersion(snapshot);
      if (intent.status !== 'created') {
        throw new DomainError('CONFLICT', 'Only an unsubmitted payment request can be cancelled.', 409);
      }
      intent.status = 'cancelled';
      intent.updatedAt = new Date().toISOString();
      intent.failureReason = (mutation.reason ?? 'Checkout dismissed before payment.').slice(0, 200);
      for (const order of snapshot.orders) {
        if (intent.orderIds.includes(order.id) && order.paymentStatus === 'pending') {
          order.paymentStatus = 'unpaid';
        }
      }
      return nextVersion(snapshot);
    }

    case 'REFUND_PAYMENT': {
      requireAdmin(mutation.role);
      const intent = snapshot.paymentIntents.find((entry) => entry.id === mutation.intentId);
      if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
      if (intent.status !== 'succeeded' && intent.status !== 'refunded') {
        throw new DomainError('CONFLICT', 'Only a settled payment can be refunded.', 409);
      }
      const amountPaise = Math.round(Number(mutation.amountPaise));
      const alreadyRefunded = intent.refundedPaise ?? 0;
      const remaining = intent.amountPaise - alreadyRefunded;
      if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
        throw new DomainError('VALIDATION_ERROR', 'Refund amount must be a positive integer in paise.');
      }
      if (amountPaise > remaining) {
        throw new DomainError('VALIDATION_ERROR', 'Refund exceeds the remaining settled amount.', 400, {
          remainingPaise: remaining,
        });
      }
      const nowIso = new Date().toISOString();
      const refund = {
        id: makeId('refund'),
        amountPaise,
        reason: (mutation.reason ?? '').slice(0, 200),
        gatewayRefundId: (mutation.gatewayRefundId ?? '').slice(0, 120),
        createdAt: nowIso,
        createdBy: mutation.role as StaffRole,
      };
      intent.refunds = [...(intent.refunds ?? []), refund];
      intent.refundedPaise = alreadyRefunded + amountPaise;
      intent.updatedAt = nowIso;
      const fullyRefunded = intent.refundedPaise >= intent.amountPaise;
      if (fullyRefunded) {
        intent.status = 'refunded';
        intent.confirmedAt = intent.confirmedAt ?? nowIso;
      }
      for (const order of snapshot.orders) {
        if (!intent.orderIds.includes(order.id)) continue;
        order.paymentStatus = fullyRefunded ? 'refunded' : 'paid';
      }
      for (const payment of snapshot.payments) {
        if (payment.intentId !== intent.id) continue;
        payment.refundedPaise = (payment.refundedPaise ?? 0) + amountPaise;
        if (fullyRefunded) payment.status = 'refunded';
      }
      emitNotification(snapshot, {
        event: 'payment_success',
        title: fullyRefunded ? 'Payment refunded in full' : 'Partial refund recorded',
        body: `${formatINR(amountPaise)} refunded against receipt ${intent.receiptNumber}.`,
        roles: ['owner', 'manager'],
        dedupeKey: `refund:${refund.id}`,
      });
      return nextVersion(snapshot);
    }

    default: {
      const exhaustive: never = mutation;
      throw new DomainError('VALIDATION_ERROR', `Unknown mutation: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export { DEMO_RESTAURANT_ID };
