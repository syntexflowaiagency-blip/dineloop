import type { Snapshot } from '@/lib/domain/types';

export type ReconciliationState = 'settled' | 'partially_refunded' | 'refunded' | 'unsettled' | 'failed' | 'mismatched';

export interface ReconciliationRow {
  intentId: string;
  receiptNumber: string;
  gateway: string;
  expectedPaise: number;
  refundedPaise: number;
  settledPaise: number;
  state: ReconciliationState;
  note: string;
}

export interface ReconciliationReport {
  generatedAt: string;
  totals: {
    intents: number;
    settledPaise: number;
    refundedPaise: number;
    unsettledPaise: number;
    failedPaise: number;
    mismatched: number;
  };
  rows: ReconciliationRow[];
}

/**
 * Pure, fixture-testable reconciliation. Compares each payment intent with the
 * settled payment records and order payment flags. Amounts stay in integer
 * paise so the report can be checked line by line against gateway settlements.
 */
export function reconcilePayments(snapshot: Snapshot, now = new Date().toISOString()): ReconciliationReport {
  const rows: ReconciliationRow[] = [];
  const knownIntentIds = new Set(snapshot.paymentIntents.map((intent) => intent.id));

  for (const intent of snapshot.paymentIntents) {
    const refundedPaise = intent.refundedPaise ?? 0;
    const settledPayments = snapshot.payments.filter(
      (payment) => payment.intentId === intent.id && (payment.status === 'succeeded' || payment.status === 'refunded'),
    );
    const settledPaise = settledPayments.reduce(
      (sum, payment) => sum + payment.amountPaise - (payment.refundedPaise ?? 0),
      0,
    );
    const expectedNet = intent.amountPaise - refundedPaise;
    const orders = snapshot.orders.filter((order) => intent.orderIds.includes(order.id));

    let state: ReconciliationState;
    let note = '';
    if (intent.status === 'refunded') {
      state = 'refunded';
    } else if (intent.status === 'failed' || intent.status === 'cancelled') {
      state = 'failed';
    } else if (intent.status === 'succeeded') {
      const amountsMatch = settledPaise === expectedNet;
      const ordersPaid = orders.every((order) => order.paymentStatus === 'paid' || order.paymentStatus === 'refunded');
      if (!amountsMatch || !ordersPaid || settledPayments.length === 0) {
        state = 'mismatched';
        note = !settledPayments.length
          ? 'Intent is settled but no matching payment record exists.'
          : !amountsMatch
            ? `Settled ${settledPaise} paise does not equal net ${expectedNet} paise.`
            : 'One or more orders are not marked paid.';
      } else {
        state = refundedPaise > 0 ? 'partially_refunded' : 'settled';
      }
    } else {
      state = 'unsettled';
    }

    rows.push({
      intentId: intent.id,
      receiptNumber: intent.receiptNumber,
      gateway: intent.gateway,
      expectedPaise: intent.amountPaise,
      refundedPaise,
      settledPaise,
      state,
      note,
    });
  }

  for (const payment of snapshot.payments) {
    if (!payment.intentId || knownIntentIds.has(payment.intentId)) continue;
    rows.push({
      intentId: payment.intentId,
      receiptNumber: payment.receiptNumber ?? '',
      gateway: payment.method,
      expectedPaise: payment.amountPaise,
      refundedPaise: payment.refundedPaise ?? 0,
      settledPaise: payment.amountPaise,
      state: 'mismatched',
      note: 'Payment references an intent that no longer exists.',
    });
  }

  const totals = rows.reduce(
    (acc, row) => {
      acc.intents += 1;
      if (row.state === 'settled' || row.state === 'partially_refunded' || row.state === 'refunded') {
        acc.settledPaise += row.expectedPaise;
        acc.refundedPaise += row.refundedPaise;
      } else if (row.state === 'unsettled') {
        acc.unsettledPaise += row.expectedPaise;
      } else if (row.state === 'failed') {
        acc.failedPaise += row.expectedPaise;
      }
      if (row.state === 'mismatched') acc.mismatched += 1;
      return acc;
    },
    { intents: 0, settledPaise: 0, refundedPaise: 0, unsettledPaise: 0, failedPaise: 0, mismatched: 0 },
  );

  return { generatedAt: now, totals, rows };
}
