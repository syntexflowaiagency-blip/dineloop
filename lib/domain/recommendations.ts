import type { MenuItem, PairingSource, Snapshot } from './types';

export type RecommendationReason = 'curated' | PairingSource | 'featured';

export interface Recommendation {
  item: MenuItem;
  score: number;
  reason: RecommendationReason;
}

export interface RecommendationOptions {
  /** Menu item IDs currently in the cart. Contextual pairs are boosted. */
  cartMenuItemIds?: string[];
  /** IDs that must never be suggested (e.g. already shown elsewhere). */
  excludeMenuItemIds?: string[];
  /** Hard cap. The product rule is four; larger values are clamped to four. */
  limit?: number;
  /** Owner-curated items are included by default and always rank first. */
  includeCurated?: boolean;
}

const MAX_RECOMMENDATIONS = 4;

const SOURCE_WEIGHT: Record<PairingSource, number> = {
  manual: 2,
  category: 1,
  cooccurrence: 0.8,
};

export function curatedRecommendationIds(snapshot: Snapshot): string[] {
  const specials = snapshot.restaurant.settings.specials;
  const ordered = [
    specials.addOnMenuItemIds ?? [],
    specials.recommendationMenuItemIds ?? [],
  ].flat();
  return [...new Set(ordered.filter(Boolean))];
}

/**
 * Deterministic recommendation scorer. No network calls, no randomness, no ML:
 * the same snapshot and cart always produce the same ordered list.
 *
 * Ranking order:
 *  1. Owner-curated specials (add-ons, then recommended picks).
 *  2. Items paired with anything in the cart (manual > category > co-occurrence).
 *  3. Historical co-occurrence from completed orders.
 *  4. Featured menu items as a stable fallback.
 *
 * Unavailable items and anything already in the cart are always excluded.
 */
export function recommendItems(snapshot: Snapshot, options: RecommendationOptions = {}): Recommendation[] {
  const limit = Math.max(0, Math.min(MAX_RECOMMENDATIONS, options.limit ?? MAX_RECOMMENDATIONS));
  if (limit === 0) return [];

  const cart = new Set((options.cartMenuItemIds ?? []).filter(Boolean));
  const excluded = new Set([...cart, ...(options.excludeMenuItemIds ?? [])]);
  const available = new Map(
    snapshot.menuItems
      .filter((item) => item.available && !excluded.has(item.id))
      .map((item) => [item.id, item] as const),
  );

  const scores = new Map<string, { score: number; reason: RecommendationReason }>();
  const bump = (id: string, score: number, reason: RecommendationReason) => {
    if (!available.has(id)) return;
    const current = scores.get(id);
    if (!current || score > current.score) {
      scores.set(id, { score, reason });
    }
  };

  if (options.includeCurated !== false) {
    curatedRecommendationIds(snapshot).forEach((id, index) => {
      bump(id, 1000 - index, 'curated');
    });
  }

  if (cart.size > 0) {
    for (const pairing of snapshot.pairings ?? []) {
      if (!cart.has(pairing.menuItemId)) continue;
      bump(
        pairing.recommendedMenuItemId,
        pairing.weight * SOURCE_WEIGHT[pairing.source],
        pairing.source,
      );
    }

    // Co-occurrence from historical orders: how often did another item appear
    // together with anything in this cart?
    const counts = new Map<string, number>();
    for (const order of snapshot.orders ?? []) {
      const ids = new Set(order.items.map((item) => item.menuItemId));
      if (![...ids].some((id) => cart.has(id))) continue;
      for (const id of ids) {
        if (cart.has(id)) continue;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    for (const [id, count] of counts) {
      if (count > 0) bump(id, Math.min(60, count * 6), 'cooccurrence');
    }
  }

  for (const item of snapshot.menuItems) {
    if (item.featured) bump(item.id, 10, 'featured');
  }

  return [...scores.entries()]
    .map(([id, value]) => ({ item: available.get(id) as MenuItem, ...value }))
    .filter((entry) => Boolean(entry.item))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.item.sortOrder !== b.item.sortOrder) return a.item.sortOrder - b.item.sortOrder;
      return a.item.id.localeCompare(b.item.id);
    })
    .slice(0, limit);
}
