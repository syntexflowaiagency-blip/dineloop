export type Role = 'customer' | 'owner' | 'manager' | 'waiter' | 'kitchen';
export type OrderStatus = 'new' | 'preparing' | 'ready' | 'served' | 'received' | 'closed' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'cash_pending' | 'pending' | 'paid' | 'failed' | 'refunded';
/**
 * Shared multi-business foundation. The restaurant flow is the primary,
 * fully-exercised path; café and bakery reuse the same domain with different
 * default fulfilment modes.
 */
export type BusinessType = 'restaurant' | 'cafe' | 'bakery';
export type FulfilmentMode = 'table' | 'counter' | 'pickup';
export type RequestStatus = 'pending' | 'acknowledged' | 'resolved';
export type RequestType = 'waiter' | 'water' | 'cutlery' | 'bill' | 'other';
export type StaffRole = 'owner' | 'manager' | 'waiter' | 'kitchen';

export interface WifiSettings {
  enabled: boolean;
  ssid: string;
  password: string;
  instructions: string;
  /** Optional `WIFI:` connection shortcut. Empty means no shortcut is offered. */
  shortcutUrl: string;
}

export interface LoyaltySettings {
  enabled: boolean;
  eligibleVisits: number;
  rewardDescription: string;
  /** Number of days a reward code stays valid after it is earned. */
  rewardExpiryDays: number;
  /** The only validated progression event in this sprint. */
  qualifyingEvent: 'order_closed';
}

export interface SpecialsSettings {
  featuredMenuItemId: string;
  todaySpecialMenuItemId: string;
  todaySpecialLabel: string;
  recommendationMenuItemIds: string[];
  addOnMenuItemIds: string[];
}

export interface OperationsSettings {
  delayDetectionEnabled: boolean;
  delayGraceMinutes: number;
  assistanceResponseThresholdMinutes: number;
  orderingPaused?: boolean;
  orderingPausedMessage?: string;
}

export interface PaymentSettings {
  provider: 'none' | 'razorpay_sandbox' | 'local_simulator';
  upiEnabled: boolean;
  /** Cash at reception/counter. Settlement is staff-confirmed, never automatic. */
  cashEnabled: boolean;
  mode: 'sandbox';
}

export interface RestaurantSettings {
  taxBps: number;
  serviceChargeBps: number;
  tippingEnabled: boolean;
  loyaltyEnabled: boolean;
  feedbackEnabled: boolean;
  soundAlertsDefault: boolean;
  reviewUrl: string;
  wifi: WifiSettings;
  loyalty: LoyaltySettings;
  specials: SpecialsSettings;
  operations: OperationsSettings;
  payments: PaymentSettings;
}

export interface BrandTheme {
  primary: string;
  primaryDark: string;
  accent: string;
  surface: string;
  ink: string;
  source: 'default' | 'logo' | 'manual';
}

export interface RestaurantProfile {
  name: string;
  slug: string;
  tagline: string;
  logoText: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
}

export interface Restaurant extends RestaurantProfile {
  id: string;
  logoUrl: string;
  theme: BrandTheme;
  currency: 'INR';
  businessType: BusinessType;
  /** Enabled fulfilment modes; the first entry is the default. */
  fulfilmentModes: FulfilmentMode[];
  settings: RestaurantSettings;
  setupCompleted: boolean;
  createdAt: string;
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  tableNumber: number;
  label: string;
  qrCode: string;
  active: boolean;
}

export type TableDerivedStatus = 'available' | 'occupied' | 'payment_pending';

export interface TableSession {
  id: string;
  restaurantId: string;
  tableId: string;
  openedAt: string;
  closedAt: string | null;
  status: 'open' | 'closed';
  closedBy: string | null;
}

export interface MenuCategory {
  id: string;
  restaurantId: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface CustomizationOption {
  id: string;
  groupId: string;
  name: string;
  priceModifierPaise: number;
  sortOrder: number;
  active: boolean;
}

export interface CustomizationGroup {
  id: string;
  restaurantId: string;
  name: string;
  selectionType: 'single' | 'multiple';
  required: boolean;
  minSelection: number;
  maxSelection: number;
  sortOrder: number;
  options: CustomizationOption[];
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  pricePaise: number;
  imageUrl: string;
  available: boolean;
  sortOrder: number;
  preparationMinutes: number | null;
  taxOverrideBps: number | null;
  groupIds: string[];
  featured: boolean;
}

export interface OrderItemOption {
  id: string;
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceModifierPaise: number;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  description: string;
  imageUrl: string;
  quantity: number;
  unitPricePaise: number;
  options: OrderItemOption[];
  notes: string;
  lineTotalPaise: number;
}

export interface Order {
  id: string;
  restaurantId: string;
  tableId: string;
  sessionId: string;
  /** Optional anonymous device token used for guest loyalty progress. Never an account. */
  guestToken?: string;
  orderNumber: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  delayed: boolean;
  estimatedMinutes: number;
  subtotalPaise: number;
  taxPaise: number;
  serviceChargePaise: number;
  totalPaise: number;
  notes: string;
  createdAt: string;
  startedPreparingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  /**
   * Set only when the guest confirms they received a served order. Staff can
   * still close a served order if the guest never responds, so this is optional
   * history rather than a blocker for payment or session close.
   */
  receivedAt: string | null;
  /** The guest's latest response to the "did you receive it?" prompt. */
  servedResponse: 'received' | 'not_yet' | null;
  servedResponseAt: string | null;
  closedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  items: OrderItem[];
}

export interface Payment {
  id: string;
  restaurantId: string;
  orderId: string;
  method: 'upi_demo' | 'gateway_sandbox' | 'cash';
  amountPaise: number;
  tipPaise: number;
  status: 'pending' | 'succeeded' | 'failed' | 'refunded';
  transactionReference: string;
  createdAt: string;
  confirmedAt: string | null;
  /** Staff role that confirmed a cash payment (audit trail). */
  cashConfirmedBy?: StaffRole | null;
  /** Set for gateway payments; links the payment to its intent and receipt. */
  intentId?: string;
  sessionId?: string;
  receiptNumber?: string;
  reconciliationState?: 'not_required' | 'pending' | 'matched' | 'unmatched';
  gatewayReference?: string;
}

export type PaymentIntentStatus = 'created' | 'pending' | 'succeeded' | 'failed' | 'cancelled';

export interface PaymentIntent {
  id: string;
  restaurantId: string;
  sessionId: string;
  orderIds: string[];
  amountPaise: number;
  tipPaise: number;
  gateway: 'razorpay_sandbox' | 'local_simulator';
  gatewayOrderId: string;
  status: PaymentIntentStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  failureReason: string;
  receiptNumber: string;
  processedEventIds: string[];
  checkoutKeyId?: string;
}

export type NotificationEventType =
  | 'order_new'
  | 'order_ready'
  | 'order_served'
  | 'order_received'
  | 'assistance_request'
  | 'water_request'
  | 'bill_request'
  | 'payment_success'
  | 'payment_pending'
  | 'payment_failure'
  | 'order_delay'
  | 'feedback_new';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface NotificationRecord {
  id: string;
  restaurantId: string;
  event: NotificationEventType;
  priority: NotificationPriority;
  title: string;
  body: string;
  roles: Role[];
  tableId: string | null;
  orderId: string | null;
  requestId: string | null;
  readBy: Role[];
  createdAt: string;
}

export type LoyaltyActivityType = 'visit' | 'reward_earned' | 'redemption';

export interface LoyaltyActivity {
  id: string;
  restaurantId: string;
  customerId: string | null;
  /** Optional guest-only identifier kept in the browser; never an account. */
  guestToken: string;
  sessionId: string;
  orderId: string;
  type: LoyaltyActivityType;
  eventKey: string;
  visitsAfter: number;
  rewardDescription: string;
  note: string;
  redeemedActivityId?: string;
  /** Present when a reward is earned. */
  rewardId?: string;
  createdAt: string;
}

export type LoyaltyRewardStatus = 'active' | 'redeemed' | 'expired';

export interface LoyaltyReward {
  id: string;
  restaurantId: string;
  customerId: string | null;
  guestToken: string;
  /** The visit activity that triggered this reward. */
  sourceActivityId: string;
  code: string;
  description: string;
  status: LoyaltyRewardStatus;
  issuedAt: string;
  expiresAt: string;
  redeemedAt: string | null;
  redeemedBy: StaffRole | null;
  note: string;
}

export interface Feedback {
  id: string;
  restaurantId: string;
  orderId: string;
  rating: number;
  message: string;
  createdAt: string;
}

export interface AssistanceRequest {
  id: string;
  restaurantId: string;
  tableId: string;
  orderId: string | null;
  requestType: RequestType;
  status: RequestStatus;
  note: string;
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  escalatedAt?: string | null;
}

export interface CustomerRecord {
  id: string;
  restaurantId: string;
  name: string;
  phone: string;
  /** Links an optional guest identification to the anonymous browser token. */
  guestToken?: string;
  /** Explicit loyalty/marketing consent captured at enrollment (opt-in only). */
  loyaltyConsent?: boolean;
  loyaltyConsentAt?: string | null;
  consentStatus: 'none' | 'marketing_opt_in' | 'marketing_opt_out';
  loyaltyPoints: number;
  visits: number;
  lastVisit: string;
  createdAt: string;
}

export interface StaffRecord {
  id: string;
  restaurantId: string;
  name: string;
  role: StaffRole;
  accountStatus: 'active' | 'disabled';
  createdAt: string;
}

export interface Snapshot {
  version: number;
  adapter: 'supabase' | 'local';
  generatedAt: string;
  restaurant: Restaurant;
  tables: RestaurantTable[];
  sessions: TableSession[];
  categories: MenuCategory[];
  menuItems: MenuItem[];
  groups: CustomizationGroup[];
  orders: Order[];
  payments: Payment[];
  paymentIntents: PaymentIntent[];
  notifications: NotificationRecord[];
  loyaltyActivity: LoyaltyActivity[];
  loyaltyRewards: LoyaltyReward[];
  feedback: Feedback[];
  assistance: AssistanceRequest[];
  customers: CustomerRecord[];
  staff: StaffRecord[];
}

export interface CartOptionSelection {
  groupId: string;
  optionId: string;
}

export interface CartLine {
  key: string;
  menuItemId: string;
  quantity: number;
  options: CartOptionSelection[];
  notes: string;
}

export interface CartPricing {
  unitPricePaise: number;
  lineTotalPaise: number;
  optionLabels: string[];
}
