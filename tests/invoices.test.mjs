import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoice,
  financialYear,
  invoiceNumberFor,
  taxBreakupFor,
} from '../lib/invoices/invoice.ts';
import { buildInvoicePdf, formatPaiseForPdf } from '../lib/invoices/pdf.ts';

function snapshot(overrides = {}) {
  return {
    restaurant: {
      name: 'The Olive Kitchen',
      address: '12 Market Road, Pune',
      phone: '+91 90000 00000',
      email: 'hello@example.test',
      gstin: '27ABCDE1234F1Z5',
      settings: { taxBps: 500, taxBreakup: 'cgst_sgst' },
      ...overrides.restaurant,
    },
    payments: overrides.payments ?? [],
  };
}

function bill(overrides = {}) {
  return {
    sessionId: 'session_1',
    orderIds: [],
    orderNumbers: [105, 106],
    amountPaise: 0,
    paidPaise: 33800,
    totalPaise: 33800,
    subtotalPaise: 30000,
    taxPaise: 1500,
    serviceChargePaise: 2300,
    discountPaise: 0,
    orders: [
      {
        id: 'order_105',
        orderNumber: 105,
        status: 'closed',
        paymentStatus: 'paid',
        subtotalPaise: 15000,
        taxPaise: 750,
        serviceChargePaise: 1100,
        discountPaise: 0,
        totalPaise: 16850,
        paid: true,
        received: true,
        items: [
          {
            name: 'Margherita Pizza',
            quantity: 2,
            unitPricePaise: 7500,
            lineTotalPaise: 15000,
            options: ['Regular crust'],
            notes: 'Light basil',
          },
        ],
      },
      {
        id: 'order_106',
        orderNumber: 106,
        status: 'closed',
        paymentStatus: 'paid',
        subtotalPaise: 15000,
        taxPaise: 750,
        serviceChargePaise: 1200,
        discountPaise: 0,
        totalPaise: 16950,
        paid: true,
        received: true,
        items: [
          {
            name: 'Chocolate Cake (large)',
            quantity: 1,
            unitPricePaise: 15000,
            lineTotalPaise: 15000,
            options: [],
            notes: '',
          },
        ],
      },
    ],
    ...overrides,
  };
}

test('financial year switches on 1 April and formats two digits', () => {
  assert.equal(financialYear('2026-03-31T18:29:59.000Z'), '2025-26');
  assert.equal(financialYear('2026-04-01T00:00:00.000Z'), '2026-27');
  assert.equal(financialYear('2029-12-31T00:00:00.000Z'), '2029-30');
});

test('invoice numbers use the lowest order number as a monotonic sequence', () => {
  assert.equal(invoiceNumberFor([105, 106], '2026-12-10T10:00:00.000Z'), 'INV/2026-27/000105');
  assert.equal(invoiceNumberFor([7], '2026-12-10T10:00:00.000Z'), 'INV/2026-27/000007');
  assert.notEqual(
    invoiceNumberFor([105, 106], '2026-12-10T10:00:00.000Z'),
    invoiceNumberFor([107], '2026-12-10T10:00:00.000Z'),
  );
});

test('GST breakup splits the authoritative tax total without losing a paisa', () => {
  const split = taxBreakupFor({ taxBps: 500, taxBreakup: 'cgst_sgst' }, 1501);
  assert.deepEqual(split, [
    { label: 'CGST', rateBps: 250, amountPaise: 750 },
    { label: 'SGST', rateBps: 250, amountPaise: 751 },
  ]);
  assert.equal(split.reduce((sum, line) => sum + line.amountPaise, 0), 1501);

  assert.deepEqual(taxBreakupFor({ taxBps: 500, taxBreakup: 'igst' }, 1500), [
    { label: 'IGST', rateBps: 500, amountPaise: 1500 },
  ]);
  assert.deepEqual(taxBreakupFor({ taxBps: 500, taxBreakup: 'cgst_sgst' }, 0), []);
});

test('invoice mirrors the server bill totals and item lines', () => {
  const invoice = buildInvoice(snapshot(), bill(), { issuedAt: '2026-12-10T10:00:00.000Z' });
  assert.equal(invoice.invoiceNumber, 'INV/2026-27/000105');
  assert.equal(invoice.subtotalPaise, 30000);
  assert.equal(invoice.taxPaise, 1500);
  assert.equal(invoice.serviceChargePaise, 2300);
  assert.equal(invoice.totalPaise, 33800);
  assert.equal(invoice.amountPaise, 0);
  assert.equal(invoice.paymentStatus, 'paid');
  assert.deepEqual(invoice.orderNumbers, [105, 106]);
  assert.equal(invoice.lines.length, 2);
  assert.equal(invoice.lines[1].name, 'Chocolate Cake (large)');
  assert.equal(invoice.taxBreakup.reduce((sum, line) => sum + line.amountPaise, 0), invoice.taxPaise);
});

test('an unpaid invoice is labelled unpaid and keeps the amount due', () => {
  const invoice = buildInvoice(snapshot(), bill({ amountPaise: 33800, paidPaise: 0 }));
  assert.equal(invoice.paymentStatus, 'unpaid');
  assert.equal(invoice.amountPaise, 33800);
});

test('the PDF is deterministic, self-contained and escapes parentheses', () => {
  const invoice = buildInvoice(snapshot(), bill(), { issuedAt: '2026-12-10T10:00:00.000Z' });
  const pdf = buildInvoicePdf(invoice);
  const raw = pdf.toString('binary');

  assert.ok(raw.startsWith('%PDF-1.4\n'));
  assert.ok(raw.endsWith('%%EOF\n'));
  assert.ok(raw.includes('/Type /Catalog'));
  assert.ok(raw.includes('/BaseFont /Helvetica'));
  assert.ok(raw.includes('/Count 1'));
  assert.ok(raw.includes('INV/2026-27/000105'));
  assert.ok(raw.includes('Chocolate Cake \\(large\\)'), 'PDF text must escape parentheses');
  assert.equal(formatPaiseForPdf(33800), 'Rs 338.00');
});

test('long bills paginate instead of clipping items', () => {
  const many = bill();
  many.orders = Array.from({ length: 60 }, (_, index) => ({
    id: `order_${index}`,
    orderNumber: 200 + index,
    status: 'closed',
    paymentStatus: 'paid',
    subtotalPaise: 100,
    taxPaise: 5,
    serviceChargePaise: 0,
    discountPaise: 0,
    totalPaise: 105,
    paid: true,
    received: true,
    items: [
      { name: `Item ${index}`, quantity: 1, unitPricePaise: 100, lineTotalPaise: 100, options: [], notes: '' },
    ],
  }));
  const invoice = buildInvoice(snapshot(), many, { issuedAt: '2026-12-10T10:00:00.000Z' });
  const raw = buildInvoicePdf(invoice).toString('binary');
  assert.match(raw, /\/Count [2-9]/);
  assert.ok(raw.includes('Item 59'));
});
