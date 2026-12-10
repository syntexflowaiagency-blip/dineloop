'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { cn } from '@/lib/utils';

const LABELS = {
  light: { label: 'Light', next: 'dark' },
  dark: { label: 'Dark', next: 'system' },
  system: { label: 'Auto', next: 'light' },
} as const;

/** Cycles light → dark → system. The choice is remembered per device. */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, toggleMode } = useTableFlow();
  const meta = LABELS[mode];
  const Icon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor;
  const description = `Appearance: ${meta.label}. Switch to ${LABELS[meta.next].label.toLowerCase()}.`;
  return (
    <button
      type="button"
      onClick={toggleMode}
      aria-label={description}
      title={description}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-card font-semibold text-muted transition-colors hover:text-ink',
        compact ? 'h-8 w-8' : 'min-h-9 px-3 text-xs',
      )}
    >
      <Icon size={14} />
      {!compact && <span>{meta.label}</span>}
    </button>
  );
}
