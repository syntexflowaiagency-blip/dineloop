import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { DomainError } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';
import { assertGuestPaymentTargetScope, customerScopeFromRequest } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Releases an unsubmitted ('created') payment intent when a customer dismisses
 * the gateway checkout modal before submitting payment. Pending or succeeded
 * intents cannot be cancelled through this route.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { intentId?: string; reason?: string } | null;
    if (!body?.intentId || typeof body.intentId !== 'string') {
      throw new DomainError('VALIDATION_ERROR', 'A payment request is required.');
    }

    const adapter = await getAdapter();
    const staff = await getStaffSession(request);
    if (!staff) {
      const snapshot = await adapter.getSnapshot();
      assertGuestPaymentTargetScope({ intentId: body.intentId }, snapshot, customerScopeFromRequest(request).guestToken);
    }
    const updated = await adapter.apply({
      type: 'CANCEL_PAYMENT_INTENT',
      role: 'customer',
      intentId: body.intentId,
      reason: body.reason,
    });
    const intent = updated.paymentIntents.find((entry) => entry.id === body.intentId) ?? null;
    return NextResponse.json({ ok: true, intent }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
