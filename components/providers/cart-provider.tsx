'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MAX_QUANTITY_PER_ITEM } from '@/lib/domain/rules';
import type { CartLine } from '@/lib/domain/types';

const STORAGE_KEY = 'tf_demo_cart';

interface CartContextValue {
  lines: CartLine[];
  addLine: (line: CartLine) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeLine: (key: string) => void;
  replaceLine: (line: CartLine, previousKey?: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

/** Keeps the stored cart inside the per-dish cap across every customization variant. */
function clampLines(lines: CartLine[]): CartLine[] {
  const used = new Map<string, number>();
  return lines.flatMap((line) => {
    const safeQuantity = Number.isFinite(line.quantity) ? Math.floor(line.quantity) : 0;
    const remaining = MAX_QUANTITY_PER_ITEM - (used.get(line.menuItemId) ?? 0);
    if (safeQuantity < 1 || remaining < 1) return [];
    const quantity = Math.min(safeQuantity, remaining);
    used.set(line.menuItemId, (used.get(line.menuItemId) ?? 0) + quantity);
    return [{ ...line, quantity }];
  });
}

function load(): CartLine[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? clampLines(JSON.parse(raw) as CartLine[]) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);

  useEffect(() => setLines(load()), []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    }
  }, [lines]);

  const addLine = useCallback((line: CartLine) => {
    setLines((current) => {
      const capped = clampLines(current);
      const used = capped
        .filter((entry) => entry.menuItemId === line.menuItemId)
        .reduce((sum, entry) => sum + entry.quantity, 0);
      const room = MAX_QUANTITY_PER_ITEM - used;
      if (room < 1) return capped;
      const existing = capped.find((entry) => entry.key === line.key);
      if (existing) {
        const extra = Math.min(Math.max(0, Math.floor(line.quantity)), room);
        if (extra < 1) return capped;
        return capped.map((entry) =>
          entry.key === line.key ? { ...entry, quantity: entry.quantity + extra } : entry,
        );
      }
      return [...capped, { ...line, quantity: Math.min(Math.max(1, Math.floor(line.quantity)), room) }];
    });
  }, []);

  const updateQuantity = useCallback((key: string, quantity: number) => {
    setLines((current) => {
      const capped = clampLines(current);
      if (quantity < 1) return capped.filter((entry) => entry.key !== key);
      const target = capped.find((entry) => entry.key === key);
      if (!target) return capped;
      const others = capped
        .filter((entry) => entry.menuItemId === target.menuItemId && entry.key !== key)
        .reduce((sum, entry) => sum + entry.quantity, 0);
      const allowed = MAX_QUANTITY_PER_ITEM - others;
      if (allowed < 1) return capped.filter((entry) => entry.key !== key);
      return capped.map((entry) =>
        entry.key === key ? { ...entry, quantity: Math.min(Math.floor(quantity), allowed) } : entry,
      );
    });
  }, []);

  const removeLine = useCallback((key: string) => {
    setLines((current) => current.filter((entry) => entry.key !== key));
  }, []);

  const replaceLine = useCallback((line: CartLine, previousKey?: string) => {
    const matchKey = previousKey || line.key;
    setLines((current) => {
      const capped = clampLines(current);
      const others = capped
        .filter((entry) => entry.menuItemId === line.menuItemId && entry.key !== matchKey)
        .reduce((sum, entry) => sum + entry.quantity, 0);
      const allowed = MAX_QUANTITY_PER_ITEM - others;
      if (allowed < 1) return capped.filter((entry) => entry.key !== matchKey);
      const clampedQty = Math.min(Math.max(1, Math.floor(line.quantity)), allowed);
      const duplicateTarget = matchKey !== line.key && capped.some((entry) => entry.key === line.key);
      if (duplicateTarget) {
        return capped
          .filter((entry) => entry.key !== matchKey)
          .map((entry) =>
            entry.key === line.key
              ? { ...entry, quantity: Math.min(entry.quantity + clampedQty, MAX_QUANTITY_PER_ITEM) }
              : entry,
          );
      }
      return capped.map((entry) =>
        entry.key === matchKey ? { ...line, quantity: clampedQty } : entry,
      );
    });
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const value = useMemo(
    () => ({ lines, addLine, updateQuantity, removeLine, replaceLine, clear }),
    [lines, addLine, updateQuantity, removeLine, replaceLine, clear],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside CartProvider');
  return context;
}
