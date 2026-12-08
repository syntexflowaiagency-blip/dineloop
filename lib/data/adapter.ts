import { estimateOrderMinutes } from '@/lib/domain/eta';
import { applyAutomations } from '@/lib/domain/operations';
import { normalizeFulfilmentModes } from '@/lib/domain/rules';
import { createSeedSnapshot } from '@/lib/domain/seed';
import type { Snapshot } from '@/lib/domain/types';
import type { Mutation } from '@/lib/domain/reducer';
import { FIXED_THEME } from '@/lib/setup/colors';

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
      theme: { ...FIXED_THEME },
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
