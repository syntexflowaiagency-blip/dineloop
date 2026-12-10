import type { SessionBillPreview } from '@/lib/domain/rules';
import type { Restaurant, Snapshot } from '@/lib/domain/types';

export interface InvoiceTaxLine {
  label: string;
  rateBps: number;
  amountPaise: number;
}

export interface InvoiceLine {
  orderNumber: number;
  name: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  options: string[];
  notes: string;
}

export interface InvoiceDocument {
  invoiceNumber: string;
  issuedAt: string;
  currency: 'INR';
  restaurant: Pick<Restaurant, 'name' | 'address' | 'phone' | 'email' | 'gstin'>;
  orderNumbers: number[];
  lines: InvoiceLine[];
  subtotalPaise: number;
  taxPaise: number;
  serviceChargePaise: number;
  discountPaise: number;
  totalPaise: number;
  paidPaise: number;
  amountPaise: number;
  taxBreakup: InvoiceTaxLine[];
  paymentStatus: 'paid' | 'unpaid' | 'complimentary';
  payment: {
    method: string | null;
    receiptNumber: string | null;
    confirmedAt: string | null;
  };
}

/** Indian financial year (April–March) for an ISO timestamp, e.g. `2026-27`. */
export function financialYear(iso: string): string {
  const date = new Date(iso);
  const valid = Number.isFinite(date.getTime()) ? date : new Date();
  const year = valid.getUTCFullYear();
  const startYear = valid.getUTCMonth() >= 3 ? year : year - 1;
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

/**
 * Invoice numbers are deterministic and separate from payment receipt numbers.
 * The lowest order number in the bill provides a monotonic sequence; order
 * numbers are already unique and increasing per restaurant.
 */
export function invoiceNumberFor(orderNumbers: number[], issuedAt: string): string {
  const sequence = orderNumbers.length > 0 ? Math.min(...orderNumbers) : 0;
  return `INV/${financialYear(issuedAt)}/${String(sequence).padStart(6, '0')}`;
}

export function taxBreakupFor(
  settings: Pick<Restaurant['settings'], 'taxBps' | 'taxBreakup'>,
  taxPaise: number,
): InvoiceTaxLine[] {
  if (taxPaise <= 0) return [];
  if (settings.taxBreakup === 'igst') {
    return [{ label: 'IGST', rateBps: settings.taxBps, amountPaise: taxPaise }];
  }
  const cgst = Math.floor(taxPaise / 2);
  const halfRate = Math.round(settings.taxBps / 2);
  return [
    { label: 'CGST', rateBps: halfRate, amountPaise: cgst },
    { label: 'SGST', rateBps: settings.taxBps - halfRate, amountPaise: taxPaise - cgst },
  ];
}

/**
 * Builds an invoice purely from server-authoritative data. The caller passes
 * the same bill preview the payment flow uses, so the PDF cannot disagree with
 * the amount charged by the browser or shown on screen.
 */
export function buildInvoice(
  snapshot: Snapshot,
  bill: SessionBillPreview,
  options: { issuedAt?: string } = {},
): InvoiceDocument {
  const issuedAt = options.issuedAt ?? new Date().toISOString();
  const restaurant = snapshot.restaurant;
  const orderIds = new Set(bill.orders.map((order) => order.id));
  const latestPayment = snapshot.payments
    .filter(
      (payment) =>
        payment.status === 'succeeded' &&
        (orderIds.has(payment.orderId) ||
          Boolean(payment.sessionId && payment.sessionId === bill.sessionId)),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;

  const paymentStatus =
    bill.totalPaise === 0
      ? 'complimentary'
      : bill.amountPaise === 0
        ? 'paid'
        : 'unpaid';

  return {
    invoiceNumber: invoiceNumberFor(
      bill.orderNumbers.length > 0 ? bill.orderNumbers : bill.orders.map((order) => order.orderNumber),
      issuedAt,
    ),
    issuedAt,
    currency: 'INR',
    restaurant: {
      name: restaurant.name,
      address: restaurant.address,
      phone: restaurant.phone,
      email: restaurant.email,
      gstin: restaurant.gstin,
    },
    orderNumbers: bill.orders.map((order) => order.orderNumber),
    lines: bill.orders.flatMap((order) =>
      order.items.map((item) => ({
        orderNumber: order.orderNumber,
        name: item.name,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.lineTotalPaise,
        options: item.options,
        notes: item.notes,
      })),
    ),
    subtotalPaise: bill.subtotalPaise,
    taxPaise: bill.taxPaise,
    serviceChargePaise: bill.serviceChargePaise,
    discountPaise: bill.discountPaise,
    totalPaise: bill.totalPaise,
    paidPaise: bill.paidPaise,
    amountPaise: bill.amountPaise,
    taxBreakup: taxBreakupFor(restaurant.settings, bill.taxPaise),
    paymentStatus,
    payment: {
      method: latestPayment?.method ?? null,
      receiptNumber: latestPayment?.receiptNumber ?? null,
      confirmedAt: latestPayment?.confirmedAt ?? null,
    },
  };
}
