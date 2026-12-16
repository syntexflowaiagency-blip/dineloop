import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { inferDataAdapterMode } from '@/lib/data/configuration';
import { getStaffSession } from '@/lib/auth';
import { isPaymentSimulatorAllowed } from '@/lib/auth/demo-mode';
import { DomainError } from '@/lib/domain/rules';
import { simulatorSignature } from '@/lib/payments/gateway';
import { processPaymentWebhook } from '@/lib/payments/process';
import { errorResponse } from '@/lib/server/respond';
import { assertGuestPaymentTargetScope, customerScopeFromRequest } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Sandbox-only shortcut used by the local simulator checkout. It builds a
 * gateway-shaped event, signs it with the simulator secret, and then runs the
 * exact same signature-verified webhook pipeline. This route returns 404
 * outside local demo mode and refuses to run unless the restaurant is
 * configured for the local simulator.
 */
export async function POST(request: Request) {
  try {
    if (!isPaymentSimulatorAllowed(process.env, inferDataAdapterMode(process.env))) {
      throw new DomainError('NOT_FOUND', 'Payment simulator is disabled.', 404);
    }

    const body = (await request.json().catch(() => null)) as
      | { intentId?: string; outcome?: 'success' | 'failure' | 'pending'; eventId?: string }
      | null;
    if (!body?.intentId || !body.outcome) {
      throw new DomainError('VALIDATION_ERROR', 'A payment request and outcome are required.', 400);
    }
    if (!['success', 'failure', 'pending'].includes(body.outcome)) {
      throw new DomainError('VALIDATION_ERROR', 'Outcome must be success, failure or pending.', 400);
    }

    const adapter = await getAdapter();
    if (!isPaymentSimulatorAllowed(process.env, adapter.name)) {
      throw new DomainError('NOT_FOUND', 'Payment simulator is disabled.', 404);
    }
    const snapshot = await adapter.getSnapshot();
    const staff = await getStaffSession(request);
    if (!staff) {
      assertGuestPaymentTargetScope({ intentId: body.intentId }, snapshot, customerScopeFromRequest(request).guestToken);
    }
    if (snapshot.restaurant.settings.payments.provider !== 'local_simulator') {
      throw new DomainError('CONFLICT', 'The local simulator is not the configured payment provider.', 409);
    }
    const intent = snapshot.paymentIntents.find((entry) => entry.id === body.intentId);
    if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
    if (intent.gateway !== 'local_simulator') {
      throw new DomainError('CONFLICT', 'This payment request belongs to another gateway.', 409);
    }
    if (intent.status === 'succeeded') {
      return NextResponse.json(
        { ok: true, intentId: intent.id, status: 'succeeded', alreadySettled: true },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const event = body.outcome === 'success'
      ? 'payment.captured'
      : body.outcome === 'failure'
        ? 'payment.failed'
        : 'payment.authorized';
    const eventId = (body.eventId ?? `sim:${intent.id}:${body.outcome}`).slice(0, 180);
    const rawBody = JSON.stringify({
      event_id: eventId,
      event,
      payload: {
        payment: {
          entity: {
            id: `sim_pay_${intent.id}`,
            order_id: intent.gatewayOrderId,
            amount: intent.amountPaise,
            currency: 'INR',
            status: body.outcome === 'success' ? 'captured' : body.outcome === 'failure' ? 'failed' : 'authorized',
            error_description: body.outcome === 'failure' ? 'Simulated gateway decline.' : undefined,
          },
        },
      },
    });
    const signature = simulatorSignature(rawBody);
    const result = await processPaymentWebhook(rawBody, signature);
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
