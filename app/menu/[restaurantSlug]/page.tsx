'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bell, Clock3, Gift, PauseCircle, Plus, Search, ShoppingBag, Sparkles, Utensils, Wifi, X } from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { PoweredByDineLoop } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useCart } from '@/components/providers/cart-provider';
import { useToast } from '@/components/providers/toast-provider';
import { AssistancePanel } from '@/components/customer/assistance-panel';
import { ItemModal } from '@/components/customer/item-modal';
import { LoyaltyCard } from '@/components/customer/loyalty-card';
import { ServedNotification } from '@/components/customer/served-notification';
import { ReadyNotification } from '@/components/customer/ready-notification';
import { SpecialsStrip } from '@/components/customer/specials-strip';
import { WifiPanel } from '@/components/customer/wifi-panel';
import { EmptyState, Money, PageSkeleton } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { useGuestToken } from '@/lib/guest';
import { FULFILMENT_LABELS, priceCartLine } from '@/lib/domain/rules';
import type { CartLine, FulfilmentMode, MenuItem, RequestType } from '@/lib/domain/types';
import { cn, formatINR } from '@/lib/utils';

function MenuContent() {
  const params = useSearchParams();
  const router = useRouter();
  const { snapshot, tableNumber, setTableNumber, mutate } = useTableFlow();
  const { lines, addLine } = useCart();
  const { pushToast } = useToast();
  const guestToken = useGuestToken();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selected, setSelected] = useState<MenuItem | null>(null);
  const [assistanceOpen, setAssistanceOpen] = useState(false);
  const [assistanceSent, setAssistanceSent] = useState(false);
  const [assistanceError, setAssistanceError] = useState<string | null>(null);
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const rawTableParam = params.get('table');
  const queryTable = rawTableParam ? Number(rawTableParam) : 0;
  const queryItem = params.get('item');

  useEffect(() => {
    if (Number.isInteger(queryTable) && queryTable > 0) setTableNumber(queryTable);
  }, [queryTable, setTableNumber]);

  useEffect(() => {
    if (!snapshot || !queryItem) return;
    const item = snapshot.menuItems.find((entry) => entry.id === queryItem);
    if (item) setSelected(item);
  }, [queryItem, snapshot]);

  const categories = useMemo(() => {
    if (!snapshot) return ['All'];
    return ['All', ...snapshot.categories.filter((entry) => entry.active).sort((a, b) => a.sortOrder - b.sortOrder).map((entry) => entry.name)];
  }, [snapshot]);

  const visibleItems = useMemo(() => {
    if (!snapshot) return [];
    const activeCategory = snapshot.categories.find((entry) => entry.name === category);
    const term = search.trim().toLowerCase();
    return snapshot.menuItems
      .filter((item) => item.available)
      .filter((item) => !activeCategory || item.categoryId === activeCategory.id)
      .filter((item) => !term || item.name.toLowerCase().includes(term) || item.description.toLowerCase().includes(term))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [snapshot, category, search]);

  const featured = useMemo(() => visibleItems.filter((item) => item.featured).slice(0, 3), [visibleItems]);

  const todaySpecial = useMemo(() => {
    if (!snapshot) return null;
    const special = snapshot.restaurant.settings.specials;
    if (!special.todaySpecialMenuItemId) return null;
    const item = snapshot.menuItems.find((entry) => entry.id === special.todaySpecialMenuItemId);
    return item?.available ? { item, label: special.todaySpecialLabel || "Today's special" } : null;
  }, [snapshot]);

  const cartSummary = useMemo(() => {
    if (!snapshot) return { count: 0, total: 0 };
    return lines.reduce(
      (acc, line) => {
        try {
          const pricing = priceCartLine(line, snapshot.menuItems, snapshot.groups);
          acc.count += line.quantity;
          acc.total += pricing.lineTotalPaise;
        } catch {
          // Stale cart lines are ignored in the summary.
        }
        return acc;
      },
      { count: 0, total: 0 },
    );
  }, [lines, snapshot]);

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-surface">
        <DemoBanner compact />
        <PageSkeleton cards={4} />
      </main>
    );
  }

  const activeTables = snapshot.tables.filter((entry) => entry.active).sort((a, b) => a.tableNumber - b.tableNumber);
  const enabledModes = snapshot.restaurant.fulfilmentModes;
  const rawModeParam = params.get('mode') as FulfilmentMode | null;
  const activeMode: FulfilmentMode =
    rawModeParam && enabledModes.includes(rawModeParam)
      ? rawModeParam
      : rawTableParam && enabledModes.includes('table')
        ? 'table'
        : enabledModes[0] ?? 'table';
  const table = activeTables.find((entry) => entry.tableNumber === tableNumber);
  // A table is only required and trusted when in `table` fulfilment mode.
  const needsTableSelection = activeMode === 'table' && (!table || !rawTableParam);
  const orderingPaused = Boolean(snapshot.restaurant.settings.operations.orderingPaused);
  const pauseMessage =
    snapshot.restaurant.settings.operations.orderingPausedMessage?.trim() ||
    'New orders are temporarily paused by the restaurant. Please ask staff or check back shortly.';
  const modeQuery =
    activeMode === 'table'
      ? `table=${table?.tableNumber ?? tableNumber}&mode=table`
      : `mode=${activeMode}`;
  const cartHref = `/cart?${modeQuery}${activeMode === 'table' && params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}`;
  const scopedOrders = snapshot.orders.filter((order) => {
    if (order.status === 'cancelled') return false;
    if (activeMode === 'table' && table) return order.tableId === table.id;
    return order.tableId === null;
  });
  const latestOrder =
    [...scopedOrders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  const readyOrder =
    [...scopedOrders]
      .filter((order) => order.status === 'ready')
      .sort((a, b) => (b.readyAt ?? b.createdAt).localeCompare(a.readyAt ?? a.createdAt))[0] ?? null;
  const servedOrder =
    [...scopedOrders]
      .filter((order) => order.status === 'served')
      .sort((a, b) => (b.servedAt ?? b.createdAt).localeCompare(a.servedAt ?? a.createdAt))[0] ?? null;

  async function requestAssistance(type: RequestType, note: string) {
    if (!table) {
      setAssistanceError('Please select your table first before requesting assistance.');
      setTablePickerOpen(true);
      return;
    }
    setBusy(true);
    setAssistanceError(null);
    const currentLatestOrder = [...snapshot!.orders]
      .filter((order) => order.tableId === table.id && order.status !== 'cancelled')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const result = await mutate({
      type: 'CREATE_ASSISTANCE',
      role: 'customer',
      tableId: table.id,
      orderId: currentLatestOrder?.id ?? null,
      requestType: type,
      note,
    });
    setBusy(false);
    if (result.ok) {
      setAssistanceSent(true);
      pushToast({ tone: 'success', title: 'Assistance request sent', description: 'Our floor team has been alerted.' });
    } else {
      const msg = result.error ?? 'Could not send request.';
      setAssistanceError(msg);
      pushToast({ tone: 'error', title: 'Request failed', description: msg });
    }
  }

  function renderCard(item: MenuItem, compact = false) {
    return (
      <div
        key={item.id}
        role="button"
        tabIndex={0}
        onClick={() => setSelected(item)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setSelected(item);
          }
        }}
        className={cn(
          'group flex w-full cursor-pointer overflow-hidden rounded-card border border-line bg-card text-left shadow-card transition-all hover:-translate-y-0.5 hover:border-forest/40 hover:shadow-lg',
          compact ? 'flex-col' : 'flex-col sm:flex-row',
        )}
      >
        <div className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={item.imageUrl}
            alt={item.name}
            loading="lazy"
            className={cn('object-cover transition-transform duration-300 group-hover:scale-[1.03]', compact ? 'h-36 w-full' : 'h-40 w-full sm:h-auto sm:w-44')}
          />
          {item.featured && (
            <span className="absolute left-3 top-3 rounded-full bg-amber/90 px-2 py-0.5 text-[10px] font-bold uppercase text-[#4a3210] shadow">
              Popular
            </span>
          )}
          {item.preparationMinutes && (
            <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-semibold text-white backdrop-blur">
              <Clock3 size={12} /> {item.preparationMinutes} min
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col justify-between gap-3 p-4">
          <div>
            <h3 className="text-base font-semibold text-ink">{item.name}</h3>
            <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{item.description || 'Freshly prepared for your table.'}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Money paise={item.pricePaise} className="text-base font-semibold text-forestText" />
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-forestText">
                <span className="h-1.5 w-1.5 rounded-full bg-success" /> Available
              </span>
            </div>
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); setSelected(item); }}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-forest px-3 text-xs font-semibold text-white transition-colors hover:bg-forestDark"
              aria-label={`Add ${item.name}`}
            >
              <Plus size={14} /> Add
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-surface pb-28">
      <DemoBanner compact />
      <header className="border-b border-line bg-card">
        <div className="mx-auto max-w-5xl px-4 py-5 md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-line bg-card text-xs font-bold text-forestText">
                {snapshot.restaurant.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={snapshot.restaurant.logoUrl} alt={`${snapshot.restaurant.name} logo`} className="h-full w-full object-contain p-1" />
                ) : <span aria-hidden="true">{(snapshot.restaurant.logoText || 'CAFE').slice(0, 4)}</span>}
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-ink">{snapshot.restaurant.name}</h1>
                <p className="text-xs text-muted">{snapshot.restaurant.tagline}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {enabledModes.length > 1 && (
                <div className="flex rounded-full border border-line bg-surface p-0.5 text-xs font-semibold">
                  {enabledModes.map((modeOption) => (
                    <button
                      key={modeOption}
                      type="button"
                      onClick={() => {
                        const nextUrl =
                          modeOption === 'table'
                            ? `/menu/${snapshot.restaurant.slug}?table=${table?.tableNumber ?? tableNumber}&mode=table${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}`
                            : `/menu/${snapshot.restaurant.slug}?mode=${modeOption}`;
                        router.replace(nextUrl, { scroll: false });
                      }}
                      className={cn(
                        'rounded-full px-2.5 py-1 transition-colors',
                        activeMode === modeOption ? 'bg-forest text-white' : 'text-muted hover:text-ink',
                      )}
                    >
                      {modeOption === 'table' ? 'Table' : modeOption === 'counter' ? 'Counter' : 'Pickup'}
                    </button>
                  ))}
                </div>
              )}
              {activeMode === 'table' ? (
                <button
                  type="button"
                  onClick={() => setTablePickerOpen((value) => !value)}
                  className={cn(
                    'rounded-full border px-3 py-2 text-xs font-semibold transition-colors',
                    table ? 'border-line bg-surface text-forestText hover:border-forest/40' : 'border-terracotta/40 bg-terracotta/10 text-terracotta',
                  )}
                >
                  {table ? `Table ${table.label} · Change` : 'Select table'}
                </button>
              ) : (
                <span className="rounded-full border border-line bg-surface px-3 py-2 text-xs font-semibold text-forestText">
                  {FULFILMENT_LABELS[activeMode]}
                </span>
              )}
              {snapshot.restaurant.settings.wifi.enabled && (
                <a
                  href="#wifi"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-card px-3 text-xs font-semibold text-ink hover:bg-accent/40"
                >
                  <Wifi size={13} className="text-forestText" /> Wi-Fi
                </a>
              )}
              {snapshot.restaurant.settings.loyalty.enabled && (
                <a
                  href="#rewards"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-card px-3 text-xs font-semibold text-ink hover:bg-accent/40"
                >
                  <Gift size={13} className="text-forestText" /> Rewards
                </a>
              )}
              {latestOrder && (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/orders/${latestOrder.id}?${modeQuery}`}>Track order</Link>
                </Button>
              )}
              {activeMode === 'table' && (
                <Button variant="secondary" size="icon" aria-label="Request assistance" onClick={() => setAssistanceOpen(true)}>
                  <Bell size={17} />
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6 md:px-6">
        {readyOrder && (
          <ReadyNotification key={readyOrder.id} order={readyOrder} className="mb-5" compact />
        )}
        {servedOrder && (
          <ServedNotification key={servedOrder.id} order={servedOrder} className="mb-5" compact />
        )}

        {(needsTableSelection || tablePickerOpen) && (
          <section className="mb-5 rounded-card border border-forest/30 bg-card p-4 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  {!table ? 'Choose your table before ordering' : 'Confirm your table'}
                </h2>
                <p className="text-xs text-muted">
                  {!table
                    ? activeTables.length > 0
                      ? `Table T${tableNumber} is unavailable. Tap one of the verified active tables below.`
                      : `We couldn't verify Table T${tableNumber}. Scan the current QR code at your table. If the problem continues, ask staff to check that the table is active and its QR code is current.`
                    : 'Scanning the QR code at your table fills this in automatically, or tap your table number below.'}
                </p>
              </div>
              {table && (
                <Button size="sm" variant="ghost" onClick={() => setTablePickerOpen(false)}>Done</Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {activeTables.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    setTableNumber(entry.tableNumber);
                    setTablePickerOpen(false);
                    router.replace(`/menu/${snapshot.restaurant.slug}?table=${entry.tableNumber}${params.get('k') ? `&k=${encodeURIComponent(params.get('k')!)}` : ''}`, { scroll: false });
                  }}
                  className={cn(
                    'min-h-10 rounded-xl border px-3.5 text-sm font-semibold transition-colors',
                    entry.tableNumber === tableNumber ? 'border-forest bg-forest text-white' : 'border-line bg-surface text-ink hover:border-forest/40',
                  )}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </section>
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

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" size={17} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search dishes, ingredients, drinks..."
            className="tf-input h-12 pl-10 pr-10"
            aria-label="Search menu"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {categories.map((entry) => (
            <button
              key={entry}
              onClick={() => setCategory(entry)}
              className={cn(
                'min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold',
                category === entry ? 'border-forest bg-forest text-white' : 'border-line bg-card text-muted hover:text-ink',
              )}
            >
              {entry}
            </button>
          ))}
        </div>

        {assistanceSent && (
          <div className="mt-4 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">
            Request sent. The restaurant team has been notified.
          </div>
        )}
        {assistanceError && (
          <div role="alert" className="mt-4 rounded-xl border border-terracotta/30 bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
            {assistanceError}
          </div>
        )}

        {featured.length > 0 && category === 'All' && !search && (
          <section className="mt-8">
            <h2 className="mb-3 text-lg font-semibold text-ink">Featured today</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {featured.map((item) => renderCard(item, true))}
            </div>
          </section>
        )}

        {todaySpecial && category === 'All' && !search && (
          <section className="mt-8 overflow-hidden rounded-card border border-amber/40 bg-amber/10">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={todaySpecial.item.imageUrl} alt="" className="h-24 w-full rounded-xl border border-amber/30 object-cover sm:w-32" />
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber/25 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-[#7a551c]">
                  <Sparkles size={12} /> {todaySpecial.label}
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">{todaySpecial.item.name}</h2>
                <p className="mt-0.5 text-sm text-[#7a551c]">{todaySpecial.item.description}</p>
              </div>
              <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                <Money paise={todaySpecial.item.pricePaise} className="text-lg font-semibold text-ink" />
                <Button variant="amber" size="sm" onClick={() => setSelected(todaySpecial.item)}>
                  <Plus size={14} /> Add
                </Button>
              </div>
            </div>
          </section>
        )}

        {!search && category === 'All' && (
          <SpecialsStrip className="mt-8" title="Popular add-ons and picks" onSelect={setSelected} />
        )}

        <section className="mt-8">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted">
            <Utensils size={15} /> {category === 'All' ? 'Full menu' : category}
            <span className="font-normal">({visibleItems.length})</span>
          </div>
          {visibleItems.length === 0 ? (
            <EmptyState title="No items found" description="Try another search or category." />
          ) : (
            <div className="grid gap-4">
              {visibleItems.map((item) => renderCard(item))}
            </div>
          )}
        </section>

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <WifiPanel />
          <LoyaltyCard guestToken={guestToken} />
        </div>

        <div className="mt-8 rounded-card border border-line bg-card p-5 text-sm text-muted">
          <strong className="text-ink">No account needed.</strong> Order from your table, track it live, and request help whenever you need it.
        </div>
        <PoweredByDineLoop className="mt-8 pb-2" />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="text-xs text-muted">{cartSummary.count} items in cart</div>
            <div className="text-sm font-semibold text-ink">{formatINR(cartSummary.total)}</div>
          </div>
          <Button asChild variant="secondary">
            <Link href={cartHref}>View cart</Link>
          </Button>
        </div>
      </div>

      <div className="pointer-events-none fixed bottom-6 right-6 z-30 hidden md:block">
        <Link href={cartHref} className="tf-btn-primary pointer-events-auto shadow-lg">
          <ShoppingBag size={16} /> View cart · {cartSummary.count} items
        </Link>
      </div>

      <ItemModal
        item={selected}
        groups={snapshot.groups}
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        onAdd={(line: CartLine) => {
          addLine(line);
          if (selected) {
            pushToast({
              tone: 'success',
              title: `Added ${line.quantity} × ${selected.name}`,
              description: 'In your cart and ready to order.',
            });
          }
        }}
      />
      <AssistancePanel open={assistanceOpen} onOpenChange={setAssistanceOpen} onSubmit={requestAssistance} busy={busy} />
    </main>
  );
}

export default function MenuPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface"><PageSkeleton cards={4} /></main>}>
      <MenuContent />
    </Suspense>
  );
}
