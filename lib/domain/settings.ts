import type { RestaurantSettings } from './types';

function text(value: unknown, fallback: string, max = 500) {
  return typeof value === 'string' ? value.slice(0, max) : fallback;
}

function integer(value: unknown, fallback: number, min: number, max: number) {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

/** Only http(s) links (and optional WIFI: shortcuts) are stored, never javascript: URLs. */
function safeLink(value: unknown, fallback: string, allowWifi = false) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, 500);
  if (!trimmed) return '';
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) return trimmed;
  if (allowWifi && /^WIFI:[^\s]+$/i.test(trimmed)) return trimmed;
  return fallback;
}

function idList(value: unknown, knownIds: Set<string>, fallback: string[]) {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  return value.filter((entry): entry is string => {
    if (typeof entry !== 'string' || !knownIds.has(entry) || seen.has(entry)) return false;
    seen.add(entry);
    return true;
  });
}

/**
 * Admin settings are accepted as a complete object from the settings screen,
 * but every field is clamped here so a malformed payload cannot corrupt money
 * or automation rules. Nested objects are merged with the current snapshot.
 */
export function sanitizeRestaurantSettings(
  base: RestaurantSettings,
  incoming: Partial<RestaurantSettings> | null | undefined,
  menuItemIds: string[] = [],
): RestaurantSettings {
  if (!incoming || typeof incoming !== 'object') return base;
  const known = new Set(menuItemIds);
  const wifi = { ...base.wifi, ...(incoming.wifi ?? {}) };
  const loyalty = { ...base.loyalty, ...(incoming.loyalty ?? {}) };
  const specials = { ...base.specials, ...(incoming.specials ?? {}) };
  const operations = { ...base.operations, ...(incoming.operations ?? {}) };
  const payments = { ...base.payments, ...(incoming.payments ?? {}) };

  const eligibleVisits = integer(loyalty.eligibleVisits, base.loyalty.eligibleVisits, 2, 50);
  const rewardExpiryDays = integer(
    (loyalty as { rewardExpiryDays?: unknown }).rewardExpiryDays,
    (base.loyalty as { rewardExpiryDays?: number }).rewardExpiryDays ?? 14,
    1,
    365,
  );
  const loyaltyEnabled = flag(loyalty.enabled, base.loyalty.enabled);
  const delayGraceMinutes = integer(operations.delayGraceMinutes, base.operations.delayGraceMinutes, 0, 120);
  const assistanceResponseThresholdMinutes = integer(
    operations.assistanceResponseThresholdMinutes,
    base.operations.assistanceResponseThresholdMinutes,
    1,
    120,
  );
  const provider = ['none', 'razorpay_sandbox', 'local_simulator'].includes(payments.provider)
    ? payments.provider
    : base.payments.provider;

  return {
    taxBps: integer(incoming.taxBps, base.taxBps, 0, 3000),
    taxBreakup: incoming.taxBreakup === 'igst'
      ? 'igst'
      : incoming.taxBreakup === 'cgst_sgst'
        ? 'cgst_sgst'
        : base.taxBreakup ?? 'cgst_sgst',
    serviceChargeBps: integer(incoming.serviceChargeBps, base.serviceChargeBps, 0, 3000),
    tippingEnabled: flag(incoming.tippingEnabled, base.tippingEnabled),
    loyaltyEnabled,
    feedbackEnabled: flag(incoming.feedbackEnabled, base.feedbackEnabled),
    soundAlertsDefault: flag(incoming.soundAlertsDefault, base.soundAlertsDefault),
    reviewUrl: safeLink(incoming.reviewUrl, base.reviewUrl),
    wifi: {
      enabled: flag(wifi.enabled, base.wifi.enabled),
      ssid: text(wifi.ssid, base.wifi.ssid, 120),
      password: text(wifi.password, base.wifi.password, 120),
      instructions: text(wifi.instructions, base.wifi.instructions, 500),
      shortcutUrl: safeLink(wifi.shortcutUrl, base.wifi.shortcutUrl, true),
    },
    loyalty: {
      enabled: loyaltyEnabled,
      eligibleVisits,
      rewardDescription: text(loyalty.rewardDescription, base.loyalty.rewardDescription, 200),
      rewardExpiryDays,
      qualifyingEvent: 'order_closed',
    },
    specials: {
      featuredMenuItemId: known.has(specials.featuredMenuItemId) ? specials.featuredMenuItemId : '',
      todaySpecialMenuItemId: known.has(specials.todaySpecialMenuItemId) ? specials.todaySpecialMenuItemId : '',
      todaySpecialLabel: text(specials.todaySpecialLabel, base.specials.todaySpecialLabel, 80),
      recommendationMenuItemIds: idList(specials.recommendationMenuItemIds, known, base.specials.recommendationMenuItemIds),
      addOnMenuItemIds: idList(specials.addOnMenuItemIds, known, base.specials.addOnMenuItemIds),
    },
    operations: {
      delayDetectionEnabled: flag(operations.delayDetectionEnabled, base.operations.delayDetectionEnabled),
      delayGraceMinutes,
      assistanceResponseThresholdMinutes,
      orderingPaused: flag(operations.orderingPaused, Boolean(base.operations.orderingPaused)),
      orderingPausedMessage: text(operations.orderingPausedMessage, base.operations.orderingPausedMessage ?? '', 200),
    },
    payments: {
      provider,
      upiEnabled: flag(payments.upiEnabled, base.payments.upiEnabled),
      cashEnabled: flag((payments as { cashEnabled?: unknown }).cashEnabled, (base.payments as { cashEnabled?: boolean }).cashEnabled ?? true),
      mode: 'sandbox',
    },
  };
}
