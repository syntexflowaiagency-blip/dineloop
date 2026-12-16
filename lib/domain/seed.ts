import { estimateOrderMinutes } from './eta';
import { createQrToken } from './qr-token';
import { calculateTotals, priceCartLine } from './rules';
import { themeForPreset } from '@/lib/theme/presets';
import type {
  AssistanceRequest,
  CartLine,
  CustomizationGroup,
  CustomerRecord,
  Feedback,
  MenuCategory,
  MenuItem,
  MenuItemPairing,
  Order,
  OrderItem,
  Payment,
  Restaurant,
  RestaurantTable,
  Snapshot,
  StaffRecord,
  TableSession,
} from './types';

const RESTAURANT_ID = 'rest_olive_kitchen';
const NOW = '2026-11-30T12:00:00.000Z';

const restaurant: Restaurant = {
  id: RESTAURANT_ID,
  slug: 'olive-kitchen',
  name: 'The Olive Kitchen',
  tagline: 'Warm food, unhurried moments.',
  logoText: 'OLIVE',
  logoUrl: '',
  theme: themeForPreset('neutral'),
  themePreset: 'neutral',
  address: '18 Olive Street, Indiranagar, Bengaluru',
  phone: '+91 80 4111 2244',
  email: 'hello@olivekitchen.example',
  gstin: '',
  setupCompleted: false,
  currency: 'INR',
  businessType: 'restaurant',
  fulfilmentModes: ['table'],
  settings: {
    taxBps: 500,
    serviceChargeBps: 0,
    tippingEnabled: true,
    loyaltyEnabled: true,
    feedbackEnabled: true,
    soundAlertsDefault: false,
    reviewUrl: 'https://maps.google.com/?q=The+Olive+Kitchen',
    wifi: {
      enabled: true,
      ssid: 'OliveGuest',
      password: 'olive1234',
      instructions: 'Join the guest network, then return here to order. Ask staff if you need help.',
      shortcutUrl: '',
    },
    loyalty: {
      enabled: true,
      eligibleVisits: 5,
      rewardDescription: 'A complimentary dessert on your next visit',
      rewardExpiryDays: 14,
      qualifyingEvent: 'order_closed',
    },
    operations: {
      delayDetectionEnabled: true,
      delayGraceMinutes: 10,
      assistanceResponseThresholdMinutes: 10,
      orderingPaused: false,
      orderingPausedMessage: '',
    },
    specials: {
      featuredMenuItemId: 'item_margherita',
      todaySpecialMenuItemId: 'item_penne',
      todaySpecialLabel: "Today's special",
      recommendationMenuItemIds: ['item_brownie', 'item_lemonade'],
      addOnMenuItemIds: ['item_garlic_bread'],
    },
    payments: {
      provider: 'none',
      upiEnabled: true,
      cashEnabled: true,
      mode: 'sandbox',
    },
  },
  createdAt: '2026-01-10T09:00:00.000Z',
};

const tables: RestaurantTable[] = Array.from({ length: 16 }, (_, index) => {
  const tableNumber = index + 1;
  return {
    id: `table_${tableNumber}`,
    restaurantId: RESTAURANT_ID,
    tableNumber,
    label: `T${tableNumber}`,
    qrCode: `olive-kitchen-table-${tableNumber}`,
    qrToken: createQrToken(),
    active: true,
  };
});

const categories: MenuCategory[] = [
  { id: 'cat_pizza', restaurantId: RESTAURANT_ID, name: 'Pizza', sortOrder: 1, active: true },
  { id: 'cat_pasta', restaurantId: RESTAURANT_ID, name: 'Pasta', sortOrder: 2, active: true },
  { id: 'cat_desserts', restaurantId: RESTAURANT_ID, name: 'Desserts', sortOrder: 3, active: true },
  { id: 'cat_drinks', restaurantId: RESTAURANT_ID, name: 'Drinks', sortOrder: 4, active: true },
];

const groups: CustomizationGroup[] = [
  {
    id: 'grp_spice',
    restaurantId: RESTAURANT_ID,
    name: 'Spice level',
    selectionType: 'single',
    required: true,
    minSelection: 1,
    maxSelection: 1,
    sortOrder: 1,
    options: [
      { id: 'opt_mild', groupId: 'grp_spice', name: 'Mild', priceModifierPaise: 0, sortOrder: 1, active: true },
      { id: 'opt_medium', groupId: 'grp_spice', name: 'Medium', priceModifierPaise: 0, sortOrder: 2, active: true },
      { id: 'opt_hot', groupId: 'grp_spice', name: 'Hot', priceModifierPaise: 0, sortOrder: 3, active: true },
    ],
  },
  {
    id: 'grp_addons',
    restaurantId: RESTAURANT_ID,
    name: 'Add-ons',
    selectionType: 'multiple',
    required: false,
    minSelection: 0,
    maxSelection: 3,
    sortOrder: 2,
    options: [
      { id: 'opt_cheese', groupId: 'grp_addons', name: 'Extra cheese', priceModifierPaise: 3000, sortOrder: 1, active: true },
      { id: 'opt_mushrooms', groupId: 'grp_addons', name: 'Mushrooms', priceModifierPaise: 2500, sortOrder: 2, active: true },
      { id: 'opt_olives', groupId: 'grp_addons', name: 'Olives', priceModifierPaise: 2000, sortOrder: 3, active: true },
    ],
  },
  {
    id: 'grp_size',
    restaurantId: RESTAURANT_ID,
    name: 'Size',
    selectionType: 'single',
    required: false,
    minSelection: 0,
    maxSelection: 1,
    sortOrder: 3,
    options: [
      { id: 'opt_regular', groupId: 'grp_size', name: 'Regular', priceModifierPaise: 0, sortOrder: 1, active: true },
      { id: 'opt_large', groupId: 'grp_size', name: 'Large', priceModifierPaise: 6000, sortOrder: 2, active: true },
    ],
  },
];

const menuImages: Record<string, string> = {
  'Margherita Pizza': '/menu/pizza.svg',
  'Farmhouse Pizza': '/menu/pizza.svg',
  'Creamy Penne': '/menu/pasta.svg',
  'Alfredo Spaghetti': '/menu/pasta.svg',
  'Pesto Fusilli': '/menu/pasta.svg',
  'Chocolate Brownie': '/menu/dessert.svg',
  'Chocolate Cake': '/menu/dessert.svg',
  'Tiramisu Cup': '/menu/dessert.svg',
  'Cold Coffee': '/menu/drinks.svg',
  'House Lemonade': '/menu/drinks.svg',
  'Masala Chai': '/menu/drinks.svg',
  'Garlic Bread': '/menu/snacks.svg',
};

function img(label: string) {
  return menuImages[label] ?? '/menu/snacks.svg';
}

const menuItems: MenuItem[] = [
  {
    id: 'item_margherita', restaurantId: RESTAURANT_ID, categoryId: 'cat_pizza', name: 'Margherita Pizza',
    description: 'Fresh mozzarella, tomato, basil', pricePaise: 24900, imageUrl: img('Margherita Pizza'),
    available: true, sortOrder: 1, preparationMinutes: 18, taxOverrideBps: null, groupIds: ['grp_addons'], featured: true,
  },
  {
    id: 'item_farmhouse', restaurantId: RESTAURANT_ID, categoryId: 'cat_pizza', name: 'Farmhouse Pizza',
    description: 'Peppers, onion, mushroom, sweet corn', pricePaise: 32900, imageUrl: img('Farmhouse Pizza'),
    available: true, sortOrder: 2, preparationMinutes: 20, taxOverrideBps: null, groupIds: ['grp_addons'], featured: true,
  },
  {
    id: 'item_penne', restaurantId: RESTAURANT_ID, categoryId: 'cat_pasta', name: 'Creamy Penne',
    description: 'House-made creamy sauce, parmesan', pricePaise: 18000, imageUrl: img('Creamy Penne'),
    available: true, sortOrder: 3, preparationMinutes: 15, taxOverrideBps: null, groupIds: ['grp_spice', 'grp_addons'], featured: true,
  },
  {
    id: 'item_alfredo', restaurantId: RESTAURANT_ID, categoryId: 'cat_pasta', name: 'Alfredo Spaghetti',
    description: 'Silky Alfredo with cracked pepper', pricePaise: 21000, imageUrl: img('Alfredo Spaghetti'),
    available: true, sortOrder: 4, preparationMinutes: 16, taxOverrideBps: null, groupIds: ['grp_spice', 'grp_addons'], featured: false,
  },
  {
    id: 'item_brownie', restaurantId: RESTAURANT_ID, categoryId: 'cat_desserts', name: 'Chocolate Brownie',
    description: 'Warm chocolate brownie', pricePaise: 12000, imageUrl: img('Chocolate Brownie'),
    available: true, sortOrder: 5, preparationMinutes: 8, taxOverrideBps: null, groupIds: [], featured: true,
  },
  {
    id: 'item_cake', restaurantId: RESTAURANT_ID, categoryId: 'cat_desserts', name: 'Chocolate Cake',
    description: 'Two slices, rich cocoa sponge', pricePaise: 16000, imageUrl: img('Chocolate Cake'),
    available: true, sortOrder: 6, preparationMinutes: 7, taxOverrideBps: null, groupIds: [], featured: false,
  },
  {
    id: 'item_cold_coffee', restaurantId: RESTAURANT_ID, categoryId: 'cat_drinks', name: 'Cold Coffee',
    description: 'Chilled espresso with milk', pricePaise: 16000, imageUrl: img('Cold Coffee'),
    available: true, sortOrder: 7, preparationMinutes: 6, taxOverrideBps: null, groupIds: ['grp_size'], featured: false,
  },
  {
    id: 'item_lemonade', restaurantId: RESTAURANT_ID, categoryId: 'cat_drinks', name: 'House Lemonade',
    description: 'Fresh lemon, mint, chilled', pricePaise: 11000, imageUrl: img('House Lemonade'),
    available: true, sortOrder: 8, preparationMinutes: 5, taxOverrideBps: null, groupIds: ['grp_size'], featured: false,
  },
  {
    id: 'item_garlic_bread', restaurantId: RESTAURANT_ID, categoryId: 'cat_pizza', name: 'Garlic Bread',
    description: 'Oven-baked with herb butter', pricePaise: 14000, imageUrl: img('Garlic Bread'),
    available: true, sortOrder: 9, preparationMinutes: 9, taxOverrideBps: null, groupIds: [], featured: false,
  },
  {
    id: 'item_tiramisu', restaurantId: RESTAURANT_ID, categoryId: 'cat_desserts', name: 'Tiramisu Cup',
    description: 'Coffee-soaked layers, mascarpone', pricePaise: 19000, imageUrl: img('Tiramisu Cup'),
    available: false, sortOrder: 10, preparationMinutes: 6, taxOverrideBps: null, groupIds: [], featured: false,
  },
  {
    id: 'item_masala', restaurantId: RESTAURANT_ID, categoryId: 'cat_drinks', name: 'Masala Chai',
    description: 'Warm spiced tea', pricePaise: 9000, imageUrl: img('Masala Chai'),
    available: true, sortOrder: 11, preparationMinutes: 5, taxOverrideBps: null, groupIds: [], featured: false,
  },
  {
    id: 'item_pesto', restaurantId: RESTAURANT_ID, categoryId: 'cat_pasta', name: 'Pesto Fusilli',
    description: 'Basil pesto, pine nuts, parmesan', pricePaise: 23000, imageUrl: img('Pesto Fusilli'),
    available: true, sortOrder: 12, preparationMinutes: 14, taxOverrideBps: null, groupIds: ['grp_addons'], featured: false,
  },
];

/**
 * Seeded pairings demonstrate the deterministic category model. Owner edits in
 * Settings override these weights; manual pairs always sort first.
 */
const pairings: MenuItemPairing[] = [
  { id: 'pair_margherita_garlic', restaurantId: RESTAURANT_ID, menuItemId: 'item_margherita', recommendedMenuItemId: 'item_garlic_bread', weight: 90, source: 'manual' },
  { id: 'pair_margherita_lemonade', restaurantId: RESTAURANT_ID, menuItemId: 'item_margherita', recommendedMenuItemId: 'item_lemonade', weight: 60, source: 'category' },
  { id: 'pair_farmhouse_garlic', restaurantId: RESTAURANT_ID, menuItemId: 'item_farmhouse', recommendedMenuItemId: 'item_garlic_bread', weight: 80, source: 'category' },
  { id: 'pair_farmhouse_cold_coffee', restaurantId: RESTAURANT_ID, menuItemId: 'item_farmhouse', recommendedMenuItemId: 'item_cold_coffee', weight: 55, source: 'category' },
  { id: 'pair_penne_brownie', restaurantId: RESTAURANT_ID, menuItemId: 'item_penne', recommendedMenuItemId: 'item_brownie', weight: 70, source: 'category' },
  { id: 'pair_penne_masala', restaurantId: RESTAURANT_ID, menuItemId: 'item_penne', recommendedMenuItemId: 'item_masala', weight: 45, source: 'category' },
  { id: 'pair_alfredo_cake', restaurantId: RESTAURANT_ID, menuItemId: 'item_alfredo', recommendedMenuItemId: 'item_cake', weight: 65, source: 'category' },
  { id: 'pair_pesto_lemonade', restaurantId: RESTAURANT_ID, menuItemId: 'item_pesto', recommendedMenuItemId: 'item_lemonade', weight: 50, source: 'category' },
  { id: 'pair_brownie_cold_coffee', restaurantId: RESTAURANT_ID, menuItemId: 'item_brownie', recommendedMenuItemId: 'item_cold_coffee', weight: 85, source: 'manual' },
  { id: 'pair_cake_masala', restaurantId: RESTAURANT_ID, menuItemId: 'item_cake', recommendedMenuItemId: 'item_masala', weight: 40, source: 'category' },
];

const sessions: TableSession[] = [
  { id: 'session_2', restaurantId: RESTAURANT_ID, tableId: 'table_2', openedAt: '2026-11-30T10:30:00.000Z', closedAt: '2026-11-30T11:40:00.000Z', status: 'closed', closedBy: 'staff_manager' },
  { id: 'session_4', restaurantId: RESTAURANT_ID, tableId: 'table_4', openedAt: '2026-11-30T11:10:00.000Z', closedAt: null, status: 'open', closedBy: null },
  { id: 'session_7', restaurantId: RESTAURANT_ID, tableId: 'table_7', openedAt: '2026-11-30T11:35:00.000Z', closedAt: null, status: 'open', closedBy: null },
  { id: 'session_9', restaurantId: RESTAURANT_ID, tableId: 'table_9', openedAt: '2026-11-30T11:20:00.000Z', closedAt: '2026-11-30T12:00:00.000Z', status: 'closed', closedBy: 'staff_manager' },
];

type SeedOrderInput = {
  id: string;
  tableId: string;
  sessionId: string;
  orderNumber: number;
  status: Order['status'];
  paymentStatus: Order['paymentStatus'];
  createdAt: string;
  startedPreparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  closedAt: string | null;
  lines: CartLine[];
};

function buildOrder(input: SeedOrderInput): Order {
  const items: OrderItem[] = input.lines.map((line) => {
    const pricing = priceCartLine(line, menuItems, groups);
    const item = menuItems.find((entry) => entry.id === line.menuItemId)!;
    return {
      id: `${input.id}_item_${line.key}`,
      menuItemId: item.id,
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      quantity: line.quantity,
      unitPricePaise: pricing.unitPricePaise,
      options: line.options.flatMap((selection) => {
        const group = groups.find((entry) => entry.id === selection.groupId)!;
        const option = group.options.find((entry) => entry.id === selection.optionId)!;
        return [{
          id: `${input.id}_opt_${selection.optionId}`,
          groupId: group.id,
          groupName: group.name,
          optionId: option.id,
          optionName: option.name,
          priceModifierPaise: option.priceModifierPaise,
        }];
      }),
      notes: line.notes,
      lineTotalPaise: pricing.lineTotalPaise,
    };
  });

  const totals = calculateTotals(
    items.map((item) => ({ menuItemId: item.menuItemId, lineTotalPaise: item.lineTotalPaise })),
    restaurant,
    menuItems,
  );
  const estimatedMinutes = estimateOrderMinutes({ items }, menuItems);

  return {
    id: input.id,
    restaurantId: RESTAURANT_ID,
    tableId: input.tableId,
    sessionId: input.sessionId,
    orderNumber: input.orderNumber,
    status: input.status,
    paymentStatus: input.paymentStatus,
    delayed: false,
    estimatedMinutes,
    subtotalPaise: totals.subtotalPaise,
    taxPaise: totals.taxPaise,
    serviceChargePaise: totals.serviceChargePaise,
    totalPaise: totals.totalPaise,
    notes: '',
    createdAt: input.createdAt,
    startedPreparingAt: input.startedPreparingAt,
    readyAt: input.readyAt,
    servedAt: input.servedAt,
    receivedAt: input.status === 'closed' ? input.servedAt : null,
    servedResponse: input.status === 'closed' ? 'received' : null,
    servedResponseAt: input.status === 'closed' ? input.servedAt : null,
    closedAt: input.closedAt,
    cancelledAt: null,
    cancelledBy: null,
    items,
  };
}

const orders: Order[] = [
  buildOrder({
    id: 'order_101', tableId: 'table_9', sessionId: 'session_9', orderNumber: 101,
    status: 'closed', paymentStatus: 'paid', createdAt: '2026-11-30T11:22:00.000Z',
    startedPreparingAt: '2026-11-30T11:23:00.000Z', readyAt: '2026-11-30T11:29:00.000Z',
    servedAt: '2026-11-30T11:31:00.000Z', closedAt: '2026-11-30T11:55:00.000Z',
    lines: [{ key: '101-1', menuItemId: 'item_brownie', quantity: 1, options: [], notes: '' }],
  }),
  buildOrder({
    id: 'order_102', tableId: 'table_2', sessionId: 'session_2', orderNumber: 102,
    status: 'served', paymentStatus: 'unpaid', createdAt: '2026-11-30T10:38:00.000Z',
    startedPreparingAt: '2026-11-30T10:39:00.000Z', readyAt: '2026-11-30T10:46:00.000Z',
    servedAt: '2026-11-30T10:48:00.000Z', closedAt: null,
    lines: [
      { key: '102-1', menuItemId: 'item_margherita', quantity: 1, options: [{ groupId: 'grp_addons', optionId: 'opt_cheese' }], notes: 'Extra crisp' },
      { key: '102-2', menuItemId: 'item_cold_coffee', quantity: 1, options: [{ groupId: 'grp_size', optionId: 'opt_large' }], notes: '' },
    ],
  }),
  buildOrder({
    id: 'order_103', tableId: 'table_4', sessionId: 'session_4', orderNumber: 103,
    status: 'preparing', paymentStatus: 'unpaid', createdAt: '2026-11-30T11:39:00.000Z',
    startedPreparingAt: '2026-11-30T11:41:00.000Z', readyAt: null, servedAt: null, closedAt: null,
    lines: [
      { key: '103-1', menuItemId: 'item_margherita', quantity: 1, options: [], notes: 'No olives' },
      { key: '103-2', menuItemId: 'item_cold_coffee', quantity: 1, options: [{ groupId: 'grp_size', optionId: 'opt_regular' }], notes: 'No sugar' },
    ],
  }),
  buildOrder({
    id: 'order_104', tableId: 'table_7', sessionId: 'session_7', orderNumber: 104,
    status: 'ready', paymentStatus: 'unpaid', createdAt: '2026-11-30T11:42:00.000Z',
    startedPreparingAt: '2026-11-30T11:44:00.000Z', readyAt: '2026-11-30T11:56:00.000Z',
    servedAt: null, closedAt: null,
    lines: [
      { key: '104-1', menuItemId: 'item_penne', quantity: 2, options: [{ groupId: 'grp_spice', optionId: 'opt_medium' }, { groupId: 'grp_addons', optionId: 'opt_cheese' }], notes: '' },
      { key: '104-2', menuItemId: 'item_cake', quantity: 1, options: [], notes: '2 slices' },
    ],
  }),
];

const payments: Payment[] = [
  {
    id: 'payment_101', restaurantId: RESTAURANT_ID, orderId: 'order_101', method: 'upi_demo',
    amountPaise: orders[0].totalPaise, tipPaise: 0, status: 'succeeded',
    transactionReference: 'DEMO-UPI-90121', createdAt: '2026-11-30T11:50:00.000Z', confirmedAt: '2026-11-30T11:51:00.000Z',
  },
];

const feedback: Feedback[] = [
  {
    id: 'feedback_101', restaurantId: RESTAURANT_ID, orderId: 'order_101', rating: 5,
    message: 'The brownie was warm and lovely. Service was quick.', createdAt: '2026-11-30T11:58:00.000Z',
  },
  {
    id: 'feedback_102', restaurantId: RESTAURANT_ID, orderId: 'order_102', rating: 4,
    message: 'Great pizza. Cold coffee could be stronger.', createdAt: '2026-11-30T11:02:00.000Z',
  },
];

const assistance: AssistanceRequest[] = [
  {
    id: 'assist_1', restaurantId: RESTAURANT_ID, tableId: 'table_4', orderId: 'order_103',
    requestType: 'water', status: 'pending', note: 'Two glasses please',
    createdAt: '2026-11-30T11:48:00.000Z', acknowledgedAt: null, resolvedAt: null, escalatedAt: null,
  },
];

const customers: CustomerRecord[] = [
  { id: 'cust_a', restaurantId: RESTAURANT_ID, name: 'Customer A', phone: '', consentStatus: 'none', loyaltyPoints: 8, visits: 4, lastVisit: '2026-11-28T13:00:00.000Z', createdAt: '2026-09-12T10:00:00.000Z' },
  { id: 'cust_b', restaurantId: RESTAURANT_ID, name: 'Customer B', phone: '', consentStatus: 'none', loyaltyPoints: 3, visits: 2, lastVisit: '2026-11-27T13:00:00.000Z', createdAt: '2026-10-04T10:00:00.000Z' },
  { id: 'cust_c', restaurantId: RESTAURANT_ID, name: 'Customer C', phone: '', consentStatus: 'marketing_opt_in', loyaltyPoints: 12, visits: 6, lastVisit: '2026-11-26T13:00:00.000Z', createdAt: '2026-08-21T10:00:00.000Z' },
];

const staff: StaffRecord[] = [
  { id: 'staff_owner', restaurantId: RESTAURANT_ID, name: 'Ananya Rao', role: 'owner', accountStatus: 'active', createdAt: '2026-01-10T10:00:00.000Z' },
  { id: 'staff_manager', restaurantId: RESTAURANT_ID, name: 'Vikram Singh', role: 'manager', accountStatus: 'active', createdAt: '2026-02-02T10:00:00.000Z' },
  { id: 'staff_waiter', restaurantId: RESTAURANT_ID, name: 'Meera Nair', role: 'waiter', accountStatus: 'active', createdAt: '2026-03-14T10:00:00.000Z' },
  { id: 'staff_kitchen', restaurantId: RESTAURANT_ID, name: 'Ravi Kumar', role: 'kitchen', accountStatus: 'active', createdAt: '2026-03-18T10:00:00.000Z' },
];

export function createSeedSnapshot(): Snapshot {
  return {
    version: 1,
    adapter: 'local',
    generatedAt: NOW,
    restaurant: structuredClone(restaurant),
    tables: structuredClone(tables),
    sessions: structuredClone(sessions),
    categories: structuredClone(categories),
    menuItems: structuredClone(menuItems),
    groups: structuredClone(groups),
    orders: structuredClone(orders),
    payments: structuredClone(payments),
    paymentIntents: [],
    notifications: [],
    loyaltyActivity: [],
    loyaltyRewards: [],
    pairings: structuredClone(pairings),
    recommendationEvents: [],
    feedback: structuredClone(feedback),
    assistance: structuredClone(assistance),
    customers: structuredClone(customers),
    staff: structuredClone(staff),
  };
}

export const DEMO_RESTAURANT_ID = RESTAURANT_ID;
