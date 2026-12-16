#!/usr/bin/env node
/**
 * Validates a JSON menu file and merges it into the tenant snapshot.
 *
 * - Prices must be integer paise.
 * - Ids are stable; existing categories/items/options are updated, never deleted.
 * - The operation is idempotent: re-running an unchanged file writes nothing.
 *
 * Usage: node scripts/import-menu.mjs [--file data/starter-menu.json] [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadLocalEnv, rest, requireEnv, fail, parseArgs, table } from './lib/common.mjs';

loadLocalEnv();

const args = parseArgs();
const dryRun = Boolean(args.dryRun);
const file = path.resolve(process.cwd(), String(args.file ?? 'data/starter-menu.json'));
const restaurantId = String(args.restaurant ?? process.env.SUPABASE_RESTAURANT_ID ?? '').trim();

const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,80}$/i;

function assert(condition, message) {
  if (!condition) throw new Error(`Invalid menu: ${message}`);
}

function integer(value, label, { min = 0, nullable = false } = {}) {
  if (nullable && (value === null || value === undefined)) return null;
  assert(Number.isInteger(value), `${label} must be an integer`);
  assert(value >= min, `${label} must be >= ${min}`);
  return value;
}

function validateMenu(raw) {
  assert(raw && typeof raw === 'object', 'root must be an object');
  const categories = raw.categories ?? [];
  const groups = raw.groups ?? [];
  const items = raw.items ?? [];
  assert(Array.isArray(categories) && Array.isArray(groups) && Array.isArray(items), 'categories, groups and items must be arrays');

  const categoryIds = new Set();
  categories.forEach((category, index) => {
    assert(category && typeof category === 'object', `categories[${index}] must be an object`);
    assert(typeof category.id === 'string' && ID_PATTERN.test(category.id), `categories[${index}].id is invalid`);
    assert(!categoryIds.has(category.id), `duplicate category id ${category.id}`);
    categoryIds.add(category.id);
    assert(typeof category.name === 'string' && category.name.trim().length > 0, `categories[${index}].name is required`);
    assert(Number.isInteger(category.sortOrder ?? 0), `categories[${index}].sortOrder must be an integer`);
  });

  const groupIds = new Set();
  groups.forEach((group, index) => {
    assert(group && typeof group === 'object', `groups[${index}] must be an object`);
    assert(typeof group.id === 'string' && ID_PATTERN.test(group.id), `groups[${index}].id is invalid`);
    assert(!groupIds.has(group.id), `duplicate group id ${group.id}`);
    groupIds.add(group.id);
    assert(group.selectionType === 'single' || group.selectionType === 'multiple', `groups[${index}].selectionType must be single|multiple`);
    const options = group.options ?? [];
    assert(Array.isArray(options) && options.length > 0, `groups[${index}].options must be a non-empty array`);
    const optionIds = new Set();
    options.forEach((option, optionIndex) => {
      assert(typeof option.id === 'string' && ID_PATTERN.test(option.id), `groups[${index}].options[${optionIndex}].id is invalid`);
      assert(!optionIds.has(option.id), `duplicate option id ${option.id}`);
      optionIds.add(option.id);
      assert(typeof option.name === 'string' && option.name.trim().length > 0, `groups[${index}].options[${optionIndex}].name is required`);
      integer(option.priceModifierPaise ?? 0, `groups[${index}].options[${optionIndex}].priceModifierPaise`);
    });
  });

  const itemIds = new Set();
  items.forEach((item, index) => {
    assert(item && typeof item === 'object', `items[${index}] must be an object`);
    assert(typeof item.id === 'string' && ID_PATTERN.test(item.id), `items[${index}].id is invalid`);
    assert(!itemIds.has(item.id), `duplicate item id ${item.id}`);
    itemIds.add(item.id);
    assert(typeof item.name === 'string' && item.name.trim().length > 0, `items[${index}].name is required`);
    assert(typeof item.categoryId === 'string' && categoryIds.has(item.categoryId), `items[${index}].categoryId must reference a category in this file`);
    integer(item.pricePaise, `items[${index}].pricePaise`);
    integer(item.preparationMinutes, `items[${index}].preparationMinutes`, { nullable: true });
    integer(item.taxOverrideBps, `items[${index}].taxOverrideBps`, { nullable: true });
    for (const groupId of item.groupIds ?? []) {
      assert(groupIds.has(groupId), `items[${index}].groupIds references unknown group ${groupId}`);
    }
  });

  return { categories, groups, items };
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeById(existing, incoming, build) {
  const result = [...existing];
  const indexById = new Map(result.map((entry, index) => [entry.id, index]));
  const stats = { added: 0, updated: 0, unchanged: 0 };
  for (const raw of incoming) {
    const next = build(raw);
    const index = indexById.get(next.id);
    if (index === undefined) {
      result.push(next);
      indexById.set(next.id, result.length - 1);
      stats.added += 1;
      continue;
    }
    const merged = { ...result[index], ...next };
    if (same(merged, result[index])) {
      stats.unchanged += 1;
    } else {
      result[index] = merged;
      stats.updated += 1;
    }
  }
  return { result, stats };
}

function mergeGroups(existing, incoming, restaurantId) {
  const result = [...existing];
  const indexById = new Map(result.map((entry, index) => [entry.id, index]));
  const stats = { added: 0, updated: 0, unchanged: 0 };
  for (const group of incoming) {
    const options = mergeById(result[indexById.get(group.id)]?.options ?? [], group.options ?? [], (option) => ({
      id: option.id,
      groupId: group.id,
      name: option.name,
      priceModifierPaise: option.priceModifierPaise ?? 0,
      sortOrder: option.sortOrder ?? 0,
      active: option.active !== false,
    }));
    const next = {
      id: group.id,
      restaurantId,
      name: group.name,
      selectionType: group.selectionType,
      required: Boolean(group.required),
      minSelection: group.minSelection ?? 0,
      maxSelection: group.maxSelection ?? 1,
      sortOrder: group.sortOrder ?? 0,
      options: options.result,
    };
    const index = indexById.get(group.id);
    if (index === undefined) {
      result.push(next);
      indexById.set(group.id, result.length - 1);
      stats.added += 1;
      continue;
    }
    const merged = { ...result[index], ...next };
    if (same(merged, result[index])) stats.unchanged += 1;
    else {
      result[index] = merged;
      stats.updated += 1;
    }
  }
  return { result, stats };
}

async function readState() {
  const result = await rest(
    `app_states?select=data,version&restaurant_id=eq.${encodeURIComponent(restaurantId)}`,
  );
  if (!result.ok) fail('read app_states', result);
  const row = (result.json ?? [])[0];
  if (!row?.data) {
    throw new Error(`No app_states row for ${restaurantId}. Run scripts/provision-restaurant.mjs first.`);
  }
  return { data: row.data, version: Number(row.version ?? row.data.version ?? 1) };
}

async function writeState(data, version) {
  const nextVersion = version + 1;
  const next = { ...data, version: nextVersion, adapter: 'supabase', generatedAt: new Date().toISOString() };
  const result = await rest(`app_states?restaurant_id=eq.${encodeURIComponent(restaurantId)}&version=eq.${version}`, {
    method: 'PATCH',
    body: { data: next, version: nextVersion, updated_at: next.generatedAt },
    prefer: 'return=representation',
  });
  if (!result.ok) fail('write app_states', result);
  if (!(result.json ?? []).length) throw new Error('Concurrent snapshot update detected; re-run the importer.');
  return nextVersion;
}

async function main() {
  requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!restaurantId) throw new Error('Set SUPABASE_RESTAURANT_ID (or pass --restaurant) before importing a menu.');
  if (!fs.existsSync(file)) throw new Error(`Menu file not found: ${file}`);

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const menu = validateMenu(raw);
  const { data, version } = await readState();

  const categories = mergeById(data.categories ?? [], menu.categories, (category) => ({
    id: category.id,
    restaurantId,
    name: category.name,
    sortOrder: category.sortOrder ?? 0,
    active: category.active !== false,
  }));
  const groups = mergeGroups(data.groups ?? [], menu.groups, restaurantId);
  const items = mergeById(data.menuItems ?? [], menu.items, (item) => ({
    id: item.id,
    restaurantId,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description ?? '',
    pricePaise: item.pricePaise,
    imageUrl: item.imageUrl ?? '',
    available: item.available !== false,
    sortOrder: item.sortOrder ?? 0,
    preparationMinutes: item.preparationMinutes ?? null,
    taxOverrideBps: item.taxOverrideBps ?? null,
    groupIds: item.groupIds ?? [],
    featured: Boolean(item.featured),
  }));

  const nextData = {
    ...data,
    categories: categories.result,
    groups: groups.result,
    menuItems: items.result,
  };

  const knownItemIds = new Set(nextData.menuItems.map((item) => item.id));
  const specials = { ...nextData.restaurant.settings.specials };
  if (!knownItemIds.has(specials.featuredMenuItemId)) {
    specials.featuredMenuItemId = nextData.menuItems.find((item) => item.featured)?.id ?? nextData.menuItems[0]?.id ?? '';
  }
  if (!knownItemIds.has(specials.todaySpecialMenuItemId)) {
    specials.todaySpecialMenuItemId =
      nextData.menuItems.find((item) => item.id !== specials.featuredMenuItemId)?.id ?? specials.featuredMenuItemId;
  }
  specials.recommendationMenuItemIds = (specials.recommendationMenuItemIds ?? []).filter((id) => knownItemIds.has(id));
  if (specials.recommendationMenuItemIds.length === 0) {
    specials.recommendationMenuItemIds = nextData.menuItems
      .filter((item) => item.id !== specials.featuredMenuItemId && item.id !== specials.todaySpecialMenuItemId)
      .slice(0, 2)
      .map((item) => item.id);
  }
  nextData.restaurant = {
    ...nextData.restaurant,
    settings: { ...nextData.restaurant.settings, specials },
  };

  const changed = !same(nextData, data);
  const rows = [
    ['categories', categories.stats.added, categories.stats.updated, categories.stats.unchanged],
    ['groups', groups.stats.added, groups.stats.updated, groups.stats.unchanged],
    ['items', items.stats.added, items.stats.updated, items.stats.unchanged],
  ];
  console.log(table(['entity', 'added', 'updated', 'unchanged'], rows));

  if (!changed) {
    console.log('\nNo changes: the stored menu already matches this file.');
    return;
  }
  if (dryRun) {
    console.log('\nDRY RUN — no write performed.');
    return;
  }
  const written = await writeState(nextData, version);
  console.log(`\nImported ${menu.items.length} item(s) into ${restaurantId} (snapshot version ${written}).`);
}

main().catch((error) => {
  console.error(`import-menu failed: ${error.message}`);
  process.exitCode = 1;
});
