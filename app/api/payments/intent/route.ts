import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { DomainError, payableSessionOrders } from '@/lib/domain/rules';
import type { Mutation } from '@/lib/domain/reducer';
import { getGateway } from '@/lib/payments/gateway';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

/**
 * Creates a sandbox gateway order server-side. The browser never supplies an
 * amount or a gateway id; both are derived from the current snapshot.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as { sessionId?: string; tipPaise?: number } | null;
    if (!body?.sessionId || typeof body.sessionId !== 'string') {
      throw new DomainError('VALIDATION_ERROR', 'A table session is required.');
    }
    const tipInput = body.tipPaise ?? 0;
    if (!Number.isInteger(tipInput) || tipInput < 0 || tipInput > 100_000) {
      throw new DomainError('VALIDATION_ERROR', 'Tip must be a non-negative amount under ₹1,000.');
    }

    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const settings = snapshot.restaurant.settings;
    if (settings.payments.provider === 'none') {
      throw new DomainError('CONFLICT', 'Payments are not configured for this restaurant.', 409);
    }
    if (settings.payments.mode !== 'sandbox') {
      throw new DomainError('CONFLICT', 'Only sandbox payments are supported in this build.', 409);
    }

    const session = snapshot.sessions.find((entry) => entry.id === body.sessionId && entry.status === 'open');
    if (!session) throw new DomainError('NOT_FOUND', 'Open table session not found.', 404);

    const payable = payableSessionOrders(snapshot, session.id);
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
        session_id: session.id,
        source: 'tableflow_sandbox',
      },
    });

    const mutation: Mutation = {
      type: 'CREATE_PAYMENT_INTENT',
      role: 'customer',
      sessionId: session.id,
      tipPaise,
      gateway: gateway.kind,
      gatewayOrderId: created.id,
      expectedAmountPaise: amountPaise,
      checkoutKeyId: created.keyId,
    };
    const updated = await adapter.apply(mutation);
    const intent = updated.paymentIntents.find((entry) => entry.gatewayOrderId === created.id && entry.status === 'created');
    if (!intent) throw new DomainError('PAYMENT_GATEWAY_ERROR', 'Payment request could not be saved.', 502);

    const table = snapshot.tables.find((entry) => entry.id === session.tableId);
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
          description: `Table ${table?.label ?? 'order'} · ${payable.map((order) => `#${order.orderNumber}`).join(', ')}`,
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
