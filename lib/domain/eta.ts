import type { MenuItem } from './types';

type TimedLine = { menuItemId: string; quantity: number };

export const DEFAULT_PREP_MINUTES = 10;
export const MAX_ETA_MINUTES = 45;

/**
 * Deterministic preparation estimate. The slowest dish sets the base and extra
 * portions of that dish add a small buffer, so a table with several items never
 * shows an unrealistic "5 minute" promise.
 */
export function estimateOrderMinutes(
  order: { items: TimedLine[]; estimatedMinutes?: number | null },
  menuItems: MenuItem[],
): number {
  if (typeof order.estimatedMinutes === 'number' && Number.isFinite(order.estimatedMinutes) && order.estimatedMinutes > 0) {
    return Math.round(order.estimatedMinutes);
  }
  const prepTimes = order.items.map((item) => {
    const menuItem = menuItems.find((entry) => entry.id === item.menuItemId);
    return menuItem?.preparationMinutes ?? DEFAULT_PREP_MINUTES;
  });
  const slowest = Math.max(DEFAULT_PREP_MINUTES, ...prepTimes);
  const largestQuantity = Math.max(1, ...order.items.map((item) => item.quantity));
  const buffer = Math.min(12, Math.max(0, largestQuantity - 1) * 2);
  return Math.min(MAX_ETA_MINUTES, Math.max(5, Math.ceil(slowest) + buffer));
}

export interface EtaProgress {
  totalMinutes: number;
  remainingMinutes: number;
  elapsedMinutes: number;
  percent: number;
  etaAt: string;
}

export function orderEta(
  order: { items: TimedLine[]; estimatedMinutes?: number | null; createdAt: string },
  menuItems: MenuItem[],
  now = Date.now(),
): EtaProgress {
  const totalMinutes = estimateOrderMinutes(order, menuItems);
  const created = new Date(order.createdAt).getTime();
  const etaAt = new Date(created + totalMinutes * 60_000).toISOString();
  const elapsedMs = Math.max(0, now - created);
  return {
    totalMinutes,
    etaAt,
    remainingMinutes: Math.max(0, Math.ceil((new Date(etaAt).getTime() - now) / 60_000)),
    elapsedMinutes: Math.floor(elapsedMs / 60_000),
    percent: Math.min(100, Math.max(0, Math.round((elapsedMs / (totalMinutes * 60_000)) * 100))),
  };
}
