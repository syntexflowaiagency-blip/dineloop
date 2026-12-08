'use client';

import { Moon, Sun } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { cn } from '@/lib/utils';

/** Switches the whole interface between the light palette and the kitchen-style dark view. */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, toggleMode } = useTableFlow();
  const dark = mode === 'dark';
  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-card font-semibold text-muted transition-colors hover:text-ink',
        compact ? 'h-8 w-8' : 'min-h-9 px-3 text-xs',
      )}
    >
      {dark ? <Sun size={14} /> : <Moon size={14} />}
      {!compact && <span>{dark ? 'Light' : 'Dark'}</span>}
    </button>
  );
}
