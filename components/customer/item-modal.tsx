'use client';

import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Label, Textarea } from '@/components/ui/input';
import { MAX_QUANTITY_PER_ITEM, priceCartLine, DomainError } from '@/lib/domain/rules';
import type { CartLine, CustomizationGroup, MenuItem } from '@/lib/domain/types';
import { cn, formatINR } from '@/lib/utils';

export function ItemModal({
  item,
  groups,
  open,
  onOpenChange,
  onAdd,
  initialLine,
}: {
  item: MenuItem | null;
  groups: CustomizationGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (line: CartLine) => void;
  initialLine?: CartLine | null;
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !item) {
      setSelected({});
      setQuantity(1);
      setNotes('');
      setError(null);
      return;
    }
    if (initialLine) {
      const next: Record<string, string[]> = {};
      for (const option of initialLine.options) {
        next[option.groupId] = [...(next[option.groupId] ?? []), option.optionId];
      }
      setSelected(next);
      setQuantity(initialLine.quantity);
      setNotes(initialLine.notes);
      setError(null);
    } else {
      setSelected({});
      setQuantity(1);
      setNotes('');
      setError(null);
    }
  }, [open, item, initialLine]);

  const itemGroups = useMemo(
    () => (item?.groupIds ?? []).map((id) => groups.find((group) => group.id === id)).filter(Boolean) as CustomizationGroup[],
    [item, groups],
  );

  const draft = useMemo<CartLine | null>(
    () =>
      item
        ? {
            key: `${item.id}|${Object.entries(selected).flatMap(([groupId, ids]) => ids.map((id) => `${groupId}:${id}`)).sort().join(',')}|${notes.trim()}`,
            menuItemId: item.id,
            quantity,
            options: Object.entries(selected).flatMap(([groupId, ids]) => ids.map((optionId) => ({ groupId, optionId }))),
            notes: notes.trim(),
          }
        : null,
    [item, selected, quantity, notes],
  );

  const pricing = useMemo(() => {
    if (!draft || !item) return null;
    try {
      return priceCartLine(draft, [item], groups);
    } catch {
      return null;
    }
  }, [draft, item, groups]);

  const missingRequiredCount = itemGroups.filter(
    (group) => group.required && (selected[group.id]?.length ?? 0) < Math.max(1, group.minSelection),
  ).length;

  function reset() {
    setSelected({});
    setQuantity(1);
    setNotes('');
    setError(null);
  }

  function toggle(group: CustomizationGroup, optionId: string) {
    setError(null);
    setSelected((current) => {
      const existing = current[group.id] ?? [];
      if (group.selectionType === 'single') {
        return { ...current, [group.id]: existing[0] === optionId ? [] : [optionId] };
      }
      if (existing.includes(optionId)) {
        return { ...current, [group.id]: existing.filter((id) => id !== optionId) };
      }
      if (existing.length >= group.maxSelection) return current;
      return { ...current, [group.id]: [...existing, optionId] };
    });
  }

  function add() {
    if (!draft) return;
    try {
      priceCartLine(draft, item ? [item] : [], groups);
      onAdd(draft);
      reset();
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof DomainError ? caught.message : 'Please check your selections.');
    }
  }

  if (!item) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl">
        <div className="flex gap-4 pr-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.imageUrl} alt="" className="h-28 w-28 shrink-0 rounded-xl border border-line object-cover" />
          <div className="min-w-0">
            <DialogTitle>{item.name}</DialogTitle>
            <DialogDescription>{item.description}</DialogDescription>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold text-forestText">{formatINR(item.pricePaise)}</span>
              {item.preparationMinutes && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-forestText">
                  ≈ {item.preparationMinutes} min
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-5">
          {itemGroups.map((group) => {
            const chosen = selected[group.id] ?? [];
            return (
              <div key={group.id} className="rounded-xl border border-line p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-ink">{group.name}</div>
                  <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted">
                    {group.required ? 'Required' : 'Optional'} · {group.selectionType === 'single' ? 'Select one' : `Up to ${group.maxSelection}`}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {group.options.filter((option) => option.active).map((option) => {
                    const active = chosen.includes(option.id);
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => toggle(group, option.id)}
                        aria-pressed={active}
                        className={cn(
                          'flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm',
                          active ? 'border-forest bg-accent/60 text-forestText' : 'border-line bg-card text-ink hover:bg-surface',
                        )}
                      >
                        <span>{option.name}</span>
                        {option.priceModifierPaise > 0 && (
                          <span className="text-xs font-semibold text-muted">+{formatINR(option.priceModifierPaise)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div>
            <Label>Quantity</Label>
            <div className="inline-flex items-center rounded-xl border border-line bg-card">
              <button type="button" className="flex h-11 w-11 items-center justify-center" onClick={() => setQuantity((q) => Math.max(1, q - 1))} aria-label="Decrease quantity">
                <Minus size={16} />
              </button>
              <span className="w-10 text-center text-sm font-semibold">{quantity}</span>
              <button
                type="button"
                className="flex h-11 w-11 items-center justify-center disabled:opacity-30"
                onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY_PER_ITEM, q + 1))}
                disabled={quantity >= MAX_QUANTITY_PER_ITEM}
                aria-label="Increase quantity"
              >
                <Plus size={16} />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-muted">Maximum {MAX_QUANTITY_PER_ITEM} per dish.</p>
          </div>

          <div>
            <Label htmlFor="item-notes">Special instructions</Label>
            <Textarea id="item-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="e.g. no coriander, extra crisp" />
          </div>

          {error && <p className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <div>
            <div className="text-xs text-muted">
              Item total
              {missingRequiredCount > 0 && (
                <span className="ml-2 font-semibold text-[#7a551c]">
                  · {missingRequiredCount} required choice{missingRequiredCount > 1 ? 's' : ''} left
                </span>
              )}
            </div>
            <div className="text-lg font-semibold tabular-nums text-ink">{formatINR(pricing?.lineTotalPaise ?? item.pricePaise * quantity)}</div>
          </div>
          <Button onClick={add}>
            <ShoppingCart size={16} /> {initialLine ? 'Save changes' : 'Add to cart'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
