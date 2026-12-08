'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { MessageSquareText, Star } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { EmptyState } from '@/components/shared/ui-bits';
import { cn, formatDate } from '@/lib/utils';

export default function AdminFeedbackPage() {
  const { snapshot } = useTableFlow();
  const [rating, setRating] = useState<number | 'all'>('all');

  const entries = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.feedback
      .filter((entry) => rating === 'all' || entry.rating === rating)
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [snapshot, rating]);

  if (!snapshot) return <div className="p-8 text-sm text-muted">Loading feedback…</div>;

  const distribution = [5, 4, 3, 2, 1].map((value) => ({
    value,
    count: snapshot.feedback.filter((entry) => entry.rating === value).length,
  }));
  const total = snapshot.feedback.length || 1;
  const average = snapshot.feedback.length > 0 ? (snapshot.feedback.reduce((sum, entry) => sum + entry.rating, 0) / snapshot.feedback.length).toFixed(1) : '—';

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Feedback</h1>
      <p className="mt-1 text-sm text-muted">Guest ratings and notes from completed visits.</p>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="rounded-card border border-line bg-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Average rating</div>
          <div className="mt-3 flex items-end gap-2">
            <span className="text-4xl font-semibold text-ink">{average}</span>
            <Star size={22} className="mb-1 fill-amber text-amber" />
          </div>
          <div className="mt-1 text-xs text-muted">From {snapshot.feedback.length} review{snapshot.feedback.length === 1 ? '' : 's'}</div>
        </div>
        <div className="rounded-card border border-line bg-card p-5 lg:col-span-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Rating distribution</div>
          <div className="mt-4 space-y-2">
            {distribution.map((row) => (
              <button
                key={row.value}
                onClick={() => setRating(rating === row.value ? 'all' : row.value)}
                className="flex w-full items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-accent/30"
              >
                <span className="flex w-8 shrink-0 items-center gap-1 text-sm font-semibold text-ink">{row.value}<Star size={12} className="fill-amber text-amber" /></span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface">
                  <span className="block h-full rounded-full bg-amber" style={{ width: `${(row.count / total) * 100}%` }} />
                </span>
                <span className="w-6 text-right text-xs text-muted">{row.count}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        {(['all', 5, 4, 3, 2, 1] as const).map((value) => (
          <button
            key={value}
            onClick={() => setRating(value)}
            className={cn(
              'min-h-9 rounded-full border px-3 text-xs font-semibold',
              rating === value ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted hover:text-ink',
            )}
          >
            {value === 'all' ? 'All' : `${value} stars`}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {entries.length === 0 ? (
          <EmptyState title="No feedback in this filter" description="Try another rating." />
        ) : entries.map((entry) => {
          const order = snapshot.orders.find((item) => item.id === entry.orderId);
          const table = snapshot.tables.find((item) => item.id === order?.tableId);
          return (
            <article key={entry.id} className="rounded-card border border-line bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }, (_, index) => (
                    <Star key={index} size={16} className={index < entry.rating ? 'fill-amber text-amber' : 'text-line'} />
                  ))}
                </div>
                <span className="text-xs text-muted">{formatDate(entry.createdAt)}</span>
              </div>
              {entry.message ? (
                <p className="mt-3 text-sm leading-relaxed text-ink">“{entry.message}”</p>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-sm italic text-muted"><MessageSquareText size={14} /> No written note</p>
              )}
              <div className="mt-3 border-t border-line pt-3 text-xs text-muted">
                {order ? (
                  <Link href={`/admin/orders?order=${order.id}`} className="font-semibold text-forestText hover:underline">
                    Order #{order.orderNumber} · Table {table?.label}
                  </Link>
                ) : 'Order history unavailable'}
                <span className="ml-2">· Anonymous guest</span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
