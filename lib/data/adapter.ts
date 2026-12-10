import { estimateOrderMinutes } from '@/lib/domain/eta';
import { applyAutomations } from '@/lib/domain/operations';
import { normalizeFulfilmentModes } from '@/lib/domain/rules';
import { createSeedSnapshot } from '@/lib/domain/seed';
import type { Snapshot } from '@/lib/domain/types';
import type { Mutation } from '@/lib/domain/reducer';
import { isThemePresetId, themeForPreset } from '@/lib/theme/presets';

export interface DataAdapter {
  readonly name: 'local' | 'supabase';
  getSnapshot(): Promise<Snapshot>;
  apply(mutation: Mutation): Promise<Snapshot>;
}

export function withAdapterState(snapshot: Snapshot, name: 'local' | 'supabase'): Snapshot {
  return { ...snapshot, adapter: name, generatedAt: new Date().toISOString() };
}

export function normalizeSnapshot(value: Snapshot): Snapshot {
  const seed = createSeedSnapshot();
  const defaults = seed.restaurant;
  const restaurant = value.restaurant ?? defaults;
  const menuItems = value.menuItems ?? [];
  const storedSettings = restaurant.settings ?? defaults.settings;
  const themePreset = isThemePresetId(restaurant.themePreset) ? restaurant.themePreset : 'neutral';
  return {
    ...value,
    restaurant: {
      ...defaults,
      ...restaurant,
      businessType: restaurant.businessType ?? defaults.businessType,
      fulfilmentModes: normalizeFulfilmentModes(
        restaurant.businessType ?? defaults.businessType,
        restaurant.fulfilmentModes ?? defaults.fulfilmentModes,
      ),
      themePreset,
      theme: themeForPreset(themePreset),
      settings: {
        ...defaults.settings,
        ...storedSettings,
        wifi: { ...defaults.settings.wifi, ...(storedSettings.wifi ?? {}) },
        loyalty: { ...defaults.settings.loyalty, ...(storedSettings.loyalty ?? {}) },
        specials: { ...defaults.settings.specials, ...(storedSettings.specials ?? {}) },
        operations: { ...defaults.settings.operations, ...(storedSettings.operations ?? {}) },
        payments: { ...defaults.settings.payments, ...(storedSettings.payments ?? {}) },
      },
    },
    orders: (value.orders ?? []).map((order) => ({
      ...order,
      tableId: order.tableId ?? null,
      sessionId: order.sessionId ?? null,
      fulfilmentMode: order.fulfilmentMode ?? 'table',
      estimatedMinutes: estimateOrderMinutes(order, menuItems),
      receivedAt: order.receivedAt ?? null,
      servedResponse:
        order.servedResponse ??
        (order.status === 'received' || order.status === 'closed' ? 'received' : null),
      servedResponseAt: order.servedResponseAt ?? order.receivedAt ?? null,
    })),
    paymentIntents: value.paymentIntents ?? [],
    notifications: value.notifications ?? [],
    loyaltyActivity: value.loyaltyActivity ?? [],
    loyaltyRewards: value.loyaltyRewards ?? [],
    pairings: (value.pairings ?? []).filter((pairing) => {
      const ids = new Set((value.menuItems ?? []).map((item) => item.id));
      return ids.has(pairing.menuItemId) && ids.has(pairing.recommendedMenuItemId);
    }),
    recommendationEvents: value.recommendationEvents ?? [],
    assistance: (value.assistance ?? []).map((request) => ({
      ...request,
      escalatedAt: request.escalatedAt ?? null,
    })),
  };
}

/** Normalisation plus time-based automations, applied on every adapter read. */
export function liveSnapshot(value: Snapshot): Snapshot {
  const snapshot = normalizeSnapshot(value);
  applyAutomations(snapshot);
  return snapshot;
}

export function initialSnapshot(): Snapshot {
  return createSeedSnapshot();
}
