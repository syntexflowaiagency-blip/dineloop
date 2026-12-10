'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Clock3, Eye, Search } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, Money, PageSkeleton, StatusBadge } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { can, isActiveOrder, ORDER_LABELS, type OrderAction } from '@/lib/domain/rules';
import type { Order, OrderStatus } from '@/lib/domain/types';
import { cn, formatINR, formatTime } from '@/lib/utils';

type OrderFilter = OrderStatus | 'all' | 'active' | 'delayed' | 'unpaid';

const filters: Array<{ id: OrderFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'new', label: 'New' },
  { id: 'preparing', label: 'Preparing' },
  { id: 'ready', label: 'Ready' },
  { id: 'served', label: 'Served' },
  { id: 'received', label: 'Received' },
  { id: 'closed', label: 'Closed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'delayed', label: 'Delayed' },
  { id: 'unpaid', label: 'Unpaid' },
];

function AdminOrdersContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { snapshot, role, mutate } = useTableFlow();
  const { pushToast } = useToast();
  const orderParam = params.get('order');
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(orderParam);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // A second notification link updates `?order=` without remounting this page,
  // so the open detail modal must follow the query string.
  useEffect(() => {
    setDetailId(orderParam);
    setConfirmCancelId(null);
  }, [orderParam]);

  const orders = useMemo(() => {
    if (!snapshot) return [];
    return [...snapshot.orders]
      .filter((order) => {
        if (filter === 'active') { if (!isActiveOrder(order)) return false; }
        else if (filter === 'delayed') { if (!order.delayed) return false; }
        else if (filter === 'unpaid') { if (order.status === 'cancelled' || order.paymentStatus === 'paid') return false; }
        else if (filter !== 'all' && order.status !== filter) return false;

        const term = search.trim().toLowerCase();
        if (!term) return true;
        const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
        const itemText = order.items.map((item) => item.name).join(' ').toLowerCase();
        const paymentRefs = snapshot.payments
          .filter((p) => p.orderId === order.id || (Boolean(order.sessionId) && p.sessionId === order.sessionId))
          .map((p) => `${p.transactionReference} ${p.receiptNumber ?? ''} ${p.gatewayReference ?? ''}`)
          .join(' ')
          .toLowerCase();
        return (
          String(order.orderNumber).includes(term) ||
          Boolean(table?.label.toLowerCase().includes(term)) ||
          Boolean(order.customerName?.toLowerCase().includes(term)) ||
          Boolean(order.pickupCode?.toLowerCase().includes(term)) ||
          Boolean(order.loyaltyRewardCode?.toLowerCase().includes(term)) ||
          itemText.includes(term) ||
          order.notes.toLowerCase().includes(term) ||
          paymentRefs.includes(term)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [snapshot, filter, search]);

  if (!snapshot) return <PageSkeleton cards={4} />;

  const detail = snapshot.orders.find((order) => order.id === detailId) ?? null;
  const tableLabel = (id: string | null) => (id ? snapshot.tables.find((entry) => entry.id === id)?.label ?? '—' : '—');
  const orderChannelLabel = (order: Order) => {
    if (order.tableId) return `Table ${tableLabel(order.tableId)}`;
    if (order.fulfilmentMode === 'pickup') {
      return `Pickup ${order.pickupCode || `#${order.orderNumber}`}${order.customerName ? ` · ${order.customerName}` : ''}`;
    }
    return `Counter ${order.pickupCode || `#${order.orderNumber}`}${order.customerName ? ` · ${order.customerName}` : ''}`;
  };

  const detailPayments = detail
    ? snapshot.payments.filter((payment) => payment.orderId === detail.id || (Boolean(detail.sessionId) && payment.sessionId === detail.sessionId))
    : [];
  const detailIntents = detail
    ? snapshot.paymentIntents.filter((intent) => intent.orderIds.includes(detail.id))
    : [];

  async function transition(order: Order, action: OrderAction) {
    if (action === 'cancel' && confirmCancelId !== order.id) {
      setConfirmCancelId(order.id);
      return;
    }
    setBusyId(order.id);
    setActionError(null);
    const result = await mutate({ type: 'TRANSITION_ORDER', role, orderId: order.id, action });
    if (result.ok) {
      pushToast({ tone: 'success', title: `Order #${order.orderNumber} updated`, description: `Action: ${action.replace('_', ' ')}` });
    } else {
      const msg = result.error ?? 'Could not update order.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
    setConfirmCancelId(null);
    setBusyId(null);
  }

  async function toggleDelay(order: Order) {
    setBusyId(order.id);
    setActionError(null);
    const result = await mutate({ type: 'SET_DELAY', role, orderId: order.id, delayed: !order.delayed });
    if (result.ok) {
      pushToast({ tone: 'info', title: !order.delayed ? `Order #${order.orderNumber} flagged delayed` : `Delay cleared for #${order.orderNumber}` });
    } else {
      const msg = result.error ?? 'Could not update delay status.';
      setActionError(msg);
      pushToast({ tone: 'error', title: 'Update failed', description: msg });
    }
    setBusyId(null);
  }

  const actions: Array<{ action: OrderAction; label: string; roleCheck: boolean }> = [
    { action: 'start_preparation', label: 'Start preparation', roleCheck: can(role, 'order:start') },
    { action: 'mark_ready', label: 'Mark ready', roleCheck: can(role, 'order:ready') },
    { action: 'mark_served', label: 'Mark served', roleCheck: can(role, 'order:serve') },
    { action: 'close', label: 'Close order', roleCheck: can(role, 'order:close') },
    { action: 'cancel', label: 'Cancel order', roleCheck: can(role, 'order:cancel') },
  ];

  function availableActions(order: Order) {
    const from: Record<OrderAction, OrderStatus[]> = {
      start_preparation: ['new'],
      mark_ready: ['preparing'],
      mark_served: ['ready'],
      close: ['served', 'received'],
      cancel: ['new', 'preparing'],
    };
    return actions.filter((item) => item.roleCheck && from[item.action].includes(order.status));
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Orders</h1>
          <p className="mt-1 text-sm text-muted">Every order across all tables and sessions.</p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={16} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search #, table, dish or receipt" className="tf-input h-11 pl-9" />
        </div>
      </div>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          {actionError}
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            key={item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              'min-h-9 rounded-full border px-3 text-xs font-semibold',
              filter === item.id ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted hover:text-ink',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-5 overflow-x-auto rounded-card border border-line bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-line bg-surface/60 text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Table</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Items</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Placed</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {orders.map((order) => (
              <tr key={order.id} className="hover:bg-accent/20">
                <td className="px-4 py-3 font-semibold text-ink">
                  <div className="flex flex-wrap items-center gap-2">
                    #{order.orderNumber}
                    {order.isComplimentary && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-forestText">Loyalty</span>}
                    {order.isPreorder && <span className="rounded-full bg-forest/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-forestText">Preorder</span>}
                    {order.delayed && <span className="rounded-full bg-amber/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7a551c]">Delayed</span>}
                    {order.paymentStatus === 'pending' && <span className="rounded-full bg-terracotta/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-terracotta">Paying</span>}
                  </div>
                </td>
                <td className="px-4 py-3 text-muted">{orderChannelLabel(order)}</td>
                <td className="px-4 py-3"><StatusBadge status={order.status} /></td>
                <td className="px-4 py-3"><StatusBadge status={order.paymentStatus} kind="payment" /></td>
                <td className="px-4 py-3 text-muted">{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td>
                <td className="px-4 py-3 font-semibold text-ink"><Money paise={order.totalPaise} /></td>
                <td className="px-4 py-3 text-muted">{formatTime(order.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="sm" onClick={() => { setConfirmCancelId(null); setActionError(null); setDetailId(order.id); router.replace(`/admin/orders?order=${order.id}`, { scroll: false }); }}><Eye size={14} /> View</Button>
                    {availableActions(order).filter((a) => a.action !== 'cancel').slice(0, 2).map((item) => (
                      <Button
                        key={item.action}
                        variant="secondary"
                        size="sm"
                        disabled={busyId === order.id}
                        onClick={() => void transition(order, item.action)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {orders.length === 0 && <div className="p-6"><EmptyState title="No orders match these filters" /></div>}
      </div>

      <Dialog
        open={Boolean(detail)}
        onOpenChange={(open) => {
          if (!open) {
            setDetailId(null);
            setConfirmCancelId(null);
            if (orderParam) router.replace('/admin/orders', { scroll: false });
          }
        }}
      >
        <DialogContent className="max-w-2xl">
          {detail && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
                <div>
                  <DialogTitle>Order #{detail.orderNumber}</DialogTitle>
                  <DialogDescription>{orderChannelLabel(detail)} · placed {formatTime(detail.createdAt)} · ETA ≈ {detail.estimatedMinutes} min</DialogDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  {detail.delayed && <span className="rounded-full bg-amber/25 px-2.5 py-1 text-xs font-bold uppercase text-[#7a551c]">Delayed</span>}
                  <StatusBadge status={detail.status} />
                  <StatusBadge status={detail.paymentStatus} kind="payment" />
                </div>
              </div>

              <div className="mt-5 divide-y divide-line rounded-xl border border-line">
                {detail.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-4 p-3">
                    <div>
                      <div className="text-sm font-semibold text-ink">{item.quantity} × {item.name}</div>
                      {item.options.length > 0 && <div className="text-xs text-muted">{item.options.map((option) => `${option.groupName}: ${option.optionName}`).join(' · ')}</div>}
                      {item.notes && <div className="mt-0.5 text-xs italic text-muted">“{item.notes}”</div>}
                    </div>
                    <Money paise={item.lineTotalPaise} className="text-sm font-semibold text-ink" />
                  </div>
                ))}
              </div>

              {detail.notes && (
                <div className="mt-3 rounded-xl border border-line bg-surface/50 px-3 py-2 text-xs text-ink">
                  <span className="font-semibold">Order note:</span> {detail.notes}
                </div>
              )}

              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-muted"><dt>Subtotal</dt><dd><Money paise={detail.subtotalPaise} /></dd></div>
                <div className="flex justify-between text-muted"><dt>Tax</dt><dd><Money paise={detail.taxPaise} /></dd></div>
                {detail.serviceChargePaise > 0 && <div className="flex justify-between text-muted"><dt>Service charge</dt><dd><Money paise={detail.serviceChargePaise} /></dd></div>}
                <div className="flex justify-between border-t border-line pt-2 font-semibold text-ink"><dt>Total</dt><dd><Money paise={detail.totalPaise} /></dd></div>
              </dl>

              {(detailIntents.length > 0 || detailPayments.length > 0) && (
                <div className="mt-4 rounded-xl border border-line bg-surface/40 p-3 text-xs">
                  <div className="font-semibold uppercase tracking-wide text-muted">Payment &amp; gateway events</div>
                  <div className="mt-2 space-y-1.5 text-muted">
                    {detailIntents.map((intent) => (
                      <div key={intent.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>Intent {intent.gateway} ({intent.status}) · {intent.receiptNumber}</span>
                        <span className="font-semibold text-ink">{formatINR(intent.amountPaise)}</span>
                      </div>
                    ))}
                    {detailPayments.map((payment) => (
                      <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {payment.method} · {payment.status} · Ref: {payment.receiptNumber || payment.transactionReference}
                          {payment.gatewayReference ? ` (${payment.gatewayReference})` : ''}
                        </span>
                        <span className="font-semibold text-ink">{formatINR(payment.amountPaise)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {confirmCancelId === detail.id && (
                <div className="mt-4 rounded-xl border border-terracotta/40 bg-terracotta/10 p-3 text-sm">
                  <p className="font-semibold text-terracotta">Confirm cancellation of Order #{detail.orderNumber}?</p>
                  <p className="mt-0.5 text-xs text-muted">Cancelled orders cannot be reopened.</p>
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="danger" disabled={busyId === detail.id} onClick={() => void transition(detail, 'cancel')}>
                      Yes, cancel order
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setConfirmCancelId(null)}>Keep order</Button>
                  </div>
                </div>
              )}

              <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
                {availableActions(detail).map((item) => (
                  <Button
                    key={item.action}
                    variant={item.action === 'cancel' ? 'danger' : 'primary'}
                    size="sm"
                    disabled={busyId === detail.id}
                    onClick={() => void transition(detail, item.action)}
                  >
                    {item.label}
                  </Button>
                ))}
                {!['closed', 'cancelled'].includes(detail.status) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyId === detail.id}
                    onClick={() => void toggleDelay(detail)}
                  >
                    <Clock3 size={14} /> {detail.delayed ? 'Clear delay' : 'Mark delayed'}
                  </Button>
                )}
                <Button asChild variant="secondary" size="sm"><Link href={`/bill/${detail.id}`}>Open bill</Link></Button>
                <Button asChild variant="ghost" size="sm"><Link href={`/orders/${detail.id}`}>Customer view</Link></Button>
              </div>
              <div className="mt-4 text-xs text-muted">
                Workflow: {(['new', 'preparing', 'ready', 'served', 'received', 'closed'] as OrderStatus[]).map((status) => ORDER_LABELS[status]).join(' → ')}. Cancellation is a separate path.
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-muted">Loading orders…</div>}>
      <AdminOrdersContent />
    </Suspense>
  );
}
