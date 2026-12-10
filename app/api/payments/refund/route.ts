import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { DomainError } from '@/lib/domain/rules';
import type { Mutation } from '@/lib/domain/reducer';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

type RefundBody = {
  intentId?: string;
  amountPaise?: number;
  reason?: string;
  gatewayRefundId?: string;
};

/**
 * Records a full or partial refund against a settled intent. This route keeps
 * DineLoop's ledger authoritative; calling the Razorpay refunds API still needs
 * live credentials and is intentionally not attempted here.
 */
export async function POST(request: Request) {
  try {
    const session = await requireStaff(request, ['owner', 'manager']);
    const body = (await request.json().catch(() => null)) as RefundBody | null;
    const intentId = (body?.intentId ?? '').trim();
    if (!intentId) throw new DomainError('VALIDATION_ERROR', 'A payment intent is required.');

    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const intent = snapshot.paymentIntents.find((entry) => entry.id === intentId);
    if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);

    const amountPaise = body?.amountPaise ?? intent.amountPaise - (intent.refundedPaise ?? 0);
    const mutation: Mutation = {
      type: 'REFUND_PAYMENT',
      role: session.role,
      intentId,
      amountPaise,
      reason: body?.reason,
      gatewayRefundId: body?.gatewayRefundId,
    };
    const updated = await adapter.apply(mutation);
    const updatedIntent = updated.paymentIntents.find((entry) => entry.id === intentId);
    return NextResponse.json(
      {
        ok: true,
        intent: updatedIntent,
        gatewayRefund: 'not_attempted',
        note: 'Ledger refund recorded. Attempt the gateway refund from the Razorpay dashboard until live refund credentials are configured.',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
