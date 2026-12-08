import { NextResponse } from 'next/server';
import { processPaymentWebhook } from '@/lib/payments/process';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

/**
 * Gateway webhook endpoint. Razorpay signs the exact raw request body with
 * X-Razorpay-Signature. The local sandbox simulator uses the same shape and an
 * HMAC signature so the verification path is exercised in automated tests.
 * Never trust a browser redirect for payment success.
 */
export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature =
      request.headers.get('x-razorpay-signature') ??
      request.headers.get('x-tableflow-signature');
    const result = await processPaymentWebhook(rawBody, signature);
    return NextResponse.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
