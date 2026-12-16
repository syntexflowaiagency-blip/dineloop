'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  ArrowUpRight, Banknote, BellOff, BellRing, CheckCircle2, ChefHat, Clock3, LayoutGrid, PauseCircle, PlayCircle, ReceiptText, Sparkles, Users,
} from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, Money, PageSkeleton, StatusBadge } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { deriveTableStatus, isActiveOrder, ORDER_LABELS, PAYMENT_LABELS } from '@/lib/domain/rules';
import type { AssistanceRequest, Order, OrderStatus, PaymentStatus, RequestType } from '@/lib/domain/types';
import { cn, elapsedMinutes, formatINR, formatTime } from '@/lib/utils';

const statusColors: Record<OrderStatus, string> = {
  new: '#D6A04A',
  preparing: '#4B9B81',
  ready: '#27845A',
  served: '#153C35',
  received: '#2E6B5C',
  closed: '#747770',
  cancelled: '#B85C48',
};

const requestTypeLabel: Record<RequestType, string> = {
  waiter: 'Staff assistance',
  water: 'Water',
  cutlery: 'Cutlery',
  bill: 'Bill',
  other: 'Other request',
};

export default function AdminOverviewPage() {
  const { snapshot, role, mutate } = useTableFlow();
  const { pushToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [sound, setSound] = useState(false);
  const soundInitRef = useRef(false);
  const prevAttentionRef = useRef<number | null>(null);

  useEffect(() => {
    if (!snapshot || soundInitRef.current) return;
    soundInitRef.current = true;
    setSound(snapshot.restaurant.settings.soundAlertsDefault);
  }, [snapshot]);

  const activeRequests = useMemo(
    () => (snapshot?.assistance ?? []).filter((request) => request.status !== 'resolved'),
    [snapshot],
  );
  const resolvedRequests = useMemo(
    () => (snapshot?.assistance ?? []).filter((request) => request.status === 'resolved').slice(0, 6),
    [snapshot],
  );
  const readyOrders = useMemo(
    () => (snapshot?.orders ?? []).filter((order) => order.status === 'ready'),
    [snapshot],
  );
  const servedOrders = useMemo(
    () => (snapshot?.orders ?? []).filter((order) => ['served', 'received'].includes(order.status)),
    [snapshot],
  );
  const cashPendingPayments = useMemo(
    () => (snapshot?.payments ?? []).filter((payment) => payment.method === 'cash' && payment.status === 'pending'),
    [snapshot],
  );

  useEffect(() => {
    const count = activeRequests.length + readyOrders.length;
    if (!sound || prevAttentionRef.current === null) {
      prevAttentionRef.current = count;
      return;
    }
    if (count > prevAttentionRef.current && typeof window !== 'undefined') {
      try {
        const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const context = new AudioCtx();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = 620;
        gain.gain.value = 0.04;
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.16);
      } catch {
        // Sound is a best-effort enhancement.
      }
    }
    prevAttentionRef.current = count;
  }, [activeRequests.length, readyOrders.length, sound]);

  const metrics = useMemo(() => {
    if (!snapshot) return null;
    const paid = snapshot.payments.filter((payment) => payment.status === 'succeeded');
    const active = snapshot.orders.filter(isActiveOrder);
    const occupied = snapshot.tables.filter((table) => deriveTableStatus(table.id, snapshot) !== 'available');
    const ratings = snapshot.feedback.map((entry) => entry.rating);
    const avgRating = ratings.length ? (ratings.reduce((sum, value) => sum + value, 0) / ratings.length).toFixed(1) : '—';
    const revenueByDay = paid.reduce<Record<string, number>>((acc, payment) => {
      const day = new Date(payment.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      acc[day] = (acc[day] ?? 0) + payment.amountPaise;
      return acc;
    }, {});
    return {
      revenue: paid.reduce((sum, payment) => sum + payment.amountPaise, 0),
      paymentCount: paid.length,
      activeCount: active.length,
      occupiedCount: occupied.length,
      avgRating,
      revenueSeries: Object.entries(revenueByDay).map(([day, paise]) => ({ day, revenue: Math.round(paise / 100) })),
    };
  }, [snapshot]);

  const statusSeries = useMemo(() => {
    if (!snapshot) return [];
    const statuses: OrderStatus[] = ['new', 'preparing', 'ready', 'served', 'received', 'closed', 'cancelled'];
    return statuses.map((status) => ({
      status: ORDER_LABELS[status],
      count: snapshot.orders.filter((order) => order.status === status).length,
      color: statusColors[status],
    }));
  }, [snapshot]);

  const paymentSeries = useMemo(() => {
    if (!snapshot) return [];
    const statuses: PaymentStatus[] = ['paid', 'unpaid', 'cash_pending', 'failed', 'pending', 'refunded'];
    return statuses
      .map((status) => ({
        name: PAYMENT_LABELS[status],
        value: snapshot.orders.filter((order) => order.paymentStatus === status).length,
      }))
      .filter((entry) => entry.value > 0);
  }, [snapshot]);

  if (!snapshot || !metrics) {
    return <PageSkeleton cards={4} />;
  }

  const activeOrders = [...snapshot.orders].filter(isActiveOrder).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tableLabel = (id: string | null) => (id ? snapshot.tables.find((entry) => entry.id === id)?.label ?? '—' : '—');
  const orderWhere = (order: Order) => {
    if (order.tableId) return `Table ${tableLabel(order.tableId)}`;
    if (order.fulfilmentMode === 'pickup') return `Pickup ${order.pickupCode || `#${order.orderNumber}`}`;
    return `Counter ${order.pickupCode || `#${order.orderNumber}`}`;
  };
  const orderBadgeCode = (order: Order) => {
    if (order.tableId) return tableLabel(order.tableId);
    if (order.isComplimentary) return 'RW';
    return order.fulfilmentMode === 'pickup' ? 'PK' : 'CT';
  };
  const orderingPaused = Boolean(snapshot.restaurant.settings.operations.orderingPaused);

  async function moveOrder(order: Order, action: 'mark_served' | 'close') {
    setBusyId(order.id);
    setActionError(null);
    const result = await mutate({ type: 'TRANSITION_ORDER', role, orderId: order.id, action });
    if (result.ok) {
      pushToast({ tone: 'success', title: `Order #${order.orderNumber} ${action === 'mark_served' ? 'marked served' : 'closed'}` });
    } else {
      const msg = result.error ?? 'Could not update order.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
    setBusyId(null);
  }

  async function moveRequest(request: AssistanceRequest, action: 'acknowledge' | 'resolve') {
    setBusyId(request.id);
    setActionError(null);
    const result = await mutate({ type: 'TRANSITION_ASSISTANCE', role, requestId: request.id, action });
    if (result.ok) {
      pushToast({ tone: 'success', title: action === 'acknowledge' ? 'Request acknowledged' : 'Request resolved' });
    } else {
      const msg = result.error ?? 'Could not update request.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
    setBusyId(null);
  }

  async function confirmCash(paymentId: string) {
    setBusyId(paymentId);
    setActionError(null);
    const result = await mutate({ type: 'CONFIRM_CASH_PAYMENT', role, paymentId });
    if (result.ok) {
      pushToast({ tone: 'success', title: 'Cash payment confirmed', description: 'Bill is marked paid and loyalty stamps awarded.' });
    } else {
      const msg = result.error ?? 'Could not confirm cash payment.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Cash confirmation failed', description: msg });
    }
    setBusyId(null);
  }

  async function toggleOrderingPause() {
    setBusyId('pause');
    setActionError(null);
    const current = snapshot!.restaurant.settings;
    const nextPaused = !current.operations.orderingPaused;
    const result = await mutate({
      type: 'UPDATE_SETTINGS',
      role,
      settings: {
        ...current,
        operations: {
          ...current.operations,
          orderingPaused: nextPaused,
        },
      },
    });
    if (result.ok) {
      pushToast({ tone: 'info', title: nextPaused ? 'Customer ordering paused' : 'Customer ordering resumed' });
    } else {
      const msg = result.error ?? 'Could not update ordering status.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
    setBusyId(null);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">Live operations</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Good day, Manager</h1>
          <p className="mt-1 text-sm text-muted">Ready orders, guest requests and insights for {snapshot.restaurant.name}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSound((value) => !value)}
            className="tf-btn-secondary min-h-9 px-3 py-1.5 text-xs"
          >
            {sound ? <BellRing size={14} /> : <BellOff size={14} />} Alerts {sound ? 'on' : 'off'}
          </button>
          <Button
            variant={orderingPaused ? 'amber' : 'secondary'}
            size="sm"
            disabled={busyId === 'pause'}
            onClick={() => void toggleOrderingPause()}
          >
            {orderingPaused ? <PlayCircle size={14} /> : <PauseCircle size={14} />}
            {orderingPaused ? 'Resume ordering' : 'Pause ordering'}
          </Button>
          <Button asChild variant="secondary" size="sm"><Link href="/admin/orders">View all orders <ArrowUpRight size={14} /></Link></Button>
        </div>
      </div>

      {orderingPaused && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-amber/50 bg-amber/15 px-4 py-3 text-sm text-[#7a551c]">
          <span>
            <strong>New customer ordering is paused.</strong> Guests see the pause notice on the menu until you resume.
          </span>
          <Button size="sm" variant="secondary" disabled={busyId === 'pause'} onClick={() => void toggleOrderingPause()}>
            Resume ordering
          </Button>
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          {actionError}
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={ReceiptText} label="Recorded sales" value={formatINR(metrics.revenue)} hint={`${metrics.paymentCount} successful payment${metrics.paymentCount === 1 ? '' : 's'}`} />
        <KpiCard icon={ChefHat} label="Active orders" value={String(metrics.activeCount)} hint={`${readyOrders.length} ready to serve · ${servedOrders.length} served / received`} />
        <KpiCard icon={Sparkles} label="Open requests" value={String(activeRequests.length)} hint={activeRequests.some((r) => r.escalatedAt) ? 'Escalated request needs attention' : 'Guest assistance queue'} />
        <KpiCard icon={LayoutGrid} label="Tables in use" value={`${metrics.occupiedCount}/${snapshot.tables.length}`} hint={`Avg rating ${metrics.avgRating} (${snapshot.feedback.length} reviews)`} />
      </div>

      {cashPendingPayments.length > 0 && (
        <Card className="mt-6 border-amber/50 bg-amber/10">
          <CardHeader>
            <div>
              <CardTitle>Cash awaiting confirmation</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Confirm only after physically collecting the cash at reception. The bill stays unsettled until you do.</p>
            </div>
            <span className="rounded-full bg-amber/25 px-2.5 py-1 text-xs font-semibold text-[#7a551c]">
              {cashPendingPayments.length} pending
            </span>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {cashPendingPayments.map((payment) => {
                const session = snapshot.sessions.find((entry) => entry.id === payment.sessionId);
                const table = session ? snapshot.tables.find((entry) => entry.id === session.tableId) : undefined;
                return (
                  <article key={payment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber/40 bg-card p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                        <span>Table {table?.label ?? '—'} · {formatINR(payment.amountPaise)}</span>
                        <StatusBadge status="cash_pending" kind="payment" />
                      </div>
                      <div className="mt-0.5 text-xs text-muted">
                        Requested {formatTime(payment.createdAt)} · Receipt {payment.receiptNumber ?? '—'}
                      </div>
                    </div>
                    <Button size="sm" onClick={() => void confirmCash(payment.id)} disabled={busyId === payment.id}>
                      <Banknote size={14} /> {busyId === payment.id ? 'Confirming…' : 'Confirm cash received'}
                    </Button>
                  </article>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <section id="requests" className="mt-6 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Guest assistance queue</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Water, bill, cutlery and staff requests from tables.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowResolved((value) => !value)}
              className="text-xs font-semibold text-forestText hover:underline"
            >
              {showResolved ? 'Hide resolved' : `Resolved (${snapshot.assistance.filter((r) => r.status === 'resolved').length})`}
            </button>
          </CardHeader>
          <CardContent>
            {activeRequests.length === 0 ? (
              <EmptyState title="No open guest requests" description="New water, bill and assistance requests appear here automatically." />
            ) : (
              <div className="space-y-3">
                {activeRequests.map((request) => {
                  const escalated = Boolean(request.escalatedAt);
                  const waiting = elapsedMinutes(request.createdAt);
                  return (
                    <article
                      key={request.id}
                      className={cn(
                        'flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5',
                        escalated ? 'border-terracotta/60 bg-terracotta/5' : 'border-line bg-surface/40',
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                          <span>Table {tableLabel(request.tableId)} · {requestTypeLabel[request.requestType]}</span>
                          {escalated && (
                            <span className="rounded-full bg-terracotta/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-terracotta">
                              Escalated
                            </span>
                          )}
                          {waiting >= 8 && !escalated && (
                            <span className="rounded-full bg-amber/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7a551c]">
                              Waiting {waiting} min
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          {request.note || 'No note'} · {formatTime(request.createdAt)}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={request.status} kind="request" />
                        {request.status === 'pending' && (
                          <Button size="sm" variant="secondary" onClick={() => void moveRequest(request, 'acknowledge')} disabled={busyId === request.id}>
                            Acknowledge
                          </Button>
                        )}
                        <Button size="sm" onClick={() => void moveRequest(request, 'resolve')} disabled={busyId === request.id}>
                          Resolve
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {showResolved && resolvedRequests.length > 0 && (
              <div className="mt-4 border-t border-line pt-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Recently resolved</div>
                <div className="space-y-1.5">
                  {resolvedRequests.map((request) => (
                    <div key={request.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface/50 px-3 py-2 text-xs text-muted">
                      <span>Table {tableLabel(request.tableId)} · {requestTypeLabel[request.requestType]}</span>
                      <span>{formatTime(request.resolvedAt ?? request.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Ready &amp; serving queue</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Mark kitchen-ready orders served and close finished tables.</p>
            </div>
            <span className="rounded-full bg-amber/20 px-2.5 py-1 text-xs font-semibold text-[#7a551c]">
              {readyOrders.length} ready
            </span>
          </CardHeader>
          <CardContent>
            {readyOrders.length === 0 && servedOrders.length === 0 ? (
              <EmptyState title="No orders waiting to be served" description="Orders marked Ready by the kitchen will appear here for handoff." />
            ) : (
              <div className="space-y-3">
                {readyOrders.map((order) => (
                  <article key={order.id} className="rounded-xl border border-amber/50 bg-amber/5 p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-ink">Order #{order.orderNumber} · {orderWhere(order)}</span>
                          {order.isComplimentary && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase text-forestText">Loyalty</span>}
                          {order.isPreorder && <span className="rounded-full bg-forest/15 px-2 py-0.5 text-[10px] font-bold uppercase text-forestText">Preorder</span>}
                          <StatusBadge status={order.status} />
                        </div>
                        <div className="mt-1 text-xs text-muted">
                          Ready {order.readyAt ? formatTime(order.readyAt) : ''} · {elapsedMinutes(order.readyAt ?? order.createdAt)} min waiting · {order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}
                        </div>
                      </div>
                      <Button size="sm" onClick={() => void moveOrder(order, 'mark_served')} disabled={busyId === order.id}>
                        <CheckCircle2 size={14} /> {busyId === order.id ? 'Updating…' : order.fulfilmentMode === 'counter' || order.fulfilmentMode === 'pickup' ? 'Mark picked up' : 'Mark served'}
                      </Button>
                    </div>
                  </article>
                ))}
                {servedOrders.map((order) => (
                  <article key={order.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/40 p-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">Order #{order.orderNumber} · {orderWhere(order)}</span>
                        {order.isComplimentary && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase text-forestText">Loyalty</span>}
                        <StatusBadge status={order.status} />
                        <StatusBadge status={order.paymentStatus} kind="payment" />
                      </div>
                      <div className="mt-1 text-xs text-muted">
                        {order.status === 'received' ? 'Guest confirmed receipt' : 'Served'} {order.servedAt ? formatTime(order.servedAt) : ''} · <Money paise={order.totalPaise} />
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => void moveOrder(order, 'close')} disabled={busyId === order.id}>
                      {busyId === order.id ? 'Closing…' : 'Close order'}
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Orders by status</CardTitle>
            <span className="text-xs text-muted">All recorded orders</span>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusSeries} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7E5DF" />
                <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: '#F6F3EC' }} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {statusSeries.map((entry) => <Cell key={entry.status} fill={entry.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payment mix</CardTitle>
            <span className="text-xs text-muted">Order payment status</span>
          </CardHeader>
          <CardContent className="flex h-64 items-center justify-center">
            {paymentSeries.length === 0 ? (
              <EmptyState title="No payment records" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentSeries} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                    {paymentSeries.map((entry, index) => (
                      <Cell key={entry.name} fill={['#27845A', '#D6A04A', '#B85C48', '#747770', '#153C35'][index % 5]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Live orders</CardTitle>
            <span className="text-xs text-muted">{activeOrders.length} need attention</span>
          </CardHeader>
          <CardContent>
            {activeOrders.length === 0 ? (
              <EmptyState title="All caught up" description="There are no active orders right now." />
            ) : (
              <div className="space-y-2">
                {activeOrders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/admin/orders?order=${order.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-3 transition-colors hover:border-forest/30 hover:bg-accent/20"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface text-xs font-bold text-forestText">{orderBadgeCode(order)}</div>
                      <div>
                        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span>Order #{order.orderNumber}</span>
                          {order.isComplimentary && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase text-forestText">Loyalty</span>}
                          {order.isPreorder && <span className="rounded-full bg-forest/15 px-2 py-0.5 text-[10px] font-bold uppercase text-forestText">Preorder</span>}
                          {order.delayed && <span className="rounded-full bg-amber/25 px-2 py-0.5 text-[10px] font-bold uppercase text-[#7a551c]">Delayed</span>}
                        </div>
                        <div className="text-xs text-muted">{orderWhere(order)} · {order.items.reduce((sum, item) => sum + item.quantity, 0)} items · {formatTime(order.createdAt)}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1 text-xs text-muted"><Clock3 size={13} /> {elapsedMinutes(order.createdAt)}m</span>
                      <StatusBadge status={order.status} />
                      <Money paise={order.totalPaise} className="text-sm font-semibold text-ink" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recorded revenue</CardTitle>
            <span className="text-xs text-muted">Successful payments by day</span>
          </CardHeader>
          <CardContent className="h-52">
            {metrics.revenueSeries.length === 0 ? (
              <EmptyState title="No successful payments yet" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.revenueSeries} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7E5DF" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(value: unknown) => formatINR(Number(value ?? 0) * 100)} />
                  <Bar dataKey="revenue" fill="#153C35" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 flex items-center gap-2 rounded-card border border-line bg-card p-4 text-xs text-muted">
        <Users size={14} /> All figures above are derived from seeded and live demo records. No real payment or customer data is used.
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, hint }: { icon: typeof ReceiptText; label: string; value: string; hint: string }) {
  return (
    <Card className="border-t-2 border-t-forest/15 p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent/60 text-forestText">
          <Icon size={17} aria-hidden="true" />
        </span>
      </div>
      <div className="mt-4 font-display text-[28px] font-semibold leading-none tracking-tight text-ink tabular-nums">
        {value}
      </div>
      <div className="mt-2 text-xs leading-relaxed text-muted">{hint}</div>
    </Card>
  );
}
