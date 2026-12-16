import { randomUUID } from 'node:crypto';
import { createQrToken } from './common.mjs';

/**
 * Builds the neutral JSONB snapshot the runtime adapter stores per tenant.
 * It mirrors `lib/domain/types.ts::Snapshot` and intentionally contains no demo
 * guests, orders, staff credentials or demo branding.
 */

export const CAFE_THEME = {
  primary: '#7C2D12',
  primaryDark: '#431407',
  accent: '#F5E6D3',
  surface: '#FBF7F1',
  ink: '#292524',
  source: 'default',
};

function initials(name) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => word[0])
      .join('')
      .toUpperCase()
      .slice(0, 6) || 'DL'
  );
}

export function slugToRestaurantId(slug) {
  const normalised = String(slug)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!normalised) throw new Error('Slug must contain at least one letter or number.');
  return `rest_${normalised}`;
}

export function buildTables(restaurantId, slug, tableCount) {
  if (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > 200) {
    throw new Error('Table count must be an integer between 1 and 200.');
  }
  return Array.from({ length: tableCount }, (_, index) => {
    const tableNumber = index + 1;
    return {
      id: `table_${tableNumber}`,
      restaurantId,
      tableNumber,
      label: `T${tableNumber}`,
      qrCode: `${slug}-table-${tableNumber}`,
      qrToken: createQrToken(),
      active: true,
    };
  });
}

export function buildMenu(restaurantId, menu = { categories: [], items: [], groups: [] }) {
  const categories = (menu.categories ?? []).map((category, index) => ({
    id: category.id,
    restaurantId,
    name: category.name,
    sortOrder: Number.isInteger(category.sortOrder) ? category.sortOrder : index + 1,
    active: category.active !== false,
  }));
  const groups = (menu.groups ?? []).map((group, index) => ({
    id: group.id,
    restaurantId,
    name: group.name,
    selectionType: group.selectionType === 'multiple' ? 'multiple' : 'single',
    required: Boolean(group.required),
    minSelection: Number.isInteger(group.minSelection) ? group.minSelection : 0,
    maxSelection: Number.isInteger(group.maxSelection) ? group.maxSelection : 1,
    sortOrder: Number.isInteger(group.sortOrder) ? group.sortOrder : index + 1,
    options: (group.options ?? []).map((option, optionIndex) => ({
      id: option.id,
      groupId: group.id,
      name: option.name,
      priceModifierPaise: Number.isInteger(option.priceModifierPaise) ? option.priceModifierPaise : 0,
      sortOrder: Number.isInteger(option.sortOrder) ? option.sortOrder : optionIndex + 1,
      active: option.active !== false,
    })),
  }));
  const items = (menu.items ?? []).map((item, index) => ({
    id: item.id,
    restaurantId,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description ?? '',
    pricePaise: item.pricePaise,
    imageUrl: item.imageUrl ?? '',
    available: item.available !== false,
    sortOrder: Number.isInteger(item.sortOrder) ? item.sortOrder : index + 1,
    preparationMinutes:
      item.preparationMinutes === null || item.preparationMinutes === undefined
        ? null
        : item.preparationMinutes,
    taxOverrideBps: item.taxOverrideBps ?? null,
    groupIds: Array.isArray(item.groupIds) ? item.groupIds : [],
    featured: Boolean(item.featured),
  }));
  return { categories, items, groups };
}

export function buildSnapshot({
  restaurantId,
  slug,
  name,
  tableCount,
  menu,
  businessType = 'cafe',
  tagline = '',
  email = '',
  staff = [],
}) {
  const tables = buildTables(restaurantId, slug, tableCount);
  const built = buildMenu(restaurantId, menu);
  const menuIds = built.items.map((item) => item.id);
  const featured = built.items.find((item) => item.featured)?.id ?? menuIds[0] ?? '';
  const todaySpecial = menuIds.find((id) => id !== featured) ?? featured;

  return {
    version: 1,
    adapter: 'supabase',
    generatedAt: new Date().toISOString(),
    restaurant: {
      id: restaurantId,
      slug,
      name,
      tagline,
      logoText: initials(name),
      logoUrl: '',
      theme: { ...CAFE_THEME },
      themePreset: businessType === 'restaurant' ? 'restaurant' : businessType === 'bakery' ? 'bakery' : 'cafe',
      address: '',
      phone: '',
      email,
      gstin: '',
      setupCompleted: true,
      currency: 'INR',
      businessType,
      fulfilmentModes: ['table'],
      settings: {
        taxBps: 500,
        taxBreakup: 'cgst_sgst',
        serviceChargeBps: 0,
        tippingEnabled: false,
        loyaltyEnabled: true,
        feedbackEnabled: true,
        soundAlertsDefault: false,
        reviewUrl: '',
        wifi: {
          enabled: false,
          ssid: '',
          password: '',
          instructions: '',
          shortcutUrl: '',
        },
        loyalty: {
          enabled: true,
          eligibleVisits: 5,
          rewardDescription: 'A complimentary item on your next visit',
          rewardExpiryDays: 14,
          qualifyingEvent: 'order_closed',
        },
        specials: {
          featuredMenuItemId: featured,
          todaySpecialMenuItemId: todaySpecial,
          todaySpecialLabel: "Today's special",
          recommendationMenuItemIds: menuIds.filter((id) => id !== featured && id !== todaySpecial).slice(0, 2),
          addOnMenuItemIds: [],
        },
        operations: {
          delayDetectionEnabled: true,
          delayGraceMinutes: 10,
          assistanceResponseThresholdMinutes: 10,
          orderingPaused: false,
          orderingPausedMessage: '',
        },
        payments: {
          provider: 'none',
          upiEnabled: false,
          cashEnabled: true,
          mode: 'sandbox',
        },
      },
      createdAt: new Date().toISOString(),
    },
    tables,
    sessions: [],
    categories: built.categories,
    menuItems: built.items,
    groups: built.groups,
    orders: [],
    payments: [],
    paymentIntents: [],
    notifications: [],
    loyaltyActivity: [],
    loyaltyRewards: [],
    pairings: [],
    recommendationEvents: [],
    feedback: [],
    assistance: [],
    customers: [],
    staff: staff.map((member) => ({
      id: member.id,
      restaurantId,
      name: member.name,
      role: member.role,
      accountStatus: 'active',
      createdAt: new Date().toISOString(),
    })),
  };
}

/** Generates `staff_<role>` ids and display names for the three provisioned accounts. */
export function buildStaffRecords(name) {
  return [
    { id: 'staff_owner', name: `${name} Owner`, role: 'owner' },
    { id: 'staff_manager', name: `${name} Manager`, role: 'manager' },
    { id: 'staff_kitchen', name: `${name} Kitchen`, role: 'kitchen' },
  ];
}

/** Restaurant row payload for `public.restaurants`. */
export function buildRestaurantRow(snapshot) {
  const { restaurant } = snapshot;
  return {
    id: restaurant.id,
    slug: restaurant.slug,
    name: restaurant.name,
    tagline: restaurant.tagline,
    logo_text: restaurant.logoText,
    logo_url: restaurant.logoUrl,
    theme: restaurant.theme,
    address: restaurant.address,
    phone: restaurant.phone,
    email: restaurant.email,
    gstin: restaurant.gstin,
    setup_completed: restaurant.setupCompleted,
    currency: restaurant.currency,
    business_type: restaurant.businessType,
    fulfilment_modes: restaurant.fulfilmentModes,
    settings: restaurant.settings,
  };
}

/** Fresh ids for a throwaway test tenant; independent from any live café. */
export function testTenantId(label = 'run') {
  const stamp = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 14);
  return `test_${label}_${stamp}`;
}

export function testMarker(label = 'run') {
  return `smoke-${label}-${randomUUID()}`;
}
