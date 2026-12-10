import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  curatedRecommendationIds,
  recommendItems,
} from '../lib/domain/recommendations.ts';

/**
 * Unit fixtures for the deterministic recommendation scorer. The module only
 * reads menuItems, pairings, orders and restaurant.settings.specials, so a
 * minimal plain-object snapshot is enough (no adapters or network).
 */

const item = (id, overrides = {}) => ({
  id,
  restaurantId: 'restaurant_1',
  categoryId: 'category_1',
  name: id,
  description: '',
  pricePaise: 10000,
  imageUrl: '/menu/placeholder.svg',
  available: true,
  featured: false,
  sortOrder: 0,
  taxOverrideBps: null,
  ...overrides,
});

const pair = (menuItemId, recommendedMenuItemId, weight, source) => ({
  id: `pair_${menuItemId}_${recommendedMenuItemId}_${source}`,
  restaurantId: 'restaurant_1',
  menuItemId,
  recommendedMenuItemId,
  weight,
  source,
});

const orderWith = (id, menuItemIds) => ({
  id,
  restaurantId: 'restaurant_1',
  items: menuItemIds.map((menuItemId) => ({ menuItemId, quantity: 1 })),
});

const fixture = ({
  items,
  pairings = [],
  orders = [],
  addOns = [],
  recommended = [],
}) => ({
  menuItems: items,
  pairings,
  orders,
  restaurant: {
    settings: {
      specials: {
        addOnMenuItemIds: addOns,
        recommendationMenuItemIds: recommended,
      },
    },
  },
});

const ids = (recommendations) => recommendations.map((entry) => entry.item.id);

test('curated add-ons rank before curated picks and before everything else', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c')],
    addOns: ['c'],
    recommended: ['b'],
    pairings: [pair('a', 'b', 100, 'manual')],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['c', 'b']);
  assert.equal(result[0].reason, 'curated');
  assert.equal(result[1].reason, 'curated');
});

test('curated order follows add-ons then recommendation picks', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c')],
    addOns: ['c'],
    recommended: ['b'],
  });
  assert.deepEqual(curatedRecommendationIds(snapshot), ['c', 'b']);
  assert.deepEqual(ids(recommendItems(snapshot)), ['c', 'b']);
});

test('manual pairings outrank category pairings for the same cart item', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c')],
    pairings: [
      pair('a', 'b', 50, 'manual'), // 50 * 2 = 100
      pair('a', 'c', 90, 'category'), // 90 * 1 = 90
    ],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['b', 'c']);
  assert.equal(result[0].reason, 'manual');
  assert.equal(result[1].reason, 'category');
});

test('category pairings are returned when no manual pairing exists', () => {
  const snapshot = fixture({
    items: [item('a'), item('d')],
    pairings: [pair('a', 'd', 70, 'category')],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['d']);
  assert.equal(result[0].reason, 'category');
});

test('historical co-occurrence is used when no pairing exists', () => {
  const snapshot = fixture({
    items: [item('a'), item('e')],
    orders: [orderWith('o1', ['a', 'e']), orderWith('o2', ['a', 'e'])],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['e']);
  assert.equal(result[0].reason, 'cooccurrence');
  assert.ok(result[0].score > 0);
});

test('featured items form the stable fallback ordered by sortOrder', () => {
  const snapshot = fixture({
    items: [item('a', { featured: true, sortOrder: 2 }), item('b', { featured: true, sortOrder: 1 })],
  });
  const result = recommendItems(snapshot);
  assert.deepEqual(ids(result), ['b', 'a']);
  assert.ok(result.every((entry) => entry.reason === 'featured'));
});

test('unavailable items are filtered from curated and paired suggestions', () => {
  const snapshot = fixture({
    items: [item('a'), item('b', { available: false }), item('c', { available: false })],
    addOns: ['c'],
    pairings: [pair('a', 'b', 100, 'manual')],
  });
  assert.deepEqual(ids(recommendItems(snapshot, { cartMenuItemIds: ['a'] })), []);
});

test('items already in the cart are never recommended, even if curated', () => {
  const snapshot = fixture({
    items: [item('a'), item('b')],
    addOns: ['a'],
    pairings: [pair('a', 'b', 100, 'manual')],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['b']);
});

test('an item reached through curated, pairing and co-occurrence appears once', () => {
  const snapshot = fixture({
    items: [item('a'), item('b')],
    addOns: ['b', 'b'],
    recommended: ['b'],
    pairings: [pair('a', 'b', 100, 'manual')],
    orders: [orderWith('o1', ['a', 'b'])],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  assert.deepEqual(ids(result), ['b']);
  assert.equal(result[0].reason, 'curated', 'the strongest source wins');
});

test('the hard cap is four even when the caller asks for more', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c'), item('d'), item('e'), item('f')],
    addOns: ['b', 'c', 'd', 'e', 'f'],
  });
  assert.equal(recommendItems(snapshot).length, 4);
  assert.equal(recommendItems(snapshot, { limit: 10 }).length, 4);
  assert.equal(recommendItems(snapshot, { limit: 2 }).length, 2);
  assert.deepEqual(recommendItems(snapshot, { limit: 0 }), []);
});

test('changing the cart recalculates the ranking deterministically', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c'), item('d')],
    pairings: [pair('a', 'b', 80, 'manual'), pair('c', 'd', 80, 'manual')],
  });
  const fromA = recommendItems(snapshot, { cartMenuItemIds: ['a'] });
  const fromC = recommendItems(snapshot, { cartMenuItemIds: ['c'] });
  assert.deepEqual(ids(fromA), ['b']);
  assert.deepEqual(ids(fromC), ['d']);
  assert.deepEqual(
    recommendItems(snapshot, { cartMenuItemIds: ['a'] }),
    recommendItems(snapshot, { cartMenuItemIds: ['a'] }),
    'same snapshot and cart must produce the same list',
  );
});

test('unknown item ids in pairings, curated lists and carts are ignored', () => {
  const snapshot = fixture({
    items: [item('a')],
    addOns: ['missing_curated'],
    pairings: [
      pair('missing_source', 'a', 100, 'manual'),
      pair('a', 'missing_target', 100, 'manual'),
    ],
  });
  assert.deepEqual(ids(recommendItems(snapshot, { cartMenuItemIds: ['ghost'] })), []);
  assert.deepEqual(ids(recommendItems(snapshot, { cartMenuItemIds: ['a'] })), []);
});

test('excluded ids are removed from the result', () => {
  const snapshot = fixture({
    items: [item('a'), item('b'), item('c')],
    pairings: [pair('a', 'b', 80, 'manual'), pair('a', 'c', 70, 'manual')],
  });
  const result = recommendItems(snapshot, { cartMenuItemIds: ['a'], excludeMenuItemIds: ['b'] });
  assert.deepEqual(ids(result), ['c']);
});

test('ties break by menu sortOrder and then by id', () => {
  const snapshot = fixture({
    items: [item('z', { featured: true, sortOrder: 1 }), item('a', { featured: true, sortOrder: 1 })],
  });
  assert.deepEqual(ids(recommendItems(snapshot)), ['a', 'z']);
});
