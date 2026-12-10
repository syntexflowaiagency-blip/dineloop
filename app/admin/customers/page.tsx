'use client';

import { useMemo, useState } from 'react';
import { Gift, Pencil, Plus, Search, ShieldCheck } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, PageSkeleton, SectionHeading } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { loyaltyRedemptionCount, loyaltyVisitCount } from '@/lib/domain/operations';
import type { CustomerRecord, LoyaltyActivity } from '@/lib/domain/types';
import { cn, formatDate, formatTime, makeId } from '@/lib/utils';

const consentLabel: Record<CustomerRecord['consentStatus'], string> = {
  none: 'No consent',
  marketing_opt_in: 'Marketing opted in',
  marketing_opt_out: 'Marketing opted out',
};

export default function AdminCustomersPage() {
  const { snapshot, mutate, role } = useTableFlow();
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<CustomerRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [redeemNotice, setRedeemNotice] = useState<string | null>(null);
  const [rewardCode, setRewardCode] = useState('');

  const customers = useMemo(() => {
    if (!snapshot) return [];
    const term = search.trim().toLowerCase();
    return snapshot.customers.filter((customer) => !term || customer.name.toLowerCase().includes(term) || customer.phone.includes(term));
  }, [snapshot, search]);

  const anonymousRedeemable = useMemo(() => {
    if (!snapshot || !snapshot.restaurant.settings.loyalty.enabled) return [];
    const threshold = Math.max(2, snapshot.restaurant.settings.loyalty.eligibleVisits);
    const redeemedVisitIds = new Set(
      snapshot.loyaltyActivity.filter((e) => e.type === 'redemption' && e.redeemedActivityId).map((e) => e.redeemedActivityId!),
    );
    const seenTokens = new Set<string>();
    const results: Array<{ guestToken: string; visits: number; available: number; activity: LoyaltyActivity }> = [];
    for (const entry of snapshot.loyaltyActivity) {
      if (entry.type !== 'visit' || !entry.guestToken || entry.customerId || seenTokens.has(entry.guestToken)) continue;
      seenTokens.add(entry.guestToken);
      const visits = loyaltyVisitCount(snapshot, { guestToken: entry.guestToken });
      const redemptions = loyaltyRedemptionCount(snapshot, { guestToken: entry.guestToken });
      const available = Math.max(0, Math.floor(visits / threshold) - redemptions);
      const unredeemedVisit = snapshot.loyaltyActivity.find(
        (v) => v.type === 'visit' && v.guestToken === entry.guestToken && !redeemedVisitIds.has(v.id),
      );
      if (available > 0 && unredeemedVisit) {
        results.push({ guestToken: entry.guestToken, visits, available, activity: unredeemedVisit });
      }
    }
    return results;
  }, [snapshot]);

  if (!snapshot) return <PageSkeleton cards={4} />;

  const threshold = Math.max(2, snapshot.restaurant.settings.loyalty.eligibleVisits);
  const redeemedActivityIds = new Set(
    snapshot.loyaltyActivity.filter((e) => e.type === 'redemption' && e.redeemedActivityId).map((e) => e.redeemedActivityId!),
  );

  function newCustomer() {
    setModalError(null);
    setEditing({
      id: makeId('customer'),
      restaurantId: snapshot!.restaurant.id,
      name: '',
      phone: '',
      consentStatus: 'none',
      loyaltyPoints: 0,
      visits: 0,
      lastVisit: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
  }

  async function save(customer: CustomerRecord) {
    if (!customer.name.trim()) { setModalError('Enter a customer name.'); return; }
    setModalError(null);
    setBusyId(customer.id);
    const result = await mutate({ type: 'UPSERT_CUSTOMER', role, customer });
    setBusyId(null);
    if (result.ok) setEditing(null);
    else setModalError(result.error ?? 'Could not save customer.');
  }

  async function redeemVisit(activityId: string, label: string) {
    setPageError(null);
    setRedeemNotice(null);
    setBusyId(activityId);
    const result = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role, activityId, note: `Redeemed by staff for ${label}` });
    setBusyId(null);
    if (result.ok) {
      const ticket = result.snapshot?.orders[0];
      const msg = ticket ? `Reward redeemed for ${label} · Kitchen ticket #${ticket.orderNumber} created.` : `Reward redeemed for ${label}.`;
      setRedeemNotice(msg);
      pushToast({ tone: 'success', title: 'Loyalty reward redeemed', description: ticket ? `Kitchen ticket #${ticket.orderNumber} queued.` : undefined });
    } else {
      setPageError(result.error ?? 'Could not redeem reward.');
    }
  }

  async function redeemCode() {
    const code = rewardCode.trim().toUpperCase();
    if (!code) return;
    setPageError(null);
    setRedeemNotice(null);
    setBusyId('code');
    const result = await mutate({ type: 'REDEEM_LOYALTY_REWARD', role, code, note: 'Redeemed by staff by code' });
    setBusyId(null);
    if (result.ok) {
      setRewardCode('');
      const ticket = result.snapshot?.orders.find((entry) => entry.loyaltyRewardCode?.toUpperCase() === code) ?? result.snapshot?.orders[0];
      const msg = ticket
        ? `Reward ${code} redeemed. Complimentary Kitchen ticket #${ticket.orderNumber} sent to Kitchen.`
        : `Reward ${code} redeemed. It cannot be used again.`;
      setRedeemNotice(msg);
      pushToast({ tone: 'success', title: `Reward ${code} redeemed`, description: ticket ? `Kitchen ticket #${ticket.orderNumber} sent to Kitchen.` : 'Marked single-use redeemed.' });
    } else {
      const msg = result.error ?? 'Could not redeem reward code.';
      setPageError(msg);
      pushToast({ tone: 'error', title: 'Redemption failed', description: msg });
    }
  }

  return (
    <div>
      <SectionHeading title="Customers" description="Optional profiles, consent records and visit loyalty redemptions. Ordering never requires an account.">
        <Button onClick={newCustomer}><Plus size={16} /> Add customer</Button>
      </SectionHeading>

      <div className="mb-4 flex items-center gap-2 rounded-card border border-line bg-card p-4 text-xs text-muted">
        <ShieldCheck size={15} className="text-forestText" />
        Phone numbers and marketing consent are stored separately. Loyalty requires {threshold} closed visits per reward ({snapshot.restaurant.settings.loyalty.rewardDescription || 'configured in settings'}).
      </div>

      {pageError && <p role="alert" className="mb-4 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta">{pageError}</p>}
      {redeemNotice && <p className="mb-4 rounded-xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">{redeemNotice}</p>}

      <section className="mb-4 flex flex-wrap items-end gap-3 rounded-card border border-line bg-card p-4">
        <div className="min-w-56 flex-1">
          <label className="tf-label" htmlFor="redeem-code">Redeem a reward code</label>
          <Input
            id="redeem-code"
            value={rewardCode}
            onChange={(event) => setRewardCode(event.target.value.toUpperCase())}
            placeholder="LF-XXXXXX"
            className="font-mono tracking-widest"
            maxLength={12}
            disabled={busyId === 'code'}
          />
        </div>
        <Button onClick={() => void redeemCode()} disabled={busyId === 'code' || !rewardCode.trim()}>
          <Gift size={14} /> {busyId === 'code' ? 'Redeeming…' : 'Redeem once'}
        </Button>
        <p className="w-full text-xs text-muted">Each code is single-use and validated server-side against its expiry date. A redeemed or expired code is rejected.</p>
      </section>

      <div className="relative mb-4 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" size={16} />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customers" className="tf-input h-11 pl-9" />
      </div>

      {customers.length === 0 ? (
        <EmptyState title="No customers found" description="Add an optional customer profile." />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-card">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line bg-surface/60 text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Consent</th>
                <th className="px-4 py-3">Visits</th>
                <th className="px-4 py-3">Rewards</th>
                <th className="px-4 py-3">Points</th>
                <th className="px-4 py-3">Last visit</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {customers.map((customer) => {
                const visits = loyaltyVisitCount(snapshot, { customerId: customer.id, guestToken: customer.guestToken });
                const earned = Math.floor(visits / threshold);
                const redeemed = loyaltyRedemptionCount(snapshot, { customerId: customer.id, guestToken: customer.guestToken });
                const available = Math.max(0, earned - redeemed);
                const redeemableVisit = available > 0
                  ? snapshot.loyaltyActivity.find(
                      (entry) =>
                        entry.type === 'visit' &&
                        (entry.customerId === customer.id || (Boolean(customer.guestToken) && entry.guestToken === customer.guestToken)) &&
                        !redeemedActivityIds.has(entry.id),
                    )
                  : undefined;

                return (
                  <tr key={customer.id} className="hover:bg-accent/20">
                    <td className="px-4 py-3 font-semibold text-ink">{customer.name}</td>
                    <td className="px-4 py-3 text-muted">{customer.phone || '—'}</td>
                    <td className="px-4 py-3">
                      <span className={cn(
                        'rounded-full px-2 py-1 text-[11px] font-semibold',
                        customer.consentStatus === 'marketing_opt_in' ? 'bg-success/10 text-success' : customer.consentStatus === 'marketing_opt_out' ? 'bg-terracotta/10 text-terracotta' : 'bg-[#eceae3] text-muted',
                      )}>
                        {consentLabel[customer.consentStatus]}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted">{visits}</td>
                    <td className="px-4 py-3">
                      {available > 0 ? (
                        <span className="rounded-full bg-success/10 px-2 py-1 text-[11px] font-semibold text-success">{available} ready</span>
                      ) : (
                        <span className="text-xs text-muted">{threshold - (visits % threshold)} to next</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-ink">{customer.loyaltyPoints}</td>
                    <td className="px-4 py-3 text-muted">{formatDate(customer.lastVisit)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {redeemableVisit && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyId === redeemableVisit.id}
                            onClick={() => void redeemVisit(redeemableVisit.id, customer.name)}
                          >
                            <Gift size={13} /> Redeem
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => { setModalError(null); setEditing(customer); }}><Pencil size={13} /> Edit</Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {anonymousRedeemable.length > 0 && (
        <section className="mt-6 rounded-card border border-line bg-card p-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><Gift size={16} className="text-forestText" /> Anonymous guest rewards ready</h2>
          <p className="mt-1 text-xs text-muted">Guests who did not enter a name still accumulate qualifying visits on their browser token.</p>
          <div className="mt-3 space-y-2">
            {anonymousRedeemable.map((entry) => (
              <div key={entry.guestToken} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface/40 p-3 text-sm">
                <div>
                  <div className="font-mono text-xs font-semibold text-ink">{entry.guestToken}</div>
                  <div className="text-xs text-muted">{entry.visits} visits · {entry.available} reward ready</div>
                </div>
                <Button size="sm" onClick={() => void redeemVisit(entry.activity.id, entry.guestToken)} disabled={busyId === entry.activity.id}>
                  <Gift size={13} /> Redeem reward
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6 rounded-card border border-line bg-card p-5">
        <h2 className="text-base font-semibold text-ink">Loyalty activity &amp; redemption history</h2>
        <p className="mt-1 text-xs text-muted">Validated closed-session visits and staff redemptions.</p>
        {snapshot.loyaltyActivity.length === 0 ? (
          <div className="mt-4"><EmptyState title="No loyalty activity recorded yet" description="Visits are recorded automatically when a table order is closed." /></div>
        ) : (
          <div className="mt-4 divide-y divide-line rounded-xl border border-line">
            {snapshot.loyaltyActivity.slice(0, 20).map((entry) => {
              const customer = entry.customerId ? snapshot.customers.find((c) => c.id === entry.customerId) : null;
              return (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-ink">
                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase', entry.type === 'redemption' ? 'bg-success/10 text-success' : 'bg-accent text-forestText')}>
                        {entry.type}
                      </span>
                      <span>{customer?.name ?? (entry.guestToken || 'Walk-in guest')}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted">
                      {entry.type === 'redemption'
                        ? `Reward redeemed: ${entry.rewardDescription}`
                        : entry.type === 'reward_earned'
                          ? `Reward issued: ${entry.rewardDescription}`
                          : `Visit #${entry.visitsAfter}`}
                      {entry.note ? ` · ${entry.note}` : ''}
                    </div>
                  </div>
                  <div className="text-xs text-muted">{formatDate(entry.createdAt)} · {formatTime(entry.createdAt)}</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogTitle>{editing && snapshot.customers.some((item) => item.id === editing.id) ? 'Edit customer' : 'Add customer'}</DialogTitle>
          <DialogDescription>Marketing consent requires an explicit choice and is never collected during ordering.</DialogDescription>
          {editing && (
            <CustomerForm
              customer={editing}
              busy={busyId === editing.id}
              error={modalError}
              onChange={setEditing}
              onSave={(next) => void save(next)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CustomerForm({
  customer, busy, error, onChange, onSave, onCancel,
}: {
  customer: CustomerRecord;
  busy: boolean;
  error: string | null;
  onChange: (customer: CustomerRecord) => void;
  onSave: (customer: CustomerRecord) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="mt-5 grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(customer);
      }}
    >
      <div>
        <label className="tf-label" htmlFor="customer-name">Name</label>
        <Input id="customer-name" value={customer.name} onChange={(event) => onChange({ ...customer, name: event.target.value })} required />
      </div>
      <div>
        <label className="tf-label" htmlFor="customer-phone">Phone (optional)</label>
        <Input id="customer-phone" value={customer.phone} onChange={(event) => onChange({ ...customer, phone: event.target.value })} placeholder="Not required to order" />
      </div>
      <div>
        <label className="tf-label" htmlFor="customer-consent">Marketing consent</label>
        <select
          id="customer-consent"
          className="tf-input"
          value={customer.consentStatus}
          onChange={(event) => onChange({ ...customer, consentStatus: event.target.value as CustomerRecord['consentStatus'] })}
        >
          <option value="none">No consent</option>
          <option value="marketing_opt_in">Explicitly opted in</option>
          <option value="marketing_opt_out">Explicitly opted out</option>
        </select>
        <p className="mt-1.5 text-xs text-muted">Adding a phone number does not imply consent.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="tf-label" htmlFor="customer-visits">Visits</label>
          <Input id="customer-visits" type="number" min="0" value={customer.visits} onChange={(event) => onChange({ ...customer, visits: Math.max(0, Number(event.target.value)) })} />
        </div>
        <div>
          <label className="tf-label" htmlFor="customer-points">Loyalty points</label>
          <Input id="customer-points" type="number" min="0" value={customer.loyaltyPoints} onChange={(event) => onChange({ ...customer, loyaltyPoints: Math.max(0, Number(event.target.value)) })} />
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>Save customer</Button>
      </div>
    </form>
  );
}
