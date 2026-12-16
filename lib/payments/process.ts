import { getAdapter } from '@/lib/data';
import { isPaymentSimulatorAllowed } from '@/lib/auth/demo-mode';
import { DomainError } from '@/lib/domain/rules';
import type { Mutation } from '@/lib/domain/reducer';
import { getGateway } from './gateway';

/**
 * Shared, server-only entry point for gateway events. The raw body and the
 * signature are always verified before the snapshot is mutated. Browser
 * redirects never reach this function directly: the checkout-verify route
 * cryptographically verifies the signature and, for Razorpay, re-reads the
 * payment entity from the gateway API before calling the same mutation.
 */

type GatewayEvent = {
  event_id?: string;
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        captured?: boolean;
        error_description?: string;
      };
    };
  };
};

export type ProcessedPaymentEvent = {
  intentId: string;
  status: 'succeeded' | 'failed' | 'pending';
  eventId: string;
  amountPaise: number;
};

function mapEventStatus(eventName: string, entityStatus: string | undefined): ProcessedPaymentEvent['status'] {
  if (eventName === 'payment.captured' || eventName === 'order.paid' || entityStatus === 'captured') return 'succeeded';
  if (eventName === 'payment.failed' || entityStatus === 'failed') return 'failed';
  return 'pending';
}

export async function processPaymentWebhook(
  rawBody: string,
  signature: string | null,
): Promise<ProcessedPaymentEvent> {
  if (!signature) {
    throw new DomainError('INVALID_SIGNATURE', 'Missing gateway signature.', 401);
  }
  let payload: GatewayEvent;
  try {
    payload = JSON.parse(rawBody) as GatewayEvent;
  } catch {
    throw new DomainError('VALIDATION_ERROR', 'Webhook body is not valid JSON.', 400);
  }
  const entity = payload.payload?.payment?.entity;
  const gatewayOrderId = entity?.order_id?.trim();
  if (!gatewayOrderId) {
    throw new DomainError('VALIDATION_ERROR', 'Webhook has no gateway order reference.', 400);
  }

  const adapter = await getAdapter();
  const snapshot = await adapter.getSnapshot();
  const intent = snapshot.paymentIntents.find((entry) => entry.gatewayOrderId === gatewayOrderId);
  if (!intent) {
    throw new DomainError('NOT_FOUND', 'No payment request matches this gateway order.', 404);
  }
  if (
    intent.gateway === 'local_simulator' &&
    !isPaymentSimulatorAllowed(process.env, adapter.name)
  ) {
    throw new DomainError('NOT_FOUND', 'Payment simulator is disabled.', 404);
  }

  const gateway = getGateway(intent.gateway);
  if (!gateway.verifyWebhook(rawBody, signature)) {
    throw new DomainError('INVALID_SIGNATURE', 'Webhook signature verification failed.', 401);
  }
  if (intent.status === 'cancelled') {
    throw new DomainError('CONFLICT', 'This payment request was cancelled.', 409);
  }

  const amountPaise = entity?.amount;
  if (!Number.isInteger(amountPaise) || amountPaise !== intent.amountPaise) {
    throw new DomainError('VALIDATION_ERROR', 'Gateway amount does not match the server-calculated bill.', 400, {
      expectedPaise: intent.amountPaise,
      receivedPaise: amountPaise ?? null,
    });
  }
  if (entity?.currency && entity.currency !== 'INR') {
    throw new DomainError('VALIDATION_ERROR', 'Only INR payments are accepted.', 400);
  }

  const eventName = (payload.event ?? '').toLowerCase();
  const status = mapEventStatus(eventName, entity?.status);
  const eventId = (
    payload.event_id ??
    entity?.id ??
    `${gatewayOrderId}:${eventName}:${status}`
  ).slice(0, 180);

  const mutation: Mutation = {
    type: 'APPLY_PAYMENT_EVENT',
    eventId,
    intentId: intent.id,
    status,
    amountPaise,
    gatewayReference: entity?.id ?? '',
    failureReason: entity?.error_description ?? 'Payment failed at the gateway.',
  };
  await adapter.apply(mutation);

  return { intentId: intent.id, status, eventId, amountPaise };
}
