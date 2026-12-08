'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BellOff, BellRing, ChefHat, CheckCircle2, Clock3, Utensils } from 'lucide-react';
import { NotificationBell } from '@/components/admin/notification-bell';
import { useTableFlow } from '@/components/providers/snapshot-provider';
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
  const { snapshot, mutate, setRole, role } = useTableFlow();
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
    await mutate({ type: 'TRANSITION_ORDER', role, orderId: order.id, action });
    setBusyId(null);
  }

  if (!snapshot) {
    return <main className="min-h-screen bg-kitchen-bg p-8 text-sm text-kitchen-secondary">Loading kitchen…</main>;
  }

  const filters: Array<{ id: Filter; label: string }> = [
    { id: 'active', label: `Active (${orders.filter((order) => ['new', 'preparing', 'ready'].includes(order.status)).length})` },
    { id: 'new', label: `New (${newCount})` },
    { id: 'preparing', label: 'Preparing' },
    { id: 'ready', label: 'Ready' },
    { id: 'completed', label: 'Completed' },
  ];

  return (
    <main className="min-h-screen bg-kitchen-bg text-kitchen-text">
      <header className="border-b border-white/10 bg-[#121614]">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-4 px-4 py-4 md:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-kitchen-preparing/20 text-kitchen-preparing"><ChefHat size={22} /></div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Kitchen</h1>
              <p className="text-sm text-kitchen-secondary">{snapshot.restaurant.name} · {orders.filter((order) => ['new', 'preparing', 'ready'].includes(order.status)).length} active orders</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell role="kitchen" tone="dark" />
            <button
              onClick={() => setSound((value) => !value)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-kitchen-secondary hover:text-kitchen-text"
            >
              {sound ? <BellRing size={16} /> : <BellOff size={16} />} Sound {sound ? 'on' : 'off'}
            </button>
            <Link href="/" className="inline-flex min-h-11 items-center rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-kitchen-secondary hover:text-kitchen-text">
              Demo
            </Link>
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
              className={cn('min-h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold', filter === entry.id ? 'border-kitchen-preparing bg-kitchen-preparing/20 text-kitchen-preparing' : 'border-white/10 bg-kitchen-card text-kitchen-secondary')}
            >
              {entry.label}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="mt-12 rounded-card border border-dashed border-white/15 bg-kitchen-card/50 p-10 text-center">
            <Utensils className="mx-auto text-kitchen-secondary" size={28} />
            <h2 className="mt-3 text-lg font-semibold">Nothing in this queue</h2>
            <p className="mt-1 text-sm text-kitchen-secondary">New orders will appear here automatically.</p>
          </div>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((order) => {
              const table = snapshot.tables.find((entry) => entry.id === order.tableId);
              const timerFrom = order.startedPreparingAt ?? order.createdAt;
              return (
                <article key={order.id} className="rounded-card border border-white/10 bg-kitchen-card p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-2xl font-semibold tracking-tight">#{order.orderNumber}</div>
                      <div className="mt-0.5 text-sm text-kitchen-secondary">Table {table?.label} · {formatTime(order.createdAt)}</div>
                    </div>
                    <span className={cn('rounded-full border px-2.5 py-1 text-xs font-bold', stageClass(order.status))}>{stageLabel[order.status]}</span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-kitchen-secondary">
                    <span className="flex items-center gap-2">
                      <Clock3 size={15} /> {elapsedMinutes(timerFrom)} min {order.startedPreparingAt ? 'in preparation' : 'since received'}
                    </span>
                    <span className={cn('text-xs font-semibold', ['new', 'preparing'].includes(order.status) && elapsedMinutes(order.createdAt) > order.estimatedMinutes ? 'text-kitchen-new' : 'text-kitchen-secondary')}>
                      Target ≈ {order.estimatedMinutes} min
                    </span>
                  </div>

                  <div className="mt-4 divide-y divide-white/10 border-y border-white/10">
                    {order.items.map((item) => (
                      <div key={item.id} className="py-3">
                        <div className="text-base font-semibold">{item.quantity} × {item.name}</div>
                        {item.options.length > 0 && <div className="mt-0.5 text-sm text-kitchen-ready">{item.options.map((option) => option.optionName).join(' · ')}</div>}
                        {item.notes && <div className="mt-1 rounded-lg bg-kitchen-error/10 px-2 py-1 text-sm text-kitchen-error">{item.notes}</div>}
                      </div>
                    ))}
                  </div>

                  {order.notes && (
                    <div className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-sm text-kitchen-text">
                      <span className="font-semibold text-kitchen-preparing">Order note:</span> {order.notes}
                    </div>
                  )}

                  {order.delayed && <div className="mt-3 rounded-lg bg-kitchen-new/15 px-3 py-2 text-sm text-kitchen-new">Marked delayed</div>}

                  <div className="mt-4 flex gap-2">
                    {order.status === 'new' && (
                      <button onClick={() => void transition(order, 'start_preparation')} disabled={busyId === order.id} className="min-h-12 flex-1 rounded-xl bg-kitchen-new font-bold text-[#1a150b] disabled:opacity-50">
                        Start preparation
                      </button>
                    )}
                    {order.status === 'preparing' && (
                      <button onClick={() => void transition(order, 'mark_ready')} disabled={busyId === order.id} className="min-h-12 flex-1 rounded-xl bg-kitchen-ready font-bold text-[#0e1d16] disabled:opacity-50">
                        Mark ready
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
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
