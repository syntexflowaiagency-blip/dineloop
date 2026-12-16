'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  BadgeCheck, Bell, Check, CheckCircle2, Clock3, Loader2, PlusCircle, ReceiptText, ShieldCheck, Star, Timer, UtensilsCrossed,
} from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { PoweredByDineLoop } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useCart } from '@/components/providers/cart-provider';
import { useToast } from '@/components/providers/toast-provider';
import { AssistancePanel } from '@/components/customer/assistance-panel';
import { LoyaltyCard } from '@/components/customer/loyalty-card';
import { ServedNotification } from '@/components/customer/served-notification';
import { ReadyNotification } from '@/components/customer/ready-notification';
import { EmptyState, Money, PageSkeleton, StatusBadge } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { useGuestToken } from '@/lib/guest';
import { orderEta, type EtaProgress } from '@/lib/domain/eta';
import { ORDER_LABELS, type SessionBillPreview } from '@/lib/domain/rules';
import type { Order, OrderStatus, RequestType } from '@/lib/domain/types';
import { cn, elapsedMinutes, formatINR, formatTime } from '@/lib/utils';

const steps: Array<{ status: OrderStatus; title: string; description: string }> = [
  { status: 'new', title: 'Order received', description: "We've received your order." },
  { status: 'preparing', title: 'Preparing', description: 'The kitchen is preparing your items.' },
  { status: 'ready', title: 'Ready', description: 'Your food is ready. Confirm when it reaches your table.' },
  { status: 'received', title: 'Received', description: 'You confirmed that your order reached the table.' },
  { status: 'closed', title: 'Finished', description: 'Your order is complete.' },
];

type BillPreview = SessionBillPreview & {
  status: 'open' | 'closed';
  tableId: string;
  latestIntent: { id: string; status: string; gateway: string; amountPaise: number } | null;
};

function etaCopy(order: Order, eta: EtaProgress | null) {
  if (order.status === 'cancelled') return { title: 'Order cancelled', detail: 'Nothing is being prepared for this ticket.' };
  if (order.status === 'closed') return { title: 'Order finished', detail: `Total time ${elapsedMinutes(order.createdAt, order.closedAt)} min.` };
  if (order.status === 'received') return { title: 'Received — thank you!', detail: 'We know your order reached the table. Enjoy your meal.' };
  if (order.status === 'served') return { title: 'At your table', detail: 'Please confirm below that you received your order.' };
  if (order.status === 'ready') return { title: 'Ready', detail: 'Your food is ready — please confirm when it reaches your table.' };
  if (!eta) return { title: 'Preparing', detail: 'We will update you shortly.' };
  if (order.delayed) {
    return { title: 'Running a little late', detail: `We're still on it — estimated around ${formatTime(eta.etaAt)}. Thanks for your patience.` };
  }
  if (eta.remainingMinutes <= 1) return { title: 'Almost ready', detail: 'Should arrive at your table any moment.' };
  return {
    title: `About ${eta.remainingMinutes} min left`,
    detail: `Estimated ready by ${formatTime(eta.etaAt)} · ${eta.totalMinutes} min total`,
  };
}

function OrderTrackingContent() {
  const params = useParams<{ orderId: string }>();
  const search = useSearchParams();
  const { snapshot, mutate } = useTableFlow();
  const { clear } = useCart();
  const { pushToast } = useToast();
  const guestToken = useGuestToken();
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [bill, setBill] = useState<BillPreview | null>(null);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState<string | null>(null);
  const [billBusy, setBillBusy] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const order = snapshot?.orders.find((entry) => entry.id === params.orderId) ?? null;
  const orderId = order?.id ?? null;
  const sessionId = order?.sessionId ?? null;
  const eta = useMemo(
    () => (order && snapshot ? orderEta(order, snapshot.menuItems, now) : null),
    [order, snapshot, now],
  );

  const loadBill = useCallback(async () => {
    if (!orderId) return;
    setBillLoading(true);
    try {
      const headers = guestToken ? { 'x-guest-token': guestToken } : undefined;
      const tableQuery = search.get('table') ?? (orderId && order?.tableId
        ? String(snapshot?.tables.find((entry) => entry.id === order.tableId)?.tableNumber ?? '')
        : '');
      const tokenQuery = search.get('k') ?? '';
      const qrQuery = tableQuery && tokenQuery
        ? `?table=${encodeURIComponent(tableQuery)}&k=${encodeURIComponent(tokenQuery)}`
        : '';
      const endpoint = sessionId ? `/api/sessions/${sessionId}/bill${qrQuery}` : `/api/orders/${orderId}/bill${qrQuery}`;
      const response = await fetch(endpoint, { cache: 'no-store', headers });
      if (!response.ok) throw new Error('Could not load the bill.');
      setBill((await response.json()) as BillPreview);
      setBillError(null);
    } catch (caught) {
      setBillError(caught instanceof Error ? caught.message : 'Could not load the bill.');
    } finally {
      setBillLoading(false);
    }
  }, [orderId, order, snapshot, search, sessionId, guestToken]);

  useEffect(() => {
    void loadBill();
  }, [loadBill]);

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-surface">
        <DemoBanner compact />
        <PageSkeleton cards={3} />
      </main>
    );
  }

  if (!order) {
    return (
      <main className="min-h-screen bg-surface"><DemoBanner compact />
        <div className="mx-auto max-w-2xl p-6"><EmptyState title="Order not found" description="This demo order is no longer available."><Button asChild><Link href="/">Back to demo</Link></Button></EmptyState></div>
      </main>
    );
  }

  const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
  const tableQuery = search.get('table') ?? (table ? String(table.tableNumber) : '');
  const tableTokenQuery = search.get('k') ? `&k=${encodeURIComponent(search.get('k')!)}` : '';
  const navQuery = tableQuery ? `?table=${tableQuery}${tableTokenQuery}` : `?mode=${order.fulfilmentMode ?? 'counter'}`;
  const justPlaced = search.get('placed') === '1';
  const currentIndex = order.status === 'cancelled'
    ? -1
    : order.status === 'served'
      ? steps.findIndex((step) => step.status === 'ready')
      : steps.findIndex((step) => step.status === order.status);
  const activeIndex = order.status === 'served' ? -1 : currentIndex;
  const elapsed = elapsedMinutes(order.createdAt, order.closedAt ?? null);
  const copy = etaCopy(order, eta);
  const progress = order.status === 'cancelled' ? 0 : ['ready', 'served', 'received', 'closed'].includes(order.status) ? 100 : (eta?.percent ?? 0);
  const sessionOrders = order.sessionId
    ? snapshot.orders
        .filter((entry) => entry.sessionId === order.sessionId && entry.status !== 'cancelled')
        .sort((a, b) => a.orderNumber - b.orderNumber)
    : [order];
  const sessionOutstandingPaise = sessionOrders
    .filter((entry) => entry.paymentStatus !== 'paid' && entry.paymentStatus !== 'refunded')
    .reduce((sum, entry) => sum + entry.totalPaise, 0);
  const billRequested = order.tableId
    ? snapshot.assistance.some(
        (request) => request.tableId === order.tableId && request.requestType === 'bill' && request.status !== 'resolved',
      )
    : false;

  async function requestHelp(type: RequestType, note: string) {
    if (!order?.tableId) return;
    const res = await mutate({ type: 'CREATE_ASSISTANCE', role: 'customer', tableId: order.tableId, orderId: order.id, requestType: type, note });
    if (res.ok) {
      setNotice('Request sent. The restaurant team has been notified.');
      pushToast({ tone: 'success', title: 'Assistance request sent', description: 'A team member will check on your table.' });
    } else {
      pushToast({ tone: 'error', title: 'Request failed', description: res.error ?? 'Could not send request.' });
    }
  }

  async function requestBill() {
    if (!order?.sessionId) return;
    setBillBusy(true);
    setNotice(null);
    const res = await mutate({ type: 'REQUEST_BILL', role: 'customer', sessionId: order.sessionId, orderId: order.id });
    if (res.ok) {
      setNotice('Bill request sent. This preview is read-only — nothing has been charged.');
      pushToast({ tone: 'success', title: 'Bill requested', description: 'Staff have been notified.' });
      await loadBill();
    } else {
      const msg = res.error ?? 'Could not request the bill right now.';
      setNotice(msg);
      pushToast({ tone: 'error', title: 'Bill request failed', description: msg });
    }
    setBillBusy(false);
  }

  const locationSummary = table
    ? `Table ${table.label}`
    : order.fulfilmentMode === 'pickup'
      ? `Pickup ${order.pickupCode || ''}${order.customerName ? ` · ${order.customerName}` : ''}`
      : `Counter ${order.pickupCode || ''}${order.customerName ? ` · ${order.customerName}` : ''}`;

  return (
    <main className="min-h-screen bg-surface pb-20">
      <DemoBanner compact />
      <div className="mx-auto max-w-2xl px-4 py-6 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
              <span>Order #{order.orderNumber}</span>
              {order.isComplimentary && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-forestText">Complimentary Loyalty Reward</span>
              )}
              {order.isPreorder && (
                <span className="rounded-full bg-forest/15 px-2 py-0.5 text-[10px] font-bold text-forestText">Preorder</span>
              )}
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink sm:text-2xl">Track your order</h1>
            <p className="mt-1 text-sm text-muted">
              {locationSummary} · Placed at {formatTime(order.createdAt)} · {elapsed} min ago
            </p>
            {order.pickupAt && (
              <p className="mt-1 text-xs font-semibold text-forestText">
                Scheduled pickup: {new Date(order.pickupAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={order.status} />
            <StatusBadge status={order.paymentStatus} kind="payment" />
          </div>
        </div>

        {justPlaced && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success">
            <CheckCircle2 size={16} /> Order placed! Your ticket is #{order.orderNumber}. Keep this page open to watch it progress.
          </div>
        )}

        {notice && (
          <div className="mt-4 rounded-xl border border-forest/25 bg-forest/10 px-4 py-3 text-sm text-forestText">
            {notice}
          </div>
        )}

        <ReadyNotification order={order} className="mt-4" />
        <ServedNotification order={order} className="mt-4" />

        {sessionOrders.length > 1 && (
          <div className="mt-4 rounded-card border border-line bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span className="font-semibold uppercase tracking-wide">Table {table?.label} session ({sessionOrders.length} orders)</span>
              <span>Outstanding bill: <strong className="text-ink">{formatINR(sessionOutstandingPaise)}</strong></span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {sessionOrders.map((entry) => (
                <Link
                  key={entry.id}
                  href={`/orders/${entry.id}?table=${tableQuery}${tableTokenQuery}`}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                    entry.id === order.id ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink hover:border-forest/40',
                  )}
                >
                  #{entry.orderNumber} · {ORDER_LABELS[entry.status]}
                </Link>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">Each order is tracked independently; confirming one does not change the others.</p>
          </div>
        )}

        <section className="mt-5 overflow-hidden rounded-card border border-line bg-card sm:mt-6">
          <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
            <span className={cn(
              'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl',
              ['ready', 'served', 'received', 'closed'].includes(order.status)
                ? 'bg-success/15 text-success' : 'bg-forest/10 text-forestText',
            )}>
              {['ready', 'served', 'received', 'closed'].includes(order.status) ? <CheckCircle2 size={24} /> : <Timer size={24} />}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-lg font-semibold text-ink">{copy.title}</div>
              <div className="mt-0.5 text-sm text-muted">{copy.detail}</div>
            </div>
            {eta && !['ready', 'served', 'received', 'closed', 'cancelled'].includes(order.status) && (
              <div className="rounded-xl bg-surface px-3 py-2 text-center">
                <div className="text-xl font-bold text-ink">{eta.remainingMinutes} min</div>
                <div className="text-[11px] font-semibold uppercase text-muted">remaining</div>
              </div>
            )}
          </div>
          <div className="h-2 bg-surface">
            <div className="h-full bg-forest transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="flex items-center justify-between gap-2 px-5 py-3 text-xs text-muted">
            <span className="flex items-center gap-1"><Clock3 size={13} /> Live status · updates automatically</span>
            <span>{progress}% complete</span>
          </div>
        </section>

        {order.status === 'received' && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm font-semibold text-success">
            <BadgeCheck size={16} /> Received — thank you! The team has been notified.
          </div>
        )}

        <div className="mt-4 rounded-card border border-line bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">Order status</h2>
            <span className="text-xs font-semibold text-muted">{ORDER_LABELS[order.status]}</span>
          </div>
          {order.status === 'cancelled' ? (
            <div className="mt-4 rounded-xl bg-terracotta/10 p-4 text-sm text-terracotta">This order was cancelled.</div>
          ) : (
            <ol className="relative mt-4 space-y-4 sm:mt-5 sm:space-y-6">
              {steps.map((step, index) => {
                const complete = index <= currentIndex;
                const active = index === activeIndex;
                return (
                  <li key={step.status} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <span className={cn('flex h-9 w-9 items-center justify-center rounded-full border', complete ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-muted')}>
                        {complete ? <Check size={17} /> : <span className="h-2 w-2 rounded-full bg-current" />}
                      </span>
                      {index < steps.length - 1 && <span className={cn('mt-1 h-9 w-px', complete ? 'bg-forest/40' : 'bg-line')} />}
                    </div>
                    <div className={cn('pb-1', active && 'rounded-lg bg-accent/40 px-3 py-1')}>
                      <div className="text-sm font-semibold text-ink">{step.title}</div>
                      <div className="mt-0.5 text-sm text-muted">{step.description}</div>
                      {active && index < steps.length - 1 && (
                        <div className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-forestText">
                          <Clock3 size={13} /> In progress
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="mt-4 rounded-card border border-line bg-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><UtensilsCrossed size={16} /> Your items</h2>
          <div className="mt-3 divide-y divide-line">
            {order.items.map((item) => {
              const prep = snapshot.menuItems.find((entry) => entry.id === item.menuItemId)?.preparationMinutes;
              return (
                <div key={item.id} className="flex items-center gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-xl border border-line object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-ink">{item.quantity} × {item.name}</div>
                    {prep && <div className="mt-0.5 text-xs text-muted">Kitchen time ≈ {prep} min</div>}
                    {item.options.length > 0 && <div className="mt-0.5 text-xs text-muted">{item.options.map((option) => option.optionName).join(' · ')}</div>}
                    {item.notes && <div className="mt-0.5 text-xs italic text-muted">“{item.notes}”</div>}
                  </div>
                  <Money paise={item.lineTotalPaise} className="text-sm font-semibold text-ink" />
                </div>
              );
            })}
          </div>
          <dl className="mt-4 space-y-1.5 border-t border-line pt-3 text-sm">
            <div className="flex justify-between text-muted"><dt>Subtotal</dt><dd><Money paise={order.subtotalPaise} /></dd></div>
            {order.taxPaise > 0 && <div className="flex justify-between text-muted"><dt>Tax</dt><dd><Money paise={order.taxPaise} /></dd></div>}
            {order.serviceChargePaise > 0 && <div className="flex justify-between text-muted"><dt>Service charge</dt><dd><Money paise={order.serviceChargePaise} /></dd></div>}
            <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-ink"><dt>Total</dt><dd><Money paise={order.totalPaise} /></dd></div>
          </dl>
          <p className="mt-2 text-xs text-muted">This is this order’s total. The table bill below combines every order in the session.</p>
        </div>

        <section className="mt-4 rounded-card border border-line bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><ReceiptText size={16} /> Table bill</h2>
            <span className="text-xs font-semibold text-muted">{bill?.orders.length ?? sessionOrders.length} order{(bill?.orders.length ?? sessionOrders.length) === 1 ? '' : 's'} · read-only preview</span>
          </div>
          <p className="mt-1 text-sm text-muted">Itemized preview for the whole table session. It never marks anything paid.</p>

          {billLoading && !bill ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-muted"><Loader2 size={15} className="animate-spin" /> Loading table bill…</div>
          ) : billError && !bill ? (
            <p className="mt-4 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{billError}</p>
          ) : bill ? (
            <div className="mt-4 space-y-3">
              {bill.orders.map((entry) => (
                <article key={entry.id} className="rounded-xl border border-line bg-surface/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">Order #{entry.orderNumber}</span>
                      <StatusBadge status={entry.status} />
                      <StatusBadge status={entry.paymentStatus} kind="payment" />
                      {entry.received && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                          <BadgeCheck size={12} /> Received
                        </span>
                      )}
                    </div>
                    <Money paise={entry.totalPaise} className="text-sm font-semibold text-ink" />
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {entry.items.map((item, index) => (
                      <li key={`${entry.id}-${index}`} className="flex justify-between gap-3">
                        <span>
                          {item.quantity} × {item.name}
                          {item.options.length > 0 ? ` · ${item.options.join(' · ')}` : ''}
                          {item.notes ? ` — “${item.notes}”` : ''}
                        </span>
                        <Money paise={item.lineTotalPaise} className="shrink-0 text-ink" />
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-line pt-2 text-xs text-muted">
                    <span>Subtotal <Money paise={entry.subtotalPaise} /> · Tax <Money paise={entry.taxPaise} /> · Service <Money paise={entry.serviceChargePaise} /></span>
                    <span className={entry.paid ? 'font-semibold text-success' : 'font-semibold text-ink'}>{entry.paid ? 'Paid — do not charge again' : 'Unpaid'}</span>
                  </div>
                </article>
              ))}

              <dl className="space-y-1.5 rounded-xl border border-line p-3 text-sm">
                <div className="flex justify-between text-muted"><dt>Subtotal (all orders)</dt><dd><Money paise={bill.subtotalPaise} /></dd></div>
                <div className="flex justify-between text-muted"><dt>Tax</dt><dd><Money paise={bill.taxPaise} /></dd></div>
                <div className="flex justify-between text-muted"><dt>Service charge</dt><dd><Money paise={bill.serviceChargePaise} /></dd></div>
                <div className="flex justify-between text-muted"><dt>Discounts</dt><dd><Money paise={bill.discountPaise} /></dd></div>
                <div className="flex justify-between text-muted"><dt>Already paid</dt><dd><Money paise={bill.paidPaise} /></dd></div>
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-ink">
                  <dt>Amount due now</dt><dd><Money paise={bill.amountPaise} /></dd>
                </div>
              </dl>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">The table bill will appear once an order is placed.</p>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {order.sessionId && (
              <Button
                variant="secondary"
                onClick={() => void requestBill()}
                disabled={billBusy || billRequested || (bill ? bill.amountPaise === 0 : sessionOutstandingPaise === 0)}
              >
                {billBusy ? <Loader2 size={15} className="animate-spin" /> : <ReceiptText size={15} />}
                {billBusy ? 'Requesting…' : billRequested ? 'Bill requested' : 'Request bill'}
              </Button>
            )}
            <Button asChild variant="secondary">
              <Link href={`/bill/${order.id}${navQuery}`}>
                <ShieldCheck size={15} /> {sessionOutstandingPaise > 0 ? 'Review & pay' : 'View receipt'}
              </Link>
            </Button>
          </div>
          {billRequested && <p className="mt-2 text-xs text-success">Staff have been notified. You can keep reviewing this preview.</p>}
        </section>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <Button asChild variant="secondary"><Link href={`/bill/${order.id}${navQuery}`}><ReceiptText size={15} /> {order.paymentStatus === 'paid' ? 'Receipt' : 'View bill'}</Link></Button>
          <Button asChild variant="secondary"><Link href={`/feedback/${order.id}${navQuery}`}><Star size={15} /> Feedback</Link></Button>
          <Button asChild variant="secondary" onClick={() => clear()}><Link href={`/menu/${snapshot.restaurant.slug}${navQuery}`}><PlusCircle size={15} /> Order more</Link></Button>
        </div>
        <p className="mt-2 text-xs text-muted">
          {order.sessionId
            ? 'You can place multiple orders from the same table session.'
            : 'Need more items? Tap Order more to start another order.'}
        </p>

        {order.tableId && <AssistancePanelHost orderId={order.id} tableId={order.tableId} onSubmit={requestHelp} />}

        <LoyaltyCard guestToken={guestToken} className="mt-4" />
      </div>
      <PoweredByDineLoop className="mt-8 pb-4" />
    </main>
  );
}

export default function OrderTrackingPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface"><PageSkeleton cards={3} /></main>}>
      <OrderTrackingContent />
    </Suspense>
  );
}

function AssistancePanelHost({
  orderId,
  tableId,
  onSubmit,
}: {
  orderId: string;
  tableId: string;
  onSubmit: (type: RequestType, note: string) => Promise<void>;
}) {
  return (
    <div className="mt-6 rounded-card border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><Bell size={16} /> Need something?</h2>
          <p className="mt-1 text-sm text-muted">Ask for assistance without leaving your order.</p>
        </div>
        <AssistanceButton onSubmit={onSubmit} tableId={tableId} orderId={orderId} />
      </div>
    </div>
  );
}

function AssistanceButton({
  onSubmit,
}: {
  onSubmit: (type: RequestType, note: string) => Promise<void>;
  tableId: string;
  orderId: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>Request</Button>
      <AssistancePanel open={open} onOpenChange={setOpen} onSubmit={onSubmit} />
    </>
  );
}
