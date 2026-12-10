'use client';

import { useState } from 'react';
import { CheckCircle2, ExternalLink, Loader2, Star } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/**
 * Post-payment review step. Persists through the existing one-per-order
 * feedback mutation, so the admin feedback dashboard keeps working unchanged.
 */
export function ReviewPrompt({ orderId, className }: { orderId: string; className?: string }) {
  const { snapshot, mutate } = useTableFlow();
  const { pushToast } = useToast();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!snapshot) return null;
  const existing = snapshot.feedback.find((entry) => entry.orderId === orderId);
  const reviewUrl = snapshot.restaurant.settings.reviewUrl;
  const savedRating = existing?.rating ?? rating;

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await mutate({
      type: 'CREATE_FEEDBACK',
      role: 'customer',
      orderId,
      rating,
      message: message.trim(),
    });
    setBusy(false);
    if (result.ok) {
      setSubmitted(true);
      pushToast({ tone: 'success', title: 'Thanks for your review!' });
    } else {
      setError(result.error ?? 'Could not submit your review.');
    }
  }

  if (existing || submitted) {
    return (
      <section className={cn('rounded-card border border-success/25 bg-success/10 p-5', className)}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 shrink-0 text-success" size={20} />
          <div>
            <h2 className="text-base font-semibold text-ink">Thanks for your review</h2>
            <p className="mt-1 text-sm text-muted">
              Your rating has been shared with the restaurant team.
            </p>
            {reviewUrl && savedRating >= 4 && (
              <Button asChild size="sm" variant="secondary" className="mt-3">
                <a href={reviewUrl} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={14} /> Share a public review
                </a>
              </Button>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={cn('rounded-card border border-line bg-card p-5', className)}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber/20 text-[#7a551c]">
          <Star size={18} />
        </span>
        <div>
          <h2 className="text-base font-semibold text-ink">How was your visit?</h2>
          <p className="mt-1 text-sm text-muted">
            Your payment is complete. A quick rating helps the team improve — it is optional.
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1.5" role="group" aria-label="Rate your visit">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setRating(value)}
            aria-label={`${value} star${value > 1 ? 's' : ''}`}
            aria-pressed={rating === value}
            className="rounded-lg p-1"
          >
            <Star
              size={28}
              className={cn('transition-colors', value <= rating ? 'fill-amber text-amber' : 'text-line')}
            />
          </button>
        ))}
        {rating > 0 && <span className="ml-1 text-sm font-semibold text-ink">{rating}/5</span>}
      </div>

      <div className="mt-4">
        <label className="tf-label" htmlFor={`review-${orderId}`}>
          Tell us more <span className="font-normal normal-case">(optional)</span>
        </label>
        <Textarea
          id={`review-${orderId}`}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="What went well? What could we improve?"
          maxLength={800}
        />
      </div>

      {error && <p className="mt-3 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => void submit()} disabled={rating === 0 || busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Star size={15} />}
          {busy ? 'Submitting…' : 'Submit review'}
        </Button>
        <span className="self-center text-xs text-muted">No account needed.</span>
      </div>
    </section>
  );
}
