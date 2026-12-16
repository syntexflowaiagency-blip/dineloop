import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '@/lib/domain/rules';

/**
 * Server-only payment gateway boundary.
 *
 * Razorpay flow follows the official Standard Checkout documentation:
 * - Create an Order server-side: https://razorpay.com/docs/api/orders/create
 * - Verify checkout signature server-side: https://razorpay.com/docs/developer-tools/integrations/standard-checkout
 * - Validate the raw webhook body with X-Razorpay-Signature: same guide, Step 4
 *
 * No key secret is ever returned to the browser. Test keys must start with
 * `rzp_test_`; live mode is deliberately rejected.
 */

export type GatewayKind = 'razorpay_sandbox' | 'local_simulator';
export type RazorpayMode = 'unconfigured' | 'test' | 'live';

export interface RazorpayConfig {
  mode: RazorpayMode;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  liveAllowed: boolean;
  /** Why the configuration is unusable, if it is. */
  problem: string;
}

/**
 * Reads Razorpay settings without exposing secrets. Live keys are refused
 * unless `PAYMENTS_ALLOW_LIVE=true`, so a production key pasted by mistake can
 * never move real money in this build.
 */
export function razorpayConfig(env: NodeJS.ProcessEnv = process.env): RazorpayConfig {
  const keyId = (env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (env.RAZORPAY_KEY_SECRET ?? '').trim();
  const webhookSecret = (env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  const liveAllowed = env.PAYMENTS_ALLOW_LIVE === 'true';
  const mode: RazorpayMode = keyId.startsWith('rzp_live_')
    ? 'live'
    : keyId.startsWith('rzp_test_')
      ? 'test'
      : 'unconfigured';

  let problem = '';
  if (mode === 'unconfigured') problem = 'Razorpay keys are missing or do not start with rzp_test_/rzp_live_.';
  else if (!keySecret) problem = 'RAZORPAY_KEY_SECRET is missing.';
  else if (mode === 'live' && !liveAllowed) problem = 'Live Razorpay keys require PAYMENTS_ALLOW_LIVE=true.';
  else if (!webhookSecret) problem = 'RAZORPAY_WEBHOOK_SECRET is required to verify payment events.';

  return { mode, keyId, keySecret, webhookSecret, liveAllowed, problem };
}

export function assertRazorpayGatewayUsable(config: RazorpayConfig): void {
  if (config.problem) {
    throw new DomainError('PAYMENT_CONFIG', config.problem, 503);
  }
}

export interface CreateGatewayOrderInput {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}

export interface CreatedGatewayOrder {
  id: string;
  keyId: string;
  status: string;
}

export interface PaymentGateway {
  kind: GatewayKind;
  createOrder(input: CreateGatewayOrderInput): Promise<CreatedGatewayOrder>;
  verifyCheckout(orderId: string, paymentId: string, signature: string): boolean;
  verifyWebhook(rawBody: string, signature: string): boolean;
}

function equalHex(expected: string, received: string) {
  if (!/^[0-9a-f]+$/i.test(expected) || !/^[0-9a-f]+$/i.test(received)) return false;
  const left = Buffer.from(expected, 'hex');
  const right = Buffer.from(received, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

function hmacHex(secret: string, body: string) {
  return createHmac('sha256', secret).update(body).digest('hex');
}

function getSimulatorSecret(env: Record<string, string | undefined> = process.env): string {
  return (env.PAYMENT_SIMULATOR_SECRET ?? '').trim();
}

function requireSimulatorSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = getSimulatorSecret(env);
  if (!secret) {
    throw new DomainError(
      'PAYMENT_CONFIG',
      'PAYMENT_SIMULATOR_SECRET is required to use the local payment simulator.',
      503,
    );
  }
  return secret;
}

/**
 * Signs a simulator event exactly the way the simulator webhook verifier
 * expects. Server-only; never expose the secret to the browser.
 */
export function simulatorSignature(rawBody: string) {
  return hmacHex(requireSimulatorSecret(), rawBody);
}

/** Deterministic, sandbox-only simulator used only in local demo mode. */
export const simulatorGateway: PaymentGateway = {
  kind: 'local_simulator',
  async createOrder(input) {
    requireSimulatorSecret();
    if (!Number.isInteger(input.amountPaise) || input.amountPaise < 100) {
      throw new DomainError('VALIDATION_ERROR', 'Amount must be at least ₹1.', 400);
    }
    return {
      id: `sim_order_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      keyId: 'sim_test_public',
      status: 'created',
    };
  },
  verifyCheckout(orderId, paymentId, signature) {
    const secret = getSimulatorSecret();
    if (!secret) return false;
    return equalHex(hmacHex(secret, `${orderId}|${paymentId}`), signature);
  },
  verifyWebhook(rawBody, signature) {
    const secret = getSimulatorSecret();
    if (!secret) return false;
    return equalHex(hmacHex(secret, rawBody), signature);
  },
};

export const razorpaySandboxGateway: PaymentGateway = {
  kind: 'razorpay_sandbox',
  async createOrder(input) {
    const config = razorpayConfig();
    assertRazorpayGatewayUsable(config);
    const keyId = config.keyId;
    const keySecret = config.keySecret;
    if (!Number.isInteger(input.amountPaise) || input.amountPaise < 100 || input.amountPaise > 50_000_000) {
      throw new DomainError('VALIDATION_ERROR', 'Amount is outside the Razorpay sandbox limit.', 400);
    }

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: 'INR',
        receipt: input.receipt.slice(0, 40),
        notes: input.notes,
        capture: 'automatic',
      }),
    });
    const payload = (await response.json().catch(() => null)) as
      | { id?: string; amount?: number; currency?: string; status?: string; error?: { description?: string } }
      | null;
    if (!response.ok || !payload?.id) {
      throw new DomainError(
        'PAYMENT_GATEWAY_ERROR',
        payload?.error?.description ?? 'Razorpay could not create the order.',
        502,
      );
    }
    if (payload.amount !== input.amountPaise || payload.currency !== 'INR') {
      throw new DomainError('PAYMENT_GATEWAY_ERROR', 'Gateway amount or currency did not match the server bill.', 502);
    }
    return { id: payload.id, keyId, status: payload.status ?? 'created' };
  },
  verifyCheckout(orderId, paymentId, signature) {
    const secret = process.env.RAZORPAY_KEY_SECRET ?? '';
    if (!secret) return false;
    return equalHex(hmacHex(secret, `${orderId}|${paymentId}`), signature);
  },
  verifyWebhook(rawBody, signature) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
    if (!secret) return false;
    return equalHex(hmacHex(secret, rawBody), signature);
  },
};

export function getGateway(kind: GatewayKind): PaymentGateway {
  return kind === 'razorpay_sandbox' ? razorpaySandboxGateway : simulatorGateway;
}
