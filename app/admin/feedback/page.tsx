'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Flag, Loader2, MessageSquareText, Send, Star } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, PageSkeleton } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import type { Feedback, Order, RestaurantTable } from '@/lib/domain/types';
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

  if (!snapshot) return <PageSkeleton cards={3} />;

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
          return <FeedbackCard key={entry.id} entry={entry} order={order} table={table} />;
        })}
      </div>
    </div>
  );
}

function FeedbackCard({
  entry,
  order,
  table,
}: {
  entry: Feedback;
  order?: Order;
  table?: RestaurantTable;
}) {
  const { mutate, role } = useTableFlow();
  const { pushToast } = useToast();
  const [reply, setReply] = useState(entry.reply ?? '');
  const [busy, setBusy] = useState<'reply' | 'flag' | null>(null);

  async function saveReply() {
    setBusy('reply');
    const result = await mutate({ type: 'REPLY_FEEDBACK', role, feedbackId: entry.id, reply });
    setBusy(null);
    if (result.ok) {
      pushToast({
        tone: 'success',
        title: reply.trim() ? 'Reply saved' : 'Reply cleared',
        description: reply.trim() ? 'Staff can see this reply; guests are not notified.' : undefined,
      });
    } else {
      pushToast({ tone: 'error', title: 'Reply failed', description: result.error ?? 'Could not save the reply.' });
    }
  }

  async function toggleFlag() {
    setBusy('flag');
    const result = await mutate({ type: 'FLAG_FEEDBACK', role, feedbackId: entry.id, flagged: !entry.flagged });
    setBusy(null);
    if (!result.ok) {
      pushToast({ tone: 'error', title: 'Flag failed', description: result.error ?? 'Could not update the flag.' });
    }
  }

  return (
    <article className={cn('rounded-card border bg-card p-5', entry.flagged ? 'border-terracotta/50' : 'border-line')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {Array.from({ length: 5 }, (_, index) => (
              <Star key={index} size={16} className={index < entry.rating ? 'fill-amber text-amber' : 'text-line'} />
            ))}
          </div>
          {entry.flagged && (
            <span className="inline-flex items-center gap-1 rounded-full bg-terracotta/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-terracotta">
              <Flag size={11} /> Flagged
            </span>
          )}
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
            Order #{order.orderNumber}{table ? ` · Table ${table.label}` : ''}
          </Link>
        ) : 'Order history unavailable'}
        <span className="ml-2">· Anonymous guest</span>
      </div>

      <div className="mt-4 rounded-xl bg-surface/50 p-3">
        <label className="tf-label" htmlFor={`reply-${entry.id}`}>Staff reply</label>
        <textarea
          id={`reply-${entry.id}`}
          className="tf-input min-h-20"
          maxLength={1000}
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          placeholder="Reply for the team record. Guests are not notified."
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-muted">
            {entry.repliedAt
              ? `Saved ${formatDate(entry.repliedAt)}${entry.repliedBy ? ` by ${entry.repliedBy}` : ''}`
              : 'No staff reply yet.'}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => void toggleFlag()} disabled={busy !== null}>
              {busy === 'flag' ? <Loader2 size={14} className="animate-spin" /> : <Flag size={14} />}
              {entry.flagged ? 'Remove flag' : 'Flag review'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void saveReply()} disabled={busy !== null}>
              {busy === 'reply' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {busy === 'reply' ? 'Saving…' : 'Save reply'}
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
