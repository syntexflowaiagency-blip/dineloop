'use client';

import { useMemo, useState } from 'react';
import { Check, Clock3, Gift, IdCard, PartyPopper, Sparkles, Trophy, X } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { LoyaltyReward } from '@/lib/domain/types';
import { cn } from '@/lib/utils';

const REWARD_STATUS_LABEL: Record<LoyaltyReward['status'], string> = {
  active: 'Ready to use',
  redeemed: 'Used',
  expired: 'Expired',
};

function formatRewardDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Digital stamp card. Visits are counted only when the restaurant closes an
 * order (one per table session), and identification is optional. No account is
 * created — the browser guest token is the card number.
 */
export function LoyaltyCard({
  guestToken,
  className = '',
  allowIdentify = true,
}: {
  guestToken: string;
  className?: string;
  allowIdentify?: boolean;
}) {
  const { snapshot, mutate } = useTableFlow();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [celebrationDismissed, setCelebrationDismissed] = useState(false);

  const loyalty = snapshot?.restaurant.settings.loyalty;

  const progress = useMemo(() => {
    if (!snapshot || !loyalty?.enabled) return null;
    const threshold = Math.max(2, loyalty.eligibleVisits);
    const customer = guestToken
      ? snapshot.customers.find((entry) => entry.guestToken === guestToken)
      : null;
    const activities = snapshot.loyaltyActivity.filter(
      (entry) => guestToken && entry.guestToken === guestToken && entry.type === 'visit',
    );
    const visits = Math.max(
      customer?.visits ?? 0,
      activities.reduce((max, entry) => Math.max(max, entry.visitsAfter), 0),
    );
    const redemptions = snapshot.loyaltyActivity.filter(
      (entry) => guestToken && entry.guestToken === guestToken && entry.type === 'redemption',
    ).length;
    const earned = Math.floor(visits / threshold);
    const available = Math.max(0, earned - redemptions);
    const inCycle = visits % threshold;
    const remaining = available > 0 ? 0 : threshold - inCycle;
    // When a reward is ready the whole card is stamped; otherwise show progress.
    const stamped = available > 0 ? threshold : inCycle;
    return {
      threshold,
      visits,
      available,
      remaining,
      stamped,
      percent: Math.round((stamped / threshold) * 100),
      customer,
    };
  }, [snapshot, loyalty, guestToken]);

  const rewards = useMemo(
    () =>
      (snapshot?.loyaltyRewards ?? [])
        .filter((reward) => guestToken && reward.guestToken === guestToken)
        .sort((a, b) => {
          if (a.status === 'active' && b.status !== 'active') return -1;
          if (b.status === 'active' && a.status !== 'active') return 1;
          return b.issuedAt.localeCompare(a.issuedAt);
        }),
    [snapshot, guestToken],
  );

  const activeRewards = rewards.filter((reward) => reward.status === 'active');

  if (!snapshot || !loyalty?.enabled || !progress) return null;

  async function identify() {
    if (!name.trim() || !guestToken) return;
    setBusy(true);
    const result = await mutate({
      type: 'IDENTIFY_LOYALTY',
      role: 'customer',
      guestToken,
      name: name.trim(),
      phone: phone.trim(),
      consent,
    });
    setBusy(false);
    if (result.ok) {
      setEditing(false);
      setMessage('Saved. Your past visits are now linked to this card.');
    } else {
      setMessage(result.error ?? 'Could not save your details.');
    }
  }

  const cardNumber = guestToken ? guestToken.slice(-6).toUpperCase() : 'GUEST';

  return (
    <section id="rewards" className={cn('rounded-card border border-line bg-card p-5', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-forestText">
            <Gift size={17} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">Digital stamp card</h2>
            <p className="text-xs text-muted">
              {loyalty.rewardDescription || `A reward every ${progress.threshold} visits.`}
            </p>
          </div>
        </div>
        {progress.available > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-success">
            <Trophy size={11} /> Reward ready
          </span>
        )}
      </div>

      {activeRewards.length > 0 && !celebrationDismissed && (
        <div
          role="status"
          className="relative mt-4 overflow-hidden rounded-2xl border border-success/30 bg-gradient-to-br from-success/15 via-accent/40 to-card p-4"
        >
          <button
            type="button"
            onClick={() => setCelebrationDismissed(true)}
            aria-label="Dismiss reward celebration"
            className="absolute right-2 top-2 rounded-full p-1 text-muted transition-colors hover:bg-card hover:text-ink"
          >
            <X size={14} />
          </button>
          <p className="flex items-center gap-2 text-sm font-bold text-ink">
            <PartyPopper size={18} className="text-success" /> Your stamp card is full!
          </p>
          <p className="mt-1 max-w-[36ch] text-xs text-muted">
            You have {activeRewards.length} reward{activeRewards.length > 1 ? 's' : ''} ready. Show the code below to staff — it
            is single-use and stays valid until {formatRewardDate(activeRewards[0].expiresAt)}.
          </p>
        </div>
      )}

      <div className="mt-4 rounded-2xl border border-dashed border-forest/30 bg-gradient-to-br from-forest/5 to-accent/30 p-4">
        <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-wide text-muted">
          <span>{snapshot.restaurant.name}</span>
          <span className="font-mono">Card #{cardNumber}</span>
        </div>

        <div
          className="mt-3 grid gap-2"
          style={{ gridTemplateColumns: `repeat(${progress.threshold}, minmax(0, 1fr))` }}
          role="img"
          aria-label={`${progress.stamped} of ${progress.threshold} stamps collected`}
        >
          {Array.from({ length: progress.threshold }).map((_, index) => {
            const filled = index < progress.stamped;
            return (
              <div
                key={index}
                className={cn(
                  'flex aspect-square items-center justify-center rounded-full border-2 text-sm font-bold transition-colors',
                  filled
                    ? 'tf-stamp-pop border-forest bg-forest text-white'
                    : 'border-dashed border-line bg-card/70 text-muted',
                )}
                style={{ animationDelay: `${index * 45}ms` }}
              >
                {filled ? <Check size={16} strokeWidth={3} /> : index + 1}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex items-end justify-between gap-3 text-sm">
          <span className="font-semibold text-ink">
            {progress.available > 0
              ? `${progress.available} reward${progress.available > 1 ? 's' : ''} ready to redeem`
              : `${progress.remaining} more visit${progress.remaining === 1 ? '' : 's'} to your reward`}
          </span>
          <span className="text-xs text-muted">
            {progress.stamped}/{progress.threshold} stamps
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-card">
          <div
            className="h-full rounded-full bg-forest transition-all duration-500"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
      </div>

      {rewards.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted">My rewards</h3>
            <span className="text-xs text-muted">
              {activeRewards.length} active · {rewards.length} total
            </span>
          </div>
          <ul className="mt-2 space-y-2">
            {rewards.map((reward) => (
              <li
                key={reward.id}
                className={cn(
                  'rounded-xl border p-3',
                  reward.status === 'active'
                    ? 'border-success/30 bg-success/5'
                    : 'border-line bg-surface/60',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                    {reward.status === 'active' ? <Gift size={12} className="text-success" /> : reward.status === 'expired' ? <Clock3 size={12} /> : <Check size={12} />}
                    {REWARD_STATUS_LABEL[reward.status]}
                  </span>
                  <span
                    className={cn(
                      'font-mono text-base font-bold tracking-widest',
                      reward.status === 'active' ? 'text-ink' : 'text-muted line-through',
                    )}
                  >
                    {reward.code}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {reward.description} · {reward.status === 'redeemed'
                    ? `Used ${formatRewardDate(reward.redeemedAt ?? reward.issuedAt)}`
                    : reward.status === 'expired'
                      ? `Expired ${formatRewardDate(reward.expiresAt)}`
                      : `Valid until ${formatRewardDate(reward.expiresAt)}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 flex items-start gap-2 text-xs text-muted">
        <Sparkles size={13} className="mt-0.5 shrink-0 text-forestText" />
        One stamp per table visit, added after your bill is paid and the restaurant closes the visit. A unique reward code
        is issued the moment your card fills, and staff redeem it once at the table.
      </p>

      <p className="mt-1 text-xs text-muted">
        {progress.visits} total visit{progress.visits === 1 ? '' : 's'} on this card.
      </p>

      {allowIdentify && !progress.customer && (
        <div className="mt-4 border-t border-line pt-3">
          {editing ? (
            <div className="grid gap-2">
              <div>
                <label className="tf-label" htmlFor="loyalty-name">Name</label>
                <Input id="loyalty-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" maxLength={80} />
              </div>
              <div>
                <label className="tf-label" htmlFor="loyalty-phone">Phone (optional)</label>
                <Input id="loyalty-phone" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Only if you want staff to find you" maxLength={24} />
              </div>
              <label className="flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-xs text-muted">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>I agree to receive loyalty updates at this phone number. Optional — you can still collect stamps without consent.</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => void identify()} disabled={busy || !name.trim()}>
                  {busy ? 'Saving…' : 'Save name'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">Optional: add a name so staff can greet you.</p>
              <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
                <IdCard size={14} /> Add my name
              </Button>
            </div>
          )}
        </div>
      )}

      {progress.customer && (
        <p className="mt-3 text-xs text-muted">Linked to {progress.customer.name}.</p>
      )}
      {message && <p className="mt-2 text-xs text-forestText">{message}</p>}
    </section>
  );
}
