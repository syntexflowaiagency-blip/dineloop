'use client';

import { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Clock3, TrendingUp } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { EmptyState } from '@/components/shared/ui-bits';
import { formatINR } from '@/lib/utils';

export default function AdminAnalyticsPage() {
  const { snapshot } = useTableFlow();
  const [range, setRange] = useState<'all' | 'today'>('all');

  const orders = useMemo(() => {
    if (!snapshot) return [];
    if (range === 'all') return snapshot.orders;
    const today = new Date().toISOString().slice(0, 10);
    return snapshot.orders.filter((order) => order.createdAt.slice(0, 10) === today);
  }, [snapshot, range]);

  const daily = useMemo(() => {
    const grouped: Record<string, { orders: number; revenue: number }> = {};
    for (const order of orders) {
      const day = new Date(order.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      grouped[day] ??= { orders: 0, revenue: 0 };
      grouped[day].orders += 1;
      grouped[day].revenue += order.status === 'cancelled' ? 0 : order.totalPaise;
    }
    return Object.entries(grouped).map(([day, value]) => ({ day, orders: value.orders, revenue: Math.round(value.revenue / 100) }));
  }, [orders]);

  const popular = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const order of orders) {
      for (const item of order.items) counts[item.name] = (counts[item.name] ?? 0) + item.quantity;
    }
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [orders]);

  const prepTimes = useMemo(() => {
    const times = orders
      .filter((order) => order.startedPreparingAt && order.readyAt)
      .map((order) => Math.max(0, (new Date(order.readyAt!).getTime() - new Date(order.startedPreparingAt!).getTime()) / 60000));
    return {
      average: times.length ? (times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(1) : '—',
      sample: times.length,
    };
  }, [orders]);

  const paymentMix = useMemo(() => {
    if (!snapshot) return [];
    const statuses = ['paid', 'unpaid', 'failed', 'pending', 'refunded'] as const;
    const colors: Record<string, string> = { paid: '#27845A', unpaid: '#D6A04A', failed: '#B85C48', pending: '#E9B872', refunded: '#747770' };
    return statuses
      .map((status) => ({
        name: status[0].toUpperCase() + status.slice(1),
        value: snapshot.orders.filter((order) => order.paymentStatus === status).length,
        color: colors[status],
      }))
      .filter((entry) => entry.value > 0);
  }, [snapshot]);

  if (!snapshot) return <div className="p-8 text-sm text-muted">Loading analytics…</div>;

  const paidRevenue = orders
    .filter((order) => order.paymentStatus === 'paid')
    .reduce((sum, order) => sum + order.totalPaise, 0);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Analytics</h1>
          <p className="mt-1 text-sm text-muted">Derived from recorded order timestamps and payment status.</p>
        </div>
        <div className="flex gap-2">
          {(['all', 'today'] as const).map((value) => (
            <button
              key={value}
              onClick={() => setRange(value)}
              className={`min-h-10 rounded-xl border px-3 text-xs font-semibold ${range === value ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted'}`}
            >
              {value === 'all' ? 'All recorded' : 'Today'}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Metric label="Orders in range" value={String(orders.length)} icon={TrendingUp} />
        <Metric label="Paid order value" value={formatINR(paidRevenue)} icon={TrendingUp} />
        <Metric label="Avg prep time" value={`${prepTimes.average} min`} icon={Clock3} hint={`${prepTimes.sample} orders with both timestamps`} />
      </div>

      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <div className="rounded-card border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-ink">Orders & value by day</h2>
          {daily.length === 0 ? (
            <div className="mt-4"><EmptyState title="No orders in this range" /></div>
          ) : (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E7E5DF" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="orders" fill="#153C35" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="revenue" fill="#E9B872" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-card border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-ink">Popular items</h2>
          {popular.length === 0 ? (
            <div className="mt-4"><EmptyState title="No item data" /></div>
          ) : (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={popular} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E7E5DF" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11, fill: '#747770' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4B9B81" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="rounded-card border border-line bg-card p-5 xl:col-span-2">
          <h2 className="text-base font-semibold text-ink">Payment status mix</h2>
          <div className="mt-4 flex h-64 items-center justify-center">
            {paymentMix.length === 0 ? (
              <EmptyState title="No payment data" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentMix} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                    {paymentMix.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="rounded-card border border-line bg-card p-5">
          <h2 className="text-base font-semibold text-ink">Notes on this data</h2>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted">
            <li>• Values are from demo records only; no real transactions.</li>
            <li>• Prep time uses started-preparing → ready timestamps; orders without both are excluded.</li>
            <li>• Revenue by day uses order totals, not payment confirmations.</li>
            <li>• Payment mix is an independent dimension from order status.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value, icon: Icon, hint }: { label: string; value: string; icon: typeof TrendingUp; hint?: string }) {
  return (
    <div className="rounded-card border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
        <Icon size={16} className="text-forestText" />
      </div>
      <div className="mt-3 text-2xl font-semibold text-ink">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}
