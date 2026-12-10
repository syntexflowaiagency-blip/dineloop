'use client';

import { useState } from 'react';
import { BellRing, CheckCircle2, CircleAlert, Loader2 } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import type { Order } from '@/lib/domain/types';
import { cn, formatTime } from '@/lib/utils';

/**
 * Customer-facing served notification. Rendered from order state (guest
 * snapshots intentionally carry no notification records) so it is visible on
 * both the tracking page and the menu while the order is SERVED.
 */
export function ServedNotification({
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
  const [answered, setAnswered] = useState<'received' | 'not_yet' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (answered === 'received') {
    return (
      <div
        role="status"
        className={cn(
          'flex items-center gap-2 rounded-card border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success',
          className,
        )}
      >
        <CheckCircle2 size={17} /> Received — thank you! The restaurant team has been notified.
      </div>
    );
  }

  if (order.status !== 'served') return null;

  async function confirmReceived() {
    setBusy('yes');
    setMessage(null);
    const result = await mutate({ type: 'CONFIRM_ORDER_RECEIVED', role: 'customer', orderId: order.id });
    setBusy(null);
    if (result.ok) {
      setAnswered('received');
      setMessage('Thanks! We have let the team know your order reached the table.');
      pushToast({ tone: 'success', title: `Order #${order.orderNumber} marked received` });
    } else {
      const msg = result.error ?? 'Could not confirm receipt. Please try again.';
      setMessage(msg);
      pushToast({ tone: 'error', title: 'Could not confirm', description: msg });
    }
  }

  async function reportNotReceived() {
    setBusy('not_yet');
    setMessage(null);
    const result = await mutate({ type: 'REPORT_ORDER_NOT_RECEIVED', role: 'customer', orderId: order.id });
    setBusy(null);
    if (result.ok) {
      setAnswered('not_yet');
      setMessage('Thanks — staff have been alerted. This order stays open until it reaches you.');
      pushToast({ tone: 'info', title: 'Staff alerted', description: 'A team member will bring your order shortly.' });
    } else {
      const msg = result.error ?? 'Could not alert the team. Please call staff.';
      setMessage(msg);
      pushToast({ tone: 'error', title: 'Alert failed', description: msg });
    }
  }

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
            Order #{order.orderNumber} — have you received it?
          </h2>
          <p className="mt-1 text-sm text-muted">
            {order.servedAt ? `At your table since ${formatTime(order.servedAt)}. ` : ''}
            {answered === 'not_yet'
              ? 'The team has been alerted. You can still confirm once it arrives.'
              : 'Let us know so the kitchen and floor team can close the loop.'}
          </p>
        </div>
      </div>

      <div className={cn('flex flex-col gap-2 sm:flex-row', compact ? 'mt-3' : 'mt-4')}>
        <Button onClick={() => void confirmReceived()} disabled={busy !== null} size={compact ? 'sm' : 'default'}>
          {busy === 'yes' ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
          {busy === 'yes' ? 'Confirming…' : "Yes, I've received it"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void reportNotReceived()}
          disabled={busy !== null}
          size={compact ? 'sm' : 'default'}
        >
          {busy === 'not_yet' ? <Loader2 size={15} className="animate-spin" /> : <CircleAlert size={15} />}
          {busy === 'not_yet' ? 'Alerting the team…' : 'Not yet'}
        </Button>
      </div>

      {message && <p className="mt-2 text-xs font-medium text-forestText">{message}</p>}
      <p className="mt-2 text-xs text-muted">
        Choosing “Not yet” keeps this order open and alerts staff. It never charges you or blocks the bill.
      </p>
    </section>
  );
}
