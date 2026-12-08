'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Minus, PauseCircle, Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { ItemModal } from '@/components/customer/item-modal';
import { SpecialsStrip } from '@/components/customer/specials-strip';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useCart } from '@/components/providers/cart-provider';
import { EmptyState, Money } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/input';
import { useGuestToken } from '@/lib/guest';
import { calculateTotals, MAX_QUANTITY_PER_ITEM, priceCartLine } from '@/lib/domain/rules';
import type { CartLine, MenuItem } from '@/lib/domain/types';

function CartContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { snapshot, tableNumber, setTableNumber, mutate, error } = useTableFlow();
  const { lines, addLine, updateQuantity, removeLine, replaceLine, clear } = useCart();
  const guestToken = useGuestToken();
  const [editing, setEditing] = useState<{ item: MenuItem; line: CartLine } | null>(null);
  const [orderNotes, setOrderNotes] = useState('');
  const [placing, setPlacing] = useState(false);

  const queryTable = Number(params.get('table'));
  const activeTable = Number.isInteger(queryTable) && queryTable > 0 ? queryTable : tableNumber;

  const priced = useMemo(() => {
    if (!snapshot) return [];
    return lines.flatMap((line) => {
      try {
        return [{ line, pricing: priceCartLine(line, snapshot.menuItems, snapshot.groups) }];
      } catch {
        return [];
      }
    });
  }, [lines, snapshot]);

  const totals = useMemo(() => {
    if (!snapshot) return { subtotalPaise: 0, taxPaise: 0, serviceChargePaise: 0, totalPaise: 0 };
    return calculateTotals(
      priced.map((entry) => ({ menuItemId: entry.line.menuItemId, lineTotalPaise: entry.pricing.lineTotalPaise })),
      snapshot.restaurant,
      snapshot.menuItems,
    );
  }, [priced, snapshot]);

  if (!snapshot) return <main className="min-h-screen bg-surface p-8 text-sm text-muted">Loading cart…</main>;

  const activeTables = snapshot.tables.filter((entry) => entry.active).sort((a, b) => a.tableNumber - b.tableNumber);
  const resolvedTable = activeTables.find((entry) => entry.tableNumber === activeTable);
  const orderingPaused = Boolean(snapshot.restaurant.settings.operations.orderingPaused);
  const pauseMessage =
    snapshot.restaurant.settings.operations.orderingPausedMessage?.trim() ||
    'New orders are temporarily paused by the restaurant. Please check back shortly.';

  async function placeOrder() {
    if (!resolvedTable || orderingPaused) return;
    setPlacing(true);
    const result = await mutate({
      type: 'PLACE_ORDER',
      role: 'customer',
      tableNumber: resolvedTable.tableNumber,
      lines,
      notes: orderNotes.trim(),
      guestToken: guestToken || undefined,
    });
    setPlacing(false);
    if (result.ok && result.snapshot) {
      const order = result.snapshot.orders[0];
      clear();
      setOrderNotes('');
      router.push(`/orders/${order.id}?table=${resolvedTable.tableNumber}&placed=1`);
    }
  }

  return (
    <main className="min-h-screen bg-surface pb-32">
      <DemoBanner compact />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link href={`/menu/${snapshot.restaurant.slug}?table=${activeTable}`} className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card">
            <ArrowLeft size={17} />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-ink">Your cart</h1>
            <p className="text-xs text-muted">Table T{activeTable} · {snapshot.restaurant.name}</p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        {!resolvedTable && (
          <div className="mb-5 rounded-card border border-terracotta/40 bg-terracotta/5 p-4">
            <div className="text-sm font-semibold text-ink">Select your active table before placing the order</div>
            <p className="mt-1 text-xs text-muted">Table T{activeTable} is inactive or unrecognized.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {activeTables.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setTableNumber(entry.tableNumber);
                    router.replace(`/cart?table=${entry.tableNumber}`);
                  }}
                  className="min-h-9 rounded-xl border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-forest/40"
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {orderingPaused && (
          <div className="mb-5 flex items-start gap-3 rounded-card border border-amber/50 bg-amber/15 p-4 text-sm text-[#7a551c]">
            <PauseCircle size={18} className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-ink">Ordering is temporarily paused</div>
              <p className="mt-0.5">{pauseMessage}</p>
            </div>
          </div>
        )}

        {lines.length === 0 ? (
          <EmptyState title="Your cart is empty" description="Add something delicious from the menu.">
            <Button asChild><Link href={`/menu/${snapshot.restaurant.slug}?table=${activeTable}`}>Browse menu</Link></Button>
          </EmptyState>
        ) : (
          <div className="space-y-3">
            {priced.map(({ line, pricing }) => {
              const item = snapshot.menuItems.find((entry) => entry.id === line.menuItemId);
              if (!item) return null;
              return (
                <div key={line.key} className="rounded-card border border-line bg-card p-4">
                  <div className="flex gap-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.imageUrl} alt="" className="h-20 w-20 rounded-xl border border-line object-cover" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-semibold text-ink">{item.name}</h2>
                          {pricing.optionLabels.length > 0 && (
                            <p className="mt-0.5 text-xs text-muted">{pricing.optionLabels.join(' · ')}</p>
                          )}
                          {line.notes && <p className="mt-0.5 text-xs italic text-muted">“{line.notes}”</p>}
                        </div>
                        <Money paise={pricing.lineTotalPaise} className="text-sm font-semibold text-ink" />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-xl border border-line">
                          <button className="flex h-9 w-9 items-center justify-center" onClick={() => updateQuantity(line.key, line.quantity - 1)} aria-label="Decrease quantity">
                            <Minus size={14} />
                          </button>
                          <span className="w-8 text-center text-sm font-semibold">{line.quantity}</span>
                          <button
                            className="flex h-9 w-9 items-center justify-center disabled:opacity-30"
                            onClick={() => updateQuantity(line.key, line.quantity + 1)}
                            disabled={line.quantity >= MAX_QUANTITY_PER_ITEM}
                            aria-label="Increase quantity"
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        {line.quantity >= MAX_QUANTITY_PER_ITEM && (
                          <span className="text-xs font-semibold text-muted">Max {MAX_QUANTITY_PER_ITEM} per item</span>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setEditing({ item, line })}>
                          <Pencil size={14} /> Edit
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => removeLine(line.key)}>
                          <Trash2 size={14} /> Remove
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {lines.length > 0 && (
          <SpecialsStrip
            className="mt-6"
            title="Add something extra"
            onSelect={(item) => setEditing({ item, line: { key: '', menuItemId: item.id, quantity: 1, options: [], notes: '' } })}
            ids={snapshot.restaurant.settings.specials.addOnMenuItemIds}
          />
        )}

        {lines.length > 0 && (
          <div className="mt-6 rounded-card border border-line bg-card p-5">
            <Label htmlFor="order-notes">Kitchen note for this order <span className="font-normal normal-case">(optional)</span></Label>
            <Textarea
              id="order-notes"
              value={orderNotes}
              onChange={(event) => setOrderNotes(event.target.value)}
              placeholder="e.g. Serve starters first, nut allergy, extra napkins"
              maxLength={300}
            />
          </div>
        )}

        {lines.length > 0 && (
          <div className="mt-4 rounded-card border border-line bg-card p-5">
            <h2 className="text-base font-semibold text-ink">Bill summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between text-muted"><dt>Subtotal</dt><dd><Money paise={totals.subtotalPaise} /></dd></div>
              <div className="flex justify-between text-muted"><dt>Tax ({(snapshot.restaurant.settings.taxBps / 100).toFixed(1)}%)</dt><dd><Money paise={totals.taxPaise} /></dd></div>
              {totals.serviceChargePaise > 0 && (
                <div className="flex justify-between text-muted"><dt>Service charge</dt><dd><Money paise={totals.serviceChargePaise} /></dd></div>
              )}
              <div className="flex justify-between border-t border-line pt-3 text-base font-semibold text-ink"><dt>Total</dt><dd><Money paise={totals.totalPaise} /></dd></div>
            </dl>
            {error && <p className="mt-4 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}
          </div>
        )}
      </div>

      {lines.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-4">
            <div>
              <div className="text-xs text-muted">Total</div>
              <div className="text-lg font-semibold text-ink">{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(totals.totalPaise / 100)}</div>
            </div>
            <Button onClick={() => void placeOrder()} disabled={placing || !resolvedTable || orderingPaused}>
              <ShoppingCart size={16} /> {placing ? 'Placing…' : orderingPaused ? 'Ordering paused' : 'Place order'}
            </Button>
          </div>
        </div>
      )}

      <ItemModal
        item={editing?.item ?? null}
        groups={snapshot.groups}
        initialLine={editing?.line.key ? editing.line : undefined}
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
        onAdd={(line) => {
          if (editing?.line.key) replaceLine(line);
          else addLine(line);
          setEditing(null);
        }}
      />
    </main>
  );
}

export default function CartPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface p-8 text-sm text-muted">Loading cart…</main>}>
      <CartContent />
    </Suspense>
  );
}
