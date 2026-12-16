import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { isPaymentSimulatorAllowed } from '@/lib/auth/demo-mode';
import { DomainError, payableOrderForDirectBill, payableSessionOrders } from '@/lib/domain/rules';
import type { Mutation } from '@/lib/domain/reducer';
import { getGateway } from '@/lib/payments/gateway';
import { errorResponse } from '@/lib/server/respond';
import { assertGuestPaymentTargetScope, customerScopeFromRequest } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Creates a sandbox gateway order server-side. Supports both open table
 * sessions (`sessionId`) and standalone counter/pickup orders (`orderId`).
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      sessionId?: string | null;
      orderId?: string | null;
      tipPaise?: number;
    } | null;
    const rawSessionId = typeof body?.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null;
    const rawOrderId = typeof body?.orderId === 'string' && body.orderId.trim() ? body.orderId.trim() : null;
    if (!rawSessionId && !rawOrderId) {
      throw new DomainError('VALIDATION_ERROR', 'A table session or order is required.');
    }
    const tipInput = body?.tipPaise ?? 0;
    if (!Number.isInteger(tipInput) || tipInput < 0 || tipInput > 100_000) {
      throw new DomainError('VALIDATION_ERROR', 'Tip must be a non-negative amount under ₹1,000.');
    }

    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const staff = await getStaffSession(request);
    if (!staff) {
      assertGuestPaymentTargetScope(
        { sessionId: rawSessionId, orderId: rawOrderId },
        snapshot,
        customerScopeFromRequest(request).guestToken,
      );
    }

    const settings = snapshot.restaurant.settings;
    if (settings.payments.provider === 'none') {
      throw new DomainError('CONFLICT', 'Payments are not configured for this restaurant.', 409);
    }
    if (
      settings.payments.provider === 'local_simulator' &&
      !isPaymentSimulatorAllowed(process.env, adapter.name)
    ) {
      throw new DomainError('NOT_FOUND', 'Payment simulator is disabled.', 404);
    }
    if (settings.payments.mode !== 'sandbox') {
      throw new DomainError('CONFLICT', 'Only sandbox payments are supported in this build.', 409);
    }

    let resolvedSessionId: string | null = rawSessionId;
    let resolvedOrderId: string | null = rawOrderId;
    let payable = [];

    if (rawSessionId) {
      const session = snapshot.sessions.find((entry) => entry.id === rawSessionId && entry.status === 'open');
      if (!session) throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
      resolvedOrderId = null;
      payable = payableSessionOrders(snapshot, session.id);
    } else {
      const targetOrder = snapshot.orders.find((entry) => entry.id === rawOrderId);
      if (!targetOrder) throw new DomainError('NOT_FOUND', 'Order not found.', 404);
      if (targetOrder.sessionId) {
        const session = snapshot.sessions.find((entry) => entry.id === targetOrder.sessionId && entry.status === 'open');
        if (!session) throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);
        resolvedSessionId = session.id;
        resolvedOrderId = null;
        payable = payableSessionOrders(snapshot, session.id);
      } else {
        resolvedSessionId = null;
        resolvedOrderId = targetOrder.id;
        payable = payableOrderForDirectBill(snapshot, targetOrder.id);
      }
    }

    if (payable.length === 0) {
      throw new DomainError('CONFLICT', 'This bill is settled or already has a payment in progress.', 409);
    }
    const tipPaise = settings.tippingEnabled ? tipInput : 0;
    const amountPaise = payable.reduce((sum, order) => sum + order.totalPaise, 0) + tipPaise;
    if (amountPaise < 100) throw new DomainError('VALIDATION_ERROR', 'The bill must be at least ₹1.');

    const gateway = getGateway(settings.payments.provider);
    const receipt = `tf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`.slice(0, 40);
    const created = await gateway.createOrder({
      amountPaise,
      receipt,
      notes: {
        restaurant_id: snapshot.restaurant.id,
        session_id: resolvedSessionId ?? '',
        order_id: resolvedOrderId ?? payable[0].id,
        source: 'tableflow_sandbox',
      },
    });

    const mutation: Mutation = {
      type: 'CREATE_PAYMENT_INTENT',
      role: 'customer',
      sessionId: resolvedSessionId,
      orderId: resolvedOrderId,
      tipPaise,
      gateway: gateway.kind,
      gatewayOrderId: created.id,
      expectedAmountPaise: amountPaise,
      checkoutKeyId: created.keyId,
    };
    const updated = await adapter.apply(mutation);
    const intent = updated.paymentIntents.find((entry) => entry.gatewayOrderId === created.id && entry.status === 'created');
    if (!intent) throw new DomainError('PAYMENT_GATEWAY_ERROR', 'Payment request could not be saved.', 502);

    const table = payable[0]?.tableId
      ? snapshot.tables.find((entry) => entry.id === payable[0].tableId)
      : null;
    const label = table
      ? `Table ${table.label}`
      : payable[0]?.fulfilmentMode === 'pickup'
        ? `Pickup ${payable[0].pickupCode ?? `#${payable[0].orderNumber}`}`
        : `Counter ${payable[0]?.pickupCode ?? `#${payable[0]?.orderNumber ?? ''}`}`;

    return NextResponse.json(
      {
        intent,
        intentId: intent.id,
        amountPaise: intent.amountPaise,
        outstandingPaise: intent.amountPaise,
        orderNumbers: payable.map((order) => order.orderNumber),
        gateway: gateway.kind,
        simulator: gateway.kind === 'local_simulator',
        checkout: {
          orderId: created.id,
          keyId: created.keyId,
          amountPaise: intent.amountPaise,
          currency: 'INR',
          name: snapshot.restaurant.name,
          description: `${label} · ${payable.map((order) => `#${order.orderNumber}`).join(', ')}`,
          image: snapshot.restaurant.logoUrl || undefined,
          theme: { color: snapshot.restaurant.theme.primary },
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
