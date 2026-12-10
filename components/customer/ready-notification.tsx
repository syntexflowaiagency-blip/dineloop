'use client';

import { useState } from 'react';
import { BellRing, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import type { Order } from '@/lib/domain/types';
import { cn, formatTime } from '@/lib/utils';

/**
 * Customer-facing ready notification. The kitchen marks an order READY and the
 * guest is asked whether it reached the table. "Yes" moves READY → SERVED;
 * "Not yet" keeps the order READY and raises one deduped staff alert.
 *
 * Derived from order state rather than notification records: guest snapshots
 * intentionally carry no staff notifications.
 */
export function ReadyNotification({
  order,
  className,
  compact = false,
}: {
  order: Order;
  className?: string;
  compact?: boolean;
}) {
  const { mutate } = useTableFlow();
  const { pushToast } = useToast();
  const [busy, setBusy] = useState<'yes' | 'not_yet' | null>(null);
  const [answered, setAnswered] = useState<'served' | 'not_yet' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (answered === 'served') {
    return (
      <div
        role="status"
        className={cn(
          'flex items-center gap-2 rounded-card border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success',
          className,
        )}
      >
        <CheckCircle2 size={17} /> Served — thank you! The restaurant team has been notified.
      </div>
    );
  }

  if (order.status !== 'ready') return null;

  async function confirmServed() {
    setBusy('yes');
    setMessage(null);
    const result = await mutate({ type: 'CONFIRM_ORDER_SERVED', role: 'customer', orderId: order.id });
    setBusy(null);
    if (result.ok) {
      setAnswered('served');
      setMessage('Thanks! We have let the team know your order reached the table.');
      pushToast({ tone: 'success', title: `Order #${order.orderNumber} confirmed served` });
    } else {
      const msg = result.error ?? 'Could not confirm service. Please try again.';
      setMessage(msg);
      pushToast({ tone: 'error', title: 'Could not confirm', description: msg });
    }
  }

  async function reportNotServed() {
    setBusy('not_yet');
    setMessage(null);
    const result = await mutate({ type: 'REPORT_ORDER_NOT_SERVED', role: 'customer', orderId: order.id });
    setBusy(null);
    if (result.ok) {
      setAnswered('not_yet');
      setMessage('Thanks — staff have been alerted. This order stays Ready until it reaches your table.');
      pushToast({ tone: 'info', title: 'Staff alerted', description: `Order #${order.orderNumber} remains Ready.` });
    } else {
      const msg = result.error ?? 'Could not alert the team. Please call staff.';
      setMessage(msg);
      pushToast({ tone: 'error', title: 'Alert failed', description: msg });
    }
  }

  const isPickupStyle = order.fulfilmentMode === 'counter' || order.fulfilmentMode === 'pickup';
  const pickupLabel = order.pickupCode ? ` (${order.pickupCode})` : '';

  return (
    <section
      role="status"
      aria-live="polite"
      className={cn(
        'animate-slide-up-sm rounded-card border border-forest/30 bg-forest/5 shadow-card',
        compact ? 'p-4' : 'p-5',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest text-white">
          <BellRing size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className={cn('font-semibold text-ink', compact ? 'text-sm' : 'text-base')}>
            {isPickupStyle
              ? `Order #${order.orderNumber} is ready for pickup${pickupLabel}`
              : `Order #${order.orderNumber} is ready — has it been served?`}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {order.readyAt ? `Ready at ${formatTime(order.readyAt)}. ` : ''}
            {answered === 'not_yet'
              ? 'The team has been alerted. You can still confirm once it reaches you.'
              : isPickupStyle
                ? 'Collect at the counter and tap below once picked up.'
                : 'Let us know so the kitchen and floor team can close the loop.'}
          </p>
        </div>
      </div>

      <div className={cn('flex flex-col gap-2 sm:flex-row', compact ? 'mt-3' : 'mt-4')}>
        <Button onClick={() => void confirmServed()} disabled={busy !== null} size={compact ? 'sm' : 'default'}>
          {busy === 'yes' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
          {busy === 'yes' ? 'Confirming…' : isPickupStyle ? 'Yes, picked up' : "Yes, it's served"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void reportNotServed()}
          disabled={busy !== null}
          size={compact ? 'sm' : 'default'}
        >
          {busy === 'not_yet' ? <Loader2 size={15} className="animate-spin" /> : <CircleAlert size={15} />}
          {busy === 'not_yet' ? 'Alerting the team…' : 'Not yet'}
        </Button>
      </div>

      {message && <p className="mt-2 text-xs font-medium text-forestText">{message}</p>}
      <p className="mt-2 text-xs text-muted">
        Choosing “Not yet” keeps this order in Ready and alerts staff. It never charges you or blocks the bill.
      </p>
    </section>
  );
}
