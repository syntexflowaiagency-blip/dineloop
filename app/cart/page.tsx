'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Minus, PauseCircle, Pencil, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { PoweredByDineLoop } from '@/components/brand/logo';
import { ItemModal } from '@/components/customer/item-modal';
import { SpecialsStrip } from '@/components/customer/specials-strip';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useCart } from '@/components/providers/cart-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, Money, PageSkeleton } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Label, Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useGuestToken } from '@/lib/guest';
import { calculateTotals, FULFILMENT_LABELS, MAX_QUANTITY_PER_ITEM, priceCartLine } from '@/lib/domain/rules';
import type { CartLine, FulfilmentMode, MenuItem } from '@/lib/domain/types';

function validatePickupTime(rawLocal: string): { ok: true; iso: string } | { ok: false; error: string } {
  if (!rawLocal) return { ok: false, error: 'Choose a pickup date and time or switch to ASAP.' };
  const parsed = new Date(rawLocal);
  if (!Number.isFinite(parsed.getTime()) || parsed.getTime() < Date.now() - 5 * 60_000) {
    return { ok: false, error: 'Pickup time must be in the future.' };
  }
  return { ok: true, iso: parsed.toISOString() };
}

function CartContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { snapshot, tableNumber, setTableNumber, mutate, error } = useTableFlow();
  const { lines, addLine, updateQuantity, removeLine, replaceLine, clear } = useCart();
  const { pushToast } = useToast();
  const guestToken = useGuestToken();
  const [editing, setEditing] = useState<{ item: MenuItem; line: CartLine } | null>(null);
  const [orderNotes, setOrderNotes] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupTiming, setPickupTiming] = useState<'asap' | 'scheduled'>('asap');
  const [pickupAtLocal, setPickupAtLocal] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  const rawTableParam = params.get('table');
  const queryTable = Number(rawTableParam);
  const activeTable = Number.isInteger(queryTable) && queryTable > 0 ? queryTable : tableNumber;
  const rawModeParam = params.get('mode') as FulfilmentMode | null;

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

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-surface">
        <DemoBanner compact />
        <PageSkeleton cards={2} />
      </main>
    );
  }

  const activeTables = snapshot.tables.filter((entry) => entry.active).sort((a, b) => a.tableNumber - b.tableNumber);
  const enabledModes = snapshot.restaurant.fulfilmentModes;
  const activeMode: FulfilmentMode =
    rawModeParam && enabledModes.includes(rawModeParam)
      ? rawModeParam
      : rawTableParam && enabledModes.includes('table')
        ? 'table'
        : enabledModes[0] ?? 'table';
  const resolvedTable = activeTables.find((entry) => entry.tableNumber === activeTable);
  const menuBackHref =
    activeMode === 'table'
      ? `/menu/${snapshot.restaurant.slug}?table=${activeTable}&mode=table${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}`
      : `/menu/${snapshot.restaurant.slug}?mode=${activeMode}`;
  const orderingPaused = Boolean(snapshot.restaurant.settings.operations.orderingPaused);
  const pauseMessage =
    snapshot.restaurant.settings.operations.orderingPausedMessage?.trim() ||
    'New orders are temporarily paused by the restaurant. Please check back shortly.';
  const canPlaceOrder =
    !placing &&
    !orderingPaused &&
    (activeMode !== 'table' || Boolean(resolvedTable));

  async function placeOrder() {
    if (orderingPaused) return;
    setFormError(null);
    if (activeMode === 'table' && !resolvedTable) return;
    if (activeMode === 'pickup' && !customerName.trim()) {
      setFormError('Please enter your name for pickup or preorder.');
      return;
    }

    let pickupAt: string | null = null;
    if (activeMode === 'pickup' && pickupTiming === 'scheduled') {
      const checked = validatePickupTime(pickupAtLocal);
      if (!checked.ok) {
        setFormError(checked.error);
        return;
      }
      pickupAt = checked.iso;
    }

    setPlacing(true);
    const result = await mutate({
      type: 'PLACE_ORDER',
      role: 'customer',
      fulfilmentMode: activeMode,
      tableNumber: activeMode === 'table' ? resolvedTable!.tableNumber : null,
      tableToken: activeMode === 'table' ? params.get('k') ?? undefined : undefined,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      pickupAt,
      lines,
      notes: orderNotes.trim(),
      guestToken: guestToken || undefined,
    });
    setPlacing(false);
    if (result.ok && result.snapshot) {
      const order = result.snapshot.orders[0];
      clear();
      setOrderNotes('');
      pushToast({ tone: 'success', title: `Order #${order.orderNumber} sent to kitchen`, description: 'Tracking updates will appear live.' });
      const targetQuery =
        activeMode === 'table' && resolvedTable
          ? `?table=${resolvedTable.tableNumber}${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}&placed=1`
          : `?mode=${activeMode}&placed=1`;
      router.push(`/orders/${order.id}${targetQuery}`);
    } else if (!result.ok) {
      setFormError(result.error ?? 'Could not place order.');
      pushToast({ tone: 'error', title: 'Could not place order', description: result.error ?? 'Please try again.' });
    }
  }

  return (
    <main className="min-h-screen bg-surface pb-32">
      <DemoBanner compact />
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link href={menuBackHref} className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card">
            <ArrowLeft size={17} />
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-ink">Your cart</h1>
            <p className="text-xs text-muted">
              {activeMode === 'table' ? `Table T${activeTable}` : FULFILMENT_LABELS[activeMode]} · {snapshot.restaurant.name}
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        {enabledModes.length > 1 && (
          <div className="mb-5 rounded-card border border-line bg-card p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Order type</div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {enabledModes.map((modeOption) => (
                <button
                  key={modeOption}
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    const url = modeOption === 'table' ? `/cart?table=${activeTable}&mode=table${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}` : `/cart?mode=${modeOption}`;
                    router.replace(url, { scroll: false });
                  }}
                  className={cn(
                    'min-h-10 rounded-xl border px-3.5 text-xs font-semibold transition-colors',
                    activeMode === modeOption ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink hover:border-forest/40',
                  )}
                >
                  {FULFILMENT_LABELS[modeOption]}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeMode === 'table' && !resolvedTable && (
          <div className="mb-5 rounded-card border border-terracotta/40 bg-terracotta/5 p-4">
            <div className="text-sm font-semibold text-ink">
              {activeTables.length > 0 ? 'Select your active table before placing the order' : 'Verify your table before placing the order'}
            </div>
            <p className="mt-1 text-xs text-muted">
              {activeTables.length > 0
                ? `Table T${activeTable} is unavailable. Choose one of the verified active tables below.`
                : `We couldn't verify Table T${activeTable}. Scan the current QR code at your table. If the problem continues, ask staff to check that the table is active and its QR code is current.`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {activeTables.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setTableNumber(entry.tableNumber);
                    router.replace(`/cart?table=${entry.tableNumber}&mode=table${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}`);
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
            <Button asChild><Link href={menuBackHref}>Browse menu</Link></Button>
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
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            removeLine(line.key);
                            pushToast({ tone: 'info', title: `Removed ${item.name} from cart` });
                          }}
                        >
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
            cartMenuItemIds={lines.map((line) => line.menuItemId)}
          />
        )}

        {lines.length > 0 && activeMode !== 'table' && (
          <div className="mt-6 space-y-4 rounded-card border border-line bg-card p-5">
            <div className="text-sm font-semibold text-ink">
              {activeMode === 'pickup' ? 'Pickup & preorder details' : 'Counter pickup details'}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="guest-name">
                  Your name {activeMode === 'pickup' ? '' : <span className="font-normal normal-case">(optional)</span>}
                </Label>
                <input
                  id="guest-name"
                  className="tf-input"
                  value={customerName}
                  onChange={(event) => { setCustomerName(event.target.value); setFormError(null); }}
                  placeholder={activeMode === 'pickup' ? 'Name for pickup order' : 'Name for counter callout'}
                  maxLength={80}
                />
              </div>
              {activeMode === 'pickup' && (
                <div>
                  <Label htmlFor="guest-phone">Phone <span className="font-normal normal-case">(optional)</span></Label>
                  <input
                    id="guest-phone"
                    className="tf-input"
                    value={customerPhone}
                    onChange={(event) => { setCustomerPhone(event.target.value); setFormError(null); }}
                    placeholder="+91 98..."
                    maxLength={24}
                  />
                </div>
              )}
            </div>
            {activeMode === 'pickup' && (
              <div>
                <div className="tf-label">When would you like to pick it up?</div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => { setPickupTiming('asap'); setFormError(null); }}
                    className={cn(
                      'min-h-10 rounded-xl border px-3.5 text-xs font-semibold',
                      pickupTiming === 'asap' ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink',
                    )}
                  >
                    ASAP (standard prep)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setPickupTiming('scheduled'); setFormError(null); }}
                    className={cn(
                      'min-h-10 rounded-xl border px-3.5 text-xs font-semibold',
                      pickupTiming === 'scheduled' ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink',
                    )}
                  >
                    Schedule pickup / Preorder
                  </button>
                </div>
                {pickupTiming === 'scheduled' && (
                  <div className="mt-3 max-w-xs">
                    <Label htmlFor="pickup-datetime">Pickup date &amp; time</Label>
                    <input
                      id="pickup-datetime"
                      type="datetime-local"
                      className="tf-input"
                      value={pickupAtLocal}
                      onChange={(event) => { setPickupAtLocal(event.target.value); setFormError(null); }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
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
            {(formError || error) && (
              <p role="alert" className="mt-4 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
                {formError ?? error}
              </p>
            )}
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
            <Button onClick={() => void placeOrder()} disabled={!canPlaceOrder}>
              <ShoppingCart size={16} /> {placing ? 'Placing…' : orderingPaused ? 'Ordering paused' : activeMode === 'pickup' && pickupTiming === 'scheduled' ? 'Place preorder' : 'Place order'}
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
          if (editing?.line.key) {
            replaceLine(line, editing.line.key);
            pushToast({ tone: 'success', title: `Updated ${editing.item.name}` });
          } else {
            addLine(line);
            if (editing?.item) pushToast({ tone: 'success', title: `Added ${editing.item.name} to cart` });
          }
          setEditing(null);
        }}
      />
      <PoweredByDineLoop className="mt-8 pb-4" />
    </main>
  );
}

export default function CartPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface"><PageSkeleton cards={2} /></main>}>
      <CartContent />
    </Suspense>
  );
}
