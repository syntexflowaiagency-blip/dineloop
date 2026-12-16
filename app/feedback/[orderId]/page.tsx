'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Check, ExternalLink, Star } from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { PoweredByDineLoop } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, PageSkeleton, StatusBadge } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs improvement',
  2: 'Below expectations',
  3: 'Good experience',
  4: 'Great experience',
  5: 'Outstanding',
};

function FeedbackContent() {
  const params = useParams<{ orderId: string }>();
  const search = useSearchParams();
  const { snapshot, mutate } = useTableFlow();
  const { pushToast } = useToast();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-surface">
        <DemoBanner compact />
        <PageSkeleton cards={1} />
      </main>
    );
  }

  const order = snapshot.orders.find((entry) => entry.id === params.orderId);
  if (!order) {
    return (
      <main className="min-h-screen bg-surface"><DemoBanner compact />
        <div className="mx-auto max-w-xl p-6"><EmptyState title="Order not found" /></div>
      </main>
    );
  }

  const table = snapshot.tables.find((entry) => entry.id === order.tableId);
  const tableQuery = search.get('table') ?? String(table?.tableNumber ?? 7);
  const tableTokenQuery = search.get('k') ? `&k=${encodeURIComponent(search.get('k')!)}` : '';
  const existing = snapshot.feedback.find((entry) => entry.orderId === order.id);

  async function submit() {
    if (rating < 1 || rating > 5) {
      setError('Select a rating from 1 to 5 stars before submitting.');
      return;
    }
    setBusy(true);
    setError(null);
    const result = await mutate({ type: 'CREATE_FEEDBACK', role: 'customer', orderId: order!.id, rating, message: message.trim() });
    setBusy(false);
    if (result.ok) {
      setSubmitted(true);
      pushToast({ tone: 'success', title: 'Thank you for your feedback' });
    } else {
      const msg = result.error ?? 'Could not submit feedback.';
      setError(msg);
      pushToast({ tone: 'error', title: 'Could not submit feedback', description: msg });
    }
  }

  return (
    <main className="min-h-screen bg-surface">
      <DemoBanner compact />
      <div className="mx-auto max-w-xl px-4 py-10 md:px-6">
        <div className="rounded-card border border-line bg-card p-6 md:p-8">
          {submitted || existing ? (
            <div className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success/10 text-success"><Check size={22} /></div>
              <h1 className="mt-4 text-xl font-semibold text-ink">Thank you for your feedback</h1>
              <p className="mt-2 text-sm text-muted">It has been added to the restaurant&apos;s feedback dashboard.</p>
              <div className="mt-5"><Button asChild variant="secondary"><Link href={`/orders/${order.id}?table=${tableQuery}${tableTokenQuery}`}>Back to order</Link></Button></div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted">Order #{order.orderNumber}</div>
                  <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">How was your visit?</h1>
                </div>
                <StatusBadge status={order.status} />
              </div>
              <p className="mt-2 text-sm text-muted">Your feedback is optional and does not require an account.</p>

              <div className="mt-7">
                <div className="tf-label">Your rating</div>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => { setRating(value); setError(null); }}
                      aria-label={`${value} star${value > 1 ? 's' : ''}`}
                      className="rounded-xl p-1.5 transition-transform hover:scale-110"
                    >
                      <Star size={34} className={cn('transition-colors', value <= rating ? 'fill-amber text-amber' : 'text-line hover:text-amber/60')} />
                    </button>
                  ))}
                </div>
                {rating > 0 && <p className="mt-2 text-sm font-semibold text-ink">{rating} out of 5 · <span className="font-normal text-muted">{RATING_LABELS[rating]}</span></p>}
              </div>

              <div className="mt-6">
                <label className="tf-label" htmlFor="feedback-message">Tell us more <span className="font-normal normal-case">(optional)</span></label>
                <Textarea id="feedback-message" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="What went well? What could we improve?" maxLength={800} />
              </div>

              {error && <p className="mt-4 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}

              {snapshot.restaurant.settings.reviewUrl && rating >= 4 && (
                <div className="mt-6 rounded-xl border border-line bg-surface/50 p-4 text-sm">
                  <p className="font-semibold text-ink">Enjoyed your visit?</p>
                  <p className="mt-1 text-muted">If you&apos;d like, you can also share a public review. It&apos;s completely optional.</p>
                  <Button asChild size="sm" variant="secondary" className="mt-3">
                    <a href={snapshot.restaurant.settings.reviewUrl} target="_blank" rel="noreferrer noopener">
                      <ExternalLink size={14} /> Leave a public review
                    </a>
                  </Button>
                </div>
              )}

              <p className="mt-4 text-xs text-muted">Feedback is shared with the restaurant team. Public reviews are optional and only shown after you choose.</p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button onClick={() => void submit()} disabled={busy || rating === 0}>
                  {busy ? 'Submitting…' : 'Submit feedback'}
                </Button>
                <Button asChild variant="ghost"><Link href={`/orders/${order.id}?table=${tableQuery}${tableTokenQuery}`}>Skip</Link></Button>
              </div>

              <div className="mt-8 rounded-xl bg-accent/60 p-4 text-sm text-forestText">
                <strong>Visit rewards:</strong> This visit can count toward a reward when the restaurant closes your order. No account is needed.
              </div>
            </>
          )}
        </div>
      </div>
      <PoweredByDineLoop className="mt-8 pb-4" />
    </main>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface"><PageSkeleton cards={1} /></main>}>
      <FeedbackContent />
    </Suspense>
  );
}
