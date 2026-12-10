'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BellOff, BellRing, ChefHat, CheckCircle2, Clock3, Loader2, LogOut, Utensils } from 'lucide-react';
import { NotificationBell } from '@/components/admin/notification-bell';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import type { Order, OrderStatus } from '@/lib/domain/types';
import { cn, elapsedMinutes, formatTime } from '@/lib/utils';

type Filter = 'active' | 'new' | 'preparing' | 'ready' | 'completed';

const stageLabel: Record<OrderStatus, string> = {
  new: 'New',
  preparing: 'Preparing',
  ready: 'Ready',
  served: 'Served',
  received: 'Received',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

function stageClass(status: OrderStatus) {
  if (status === 'new') return 'bg-kitchen-new/20 text-kitchen-new border-kitchen-new/40';
  if (status === 'preparing') return 'bg-kitchen-preparing/20 text-kitchen-preparing border-kitchen-preparing/40';
  if (status === 'ready') return 'bg-kitchen-ready/20 text-kitchen-ready border-kitchen-ready/40';
  if (status === 'cancelled') return 'bg-kitchen-error/20 text-kitchen-error border-kitchen-error/40';
  return 'border-white/15 bg-card/5 text-kitchen-secondary';
}

export default function KitchenPage() {
  const { snapshot, mutate, setRole, role, signOut } = useTableFlow();
  const { pushToast } = useToast();
  const [filter, setFilter] = useState<Filter>('active');
  const [sound, setSound] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const previousNewCount = useRef<number | null>(null);
  const soundInitRef = useRef(false);

  useEffect(() => setRole('kitchen'), [setRole]);

  useEffect(() => {
    if (!snapshot || soundInitRef.current) return;
    soundInitRef.current = true;
    setSound(snapshot.restaurant.settings.soundAlertsDefault);
  }, [snapshot]);

  const orders = useMemo(() => {
    if (!snapshot) return [];
    return [...snapshot.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [snapshot]);

  const newCount = orders.filter((order) => order.status === 'new').length;
  const preparingCount = orders.filter((order) => order.status === 'preparing').length;
  const readyCount = orders.filter((order) => order.status === 'ready').length;
  const overdueCount = orders.filter(
    (order) => ['new', 'preparing'].includes(order.status) && elapsedMinutes(order.createdAt) > order.estimatedMinutes,
  ).length;
  const oldestActiveMinutes = orders
    .filter((order) => ['new', 'preparing'].includes(order.status))
    .reduce((oldest, order) => Math.max(oldest, elapsedMinutes(order.createdAt)), 0);

  useEffect(() => {
    if (!sound || previousNewCount.current === null) {
      previousNewCount.current = newCount;
      return;
    }
    if (newCount > previousNewCount.current && typeof window !== 'undefined') {
      try {
        const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const context = new AudioCtx();
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = 740;
        gain.gain.value = 0.05;
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + 0.18);
      } catch {
        // Sound is a best-effort enhancement.
      }
    }
    previousNewCount.current = newCount;
  }, [newCount, sound]);

  const visible = orders.filter((order) => {
    if (filter === 'active') return ['new', 'preparing', 'ready'].includes(order.status);
    if (filter === 'completed') return ['served', 'received', 'closed', 'cancelled'].includes(order.status);
    return order.status === filter;
  });

  async function transition(order: Order, action: 'start_preparation' | 'mark_ready') {
    setBusyId(order.id);
    const result = await mutate({ type: 'TRANSITION_ORDER', role, orderId: order.id, action });
    setBusyId(null);
    if (result.ok) {
      pushToast({
        tone: 'success',
        title: action === 'start_preparation' ? `Preparing order #${order.orderNumber}` : `Order #${order.orderNumber} ready`,
        description: action === 'mark_ready' ? 'Customer and floor team have been notified.' : undefined,
      });
    } else {
      pushToast({ tone: 'error', title: 'Update failed', description: result.error ?? 'Could not update order.' });
    }
  }

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-kitchen-bg p-6 md:p-8">
        <div className="mx-auto max-w-[1500px] space-y-5">
          <div className="h-14 animate-pulse-soft rounded-xl bg-white/5" />
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-64 animate-pulse-soft rounded-card border border-white/10 bg-kitchen-card" />
            ))}
          </div>
        </div>
      </main>
    );
  }

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'active', label: `Active (${newCount + preparingCount + readyCount})` },
    { id: 'new', label: `New (${newCount})` },
    { id: 'preparing', label: `Preparing (${preparingCount})` },
    { id: 'ready', label: `Ready (${readyCount})` },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <main className="min-h-screen bg-kitchen-bg text-kitchen-text">
      <header className="border-b border-white/10 bg-[#121614]">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-kitchen-preparing/20 text-kitchen-preparing">
              <ChefHat size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Kitchen Display</h1>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-kitchen-secondary">
                  DineLoop
                </span>
              </div>
              <p className="text-xs text-kitchen-secondary sm:text-sm">
                {snapshot.restaurant.name} · <span className="tabular-nums">{newCount + preparingCount + readyCount}</span> active tickets
                {oldestActiveMinutes > 0 ? <span className="ml-2">· oldest <span className="tabular-nums">{oldestActiveMinutes}</span> min</span> : ''}
                {overdueCount > 0 ? <span className="ml-2 font-semibold text-kitchen-new">· {overdueCount} overdue</span> : ''}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <NotificationBell role="kitchen" tone="dark" />
            <button
              type="button"
              onClick={() => setSound((value) => !value)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-kitchen-secondary transition-colors hover:text-kitchen-text sm:min-h-11 sm:text-sm"
            >
              {sound ? <BellRing size={15} /> : <BellOff size={15} />} Sound {sound ? 'on' : 'off'}
            </button>
            <Link href="/" className="inline-flex min-h-10 items-center rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-kitchen-secondary transition-colors hover:text-kitchen-text sm:min-h-11 sm:text-sm">
              Home
            </Link>
            <button
              type="button"
              onClick={() => void signOut().then(() => { window.location.href = '/login'; })}
              aria-label="Sign out"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-kitchen-secondary transition-colors hover:text-kitchen-text sm:min-h-11 sm:text-sm"
            >
              <LogOut size={14} /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] px-4 py-6 md:px-8">
        {snapshot.restaurant.settings.operations.orderingPaused && (
          <div className="mb-4 rounded-card border border-kitchen-new/40 bg-kitchen-new/15 px-4 py-3 text-sm text-kitchen-new">
            New customer ordering is currently paused from Admin. Finish active tickets in the queue below.
          </div>
        )}
        <div className="flex gap-2 overflow-x-auto pb-2">
          {filters.map((entry) => (
            <button
              key={entry.id}
              onClick={() => setFilter(entry.id)}
              className={cn(
                'min-h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold tabular-nums transition-colors',
                filter === entry.id
                  ? 'border-kitchen-preparing bg-kitchen-preparing/20 text-kitchen-preparing'
                  : 'border-white/10 bg-kitchen-card text-kitchen-secondary hover:border-white/25 hover:text-kitchen-text',
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="mt-10 rounded-card border border-dashed border-white/15 bg-kitchen-card/50 p-10 text-center">
            <Utensils className="mx-auto text-kitchen-secondary" size={28} />
            <h2 className="mt-3 text-lg font-semibold">Nothing in this queue</h2>
            <p className="mt-1 text-sm text-kitchen-secondary">New orders will appear here automatically.</p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((order) => {
              const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
              const channelLabel = table
                ? `Table ${table.label}`
                : order.fulfilmentMode === 'pickup'
                  ? `Pickup ${order.pickupCode || `#${order.orderNumber}`}${order.customerName ? ` · ${order.customerName}` : ''}`
                  : `Counter ${order.pickupCode || `#${order.orderNumber}`}${order.customerName ? ` · ${order.customerName}` : ''}`;
              const timerFrom = order.startedPreparingAt ?? order.createdAt;
              const isOverdue = ['new', 'preparing'].includes(order.status) && elapsedMinutes(order.createdAt) > order.estimatedMinutes;
              return (
                <article
                  key={order.id}
                  data-order-number={order.orderNumber}
                  data-order-status={order.status}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-card border bg-kitchen-card transition-colors',
                    isOverdue || order.delayed
                      ? 'border-kitchen-new/55'
                      : order.status === 'new'
                        ? 'border-kitchen-new/30'
                        : order.status === 'preparing'
                          ? 'border-kitchen-preparing/35'
                          : 'border-white/10',
                  )}
                >
                  <div
                    className={cn(
                      'h-1.5 w-full',
                      order.status === 'new'
                        ? 'bg-kitchen-new'
                        : order.status === 'preparing'
                          ? 'bg-kitchen-preparing'
                          : order.status === 'ready'
                            ? 'bg-kitchen-ready'
                            : 'bg-white/10',
                    )}
                  />
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-2xl font-semibold tabular-nums tracking-tight">#{order.orderNumber}</span>
                          {order.isComplimentary && (
                            <span className="rounded-md bg-kitchen-new/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-kitchen-new">
                              Loyalty Reward
                            </span>
                          )}
                          {order.isPreorder && (
                            <span className="rounded-md bg-kitchen-preparing/25 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-kitchen-preparing">
                              Preorder
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-sm text-kitchen-secondary">{channelLabel} · {formatTime(order.createdAt)}</div>
                        {order.pickupAt && (
                          <div className="mt-0.5 text-xs font-semibold text-kitchen-preparing">
                            Pickup target: {new Date(order.pickupAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={cn('rounded-full border px-2.5 py-1 text-xs font-bold', stageClass(order.status))}>{stageLabel[order.status]}</span>
                        {isOverdue && (
                          <span className="rounded-md bg-kitchen-new/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-kitchen-new">
                            Overdue
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums text-kitchen-secondary">
                      <span className="flex items-center gap-2">
                        <Clock3 size={15} /> {elapsedMinutes(timerFrom)} min {order.startedPreparingAt ? 'in prep' : 'waiting'}
                      </span>
                      <span className={cn('text-xs font-semibold', isOverdue ? 'text-kitchen-new' : 'text-kitchen-secondary')}>
                        Target ≈ {order.estimatedMinutes} min
                      </span>
                    </div>

                    <div className="mt-4 flex-1 divide-y divide-white/10 border-y border-white/10">
                      {order.items.map((item) => (
                        <div key={item.id} className="py-3">
                          <div className="text-base font-semibold">{item.quantity} × {item.name}</div>
                          {item.options.length > 0 && <div className="mt-0.5 text-sm text-kitchen-ready">{item.options.map((option) => option.optionName).join(' · ')}</div>}
                          {item.notes && <div className="mt-1 rounded-lg bg-kitchen-error/15 px-2.5 py-1 text-sm text-kitchen-error">Note: {item.notes}</div>}
                        </div>
                      ))}
                    </div>

                    {order.notes && (
                      <div className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-sm text-kitchen-text">
                        <span className="font-semibold text-kitchen-preparing">Order note:</span> {order.notes}
                      </div>
                    )}

                    {order.delayed && <div className="mt-3 rounded-lg bg-kitchen-new/15 px-3 py-2 text-sm font-semibold text-kitchen-new">Flagged delayed from Admin</div>}

                    <div className="mt-4 flex gap-2">
                      {order.status === 'new' && (
                        <button
                          onClick={() => void transition(order, 'start_preparation')}
                          disabled={busyId === order.id}
                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-kitchen-new font-bold text-[#1a150b] transition-opacity hover:opacity-95 disabled:opacity-50"
                        >
                          {busyId === order.id && <Loader2 size={16} className="animate-spin" />}
                          {busyId === order.id ? 'Starting…' : 'Start preparation'}
                        </button>
                      )}
                      {order.status === 'preparing' && (
                        <button
                          onClick={() => void transition(order, 'mark_ready')}
                          disabled={busyId === order.id}
                          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-kitchen-ready font-bold text-[#0e1d16] transition-opacity hover:opacity-95 disabled:opacity-50"
                        >
                          {busyId === order.id && <Loader2 size={16} className="animate-spin" />}
                          {busyId === order.id ? 'Updating…' : 'Mark ready'}
                        </button>
                      )}
                      {order.status === 'ready' && (
                        <div className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-kitchen-ready/40 bg-kitchen-ready/10 font-bold text-kitchen-ready">
                          <CheckCircle2 size={18} /> Ready for service
                        </div>
                      )}
                      {['served', 'received', 'closed', 'cancelled'].includes(order.status) && (
                        <div className="flex min-h-12 flex-1 items-center justify-center rounded-xl border border-white/10 bg-card/5 text-sm text-kitchen-secondary">
                          {stageLabel[order.status]}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
