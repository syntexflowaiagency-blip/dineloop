import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { isPaymentSimulatorAllowed } from '@/lib/auth/demo-mode';
import { DomainError } from '@/lib/domain/rules';
import type { Mutation } from '@/lib/domain/reducer';
import { getGateway, razorpayConfig, assertRazorpayGatewayUsable } from '@/lib/payments/gateway';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

type VerifyBody = {
  orderId?: string;
  paymentId?: string;
  signature?: string;
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
};

type RazorpayPayment = {
  id?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  status?: string;
  captured?: boolean;
  error_description?: string;
};

async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPayment> {
  const config = razorpayConfig();
  assertRazorpayGatewayUsable(config);
  const keyId = config.keyId;
  const keySecret = config.keySecret;
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}` },
    cache: 'no-store',
  });
  const payload = (await response.json().catch(() => null)) as RazorpayPayment | null;
  if (!response.ok || !payload?.id) {
    throw new DomainError('PAYMENT_GATEWAY_ERROR', 'Razorpay payment could not be verified.', 502);
  }
  return payload;
}

/**
 * Checkout completion fast-path. The frontend may call this after Razorpay
 * checkout closes, but success is only applied after the signature is verified
 * server-side and the payment entity is re-read from Razorpay with the secret.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as VerifyBody | null;
    const orderId = (body?.razorpay_order_id ?? body?.orderId ?? '').trim();
    const paymentId = (body?.razorpay_payment_id ?? body?.paymentId ?? '').trim();
    const signature = (body?.razorpay_signature ?? body?.signature ?? '').trim();
    if (!orderId || !paymentId || !signature) {
      throw new DomainError('VALIDATION_ERROR', 'Checkout verification fields are required.', 400);
    }

    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const intent = snapshot.paymentIntents.find((entry) => entry.gatewayOrderId === orderId);
    if (!intent) throw new DomainError('NOT_FOUND', 'Payment request not found.', 404);
    if (
      intent.gateway === 'local_simulator' &&
      !isPaymentSimulatorAllowed(process.env, adapter.name)
    ) {
      throw new DomainError('NOT_FOUND', 'Payment simulator is disabled.', 404);
    }

    const gateway = getGateway(intent.gateway);
    if (!gateway.verifyCheckout(orderId, paymentId, signature)) {
      throw new DomainError('INVALID_SIGNATURE', 'Payment signature verification failed.', 401);
    }

    let amountPaise = intent.amountPaise;
    let status: 'succeeded' | 'failed' | 'pending' = 'succeeded';
    let failureReason = '';
    if (intent.gateway === 'razorpay_sandbox') {
      const payment = await fetchRazorpayPayment(paymentId);
      if (payment.order_id !== orderId) {
        throw new DomainError('PAYMENT_GATEWAY_ERROR', 'Payment belongs to a different order.', 400);
      }
      amountPaise = payment.amount ?? -1;
      if (amountPaise !== intent.amountPaise) {
        throw new DomainError('VALIDATION_ERROR', 'Gateway amount does not match the server-calculated bill.', 400);
      }
      if (payment.currency && payment.currency !== 'INR') {
        throw new DomainError('VALIDATION_ERROR', 'Only INR payments are accepted.', 400);
      }
      status = payment.status === 'captured' || payment.captured ? 'succeeded' : payment.status === 'failed' ? 'failed' : 'pending';
      failureReason = payment.error_description ?? '';
    }

    const mutation: Mutation = {
      type: 'APPLY_PAYMENT_EVENT',
      eventId: `checkout:${paymentId}`,
      intentId: intent.id,
      status,
      amountPaise,
      gatewayReference: paymentId,
      failureReason,
    };
    const updated = await adapter.apply(mutation);
    const result = updated.paymentIntents.find((entry) => entry.id === intent.id) ?? null;
    return NextResponse.json({ ok: true, intent: result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
