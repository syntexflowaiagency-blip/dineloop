'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { Money } from '@/components/shared/ui-bits';
import { recommendItems } from '@/lib/domain/recommendations';
import { cn } from '@/lib/utils';
import type { MenuItem } from '@/lib/domain/types';

/**
 * Non-blocking recommendation strip. Owner-curated picks come first; the
 * deterministic scorer fills the remaining slots from cart context. It never
 * blocks checkout and never shows an unavailable or already-added item.
 */
export function SpecialsStrip({
  onSelect,
  title = 'You might also like',
  className = '',
  ids,
  cartMenuItemIds,
}: {
  onSelect: (item: MenuItem) => void;
  title?: string;
  className?: string;
  /** Explicit curated override. When present, the scorer is not consulted. */
  ids?: string[];
  /** Cart context so pairings/co-occurrence can rank the remaining slots. */
  cartMenuItemIds?: string[];
}) {
  const { snapshot, mutate } = useTableFlow();
  const recordedRef = useRef('');

  const items = useMemo(() => {
    if (!snapshot) return [];
    if (ids) {
      const seen = new Set<string>();
      return ids
        .filter((id) => {
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        })
        .map((id) => snapshot.menuItems.find((item) => item.id === id))
        .filter((item): item is MenuItem => Boolean(item?.available))
        .slice(0, 4);
    }
    return recommendItems(snapshot, { cartMenuItemIds }).map((entry) => entry.item);
  }, [snapshot, ids, cartMenuItemIds]);

  const signature = items.map((item) => item.id).join(',');
  useEffect(() => {
    if (!signature || recordedRef.current === signature) return;
    recordedRef.current = signature;
    // Best-effort telemetry; the promise result is deliberately ignored so a
    // failed write can never block or delay ordering.
    void mutate({
      type: 'RECORD_RECOMMENDATION_EVENTS',
      role: 'customer',
      menuItemIds: items.map((item) => item.id),
      event: 'impression',
      contextMenuItemIds: cartMenuItemIds,
    });
  }, [signature, items, mutate, cartMenuItemIds]);

  if (items.length === 0) return null;

  return (
    <section className={cn('rounded-card border border-line bg-card p-5', className)}>
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Sparkles size={16} className="text-forestText" /> {title}
      </h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              void mutate({
                type: 'RECORD_RECOMMENDATION_EVENTS',
                role: 'customer',
                menuItemIds: [item.id],
                event: 'accept',
                contextMenuItemIds: cartMenuItemIds,
              });
              onSelect(item);
            }}
            className="flex items-center gap-3 rounded-xl border border-line bg-surface/40 p-2 text-left transition-colors hover:border-forest/30 hover:bg-accent/30"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={item.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-ink">{item.name}</div>
              <Money paise={item.pricePaise} className="text-xs text-muted" />
            </div>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-forest text-white">
              <Plus size={14} />
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
