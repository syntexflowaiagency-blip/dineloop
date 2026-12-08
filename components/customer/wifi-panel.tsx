'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Wifi } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { Button } from '@/components/ui/button';

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface/60 px-3 py-2">
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</div>
        <div className="truncate font-mono text-sm text-ink">{value}</div>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={() => void copy()} aria-label={`Copy ${label}`}>
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

interface WifiDetails {
  enabled: boolean;
  ssid?: string;
  password?: string;
  instructions?: string;
  shortcutUrl?: string;
}

/**
 * Guest Wi-Fi panel. Credentials come from the table-scoped `/api/wifi` endpoint
 * and are never part of the bulk restaurant snapshot. Hidden when the owner has
 * not published Wi-Fi or no valid table was presented.
 */
export function WifiPanel({ className = '' }: { className?: string }) {
  const { snapshot, tableNumber } = useTableFlow();
  const [wifi, setWifi] = useState<WifiDetails | null>(null);

  useEffect(() => {
    if (!snapshot?.restaurant.settings.wifi.enabled) {
      setWifi(null);
      return;
    }
    let cancelled = false;
    void fetch(`/api/wifi?table=${tableNumber}`, { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: WifiDetails | null) => {
        if (!cancelled) setWifi(data?.enabled ? data : null);
      })
      .catch(() => {
        if (!cancelled) setWifi(null);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot?.restaurant.settings.wifi.enabled, tableNumber]);

  if (!snapshot || !wifi?.enabled) return null;

  const shortcutUrl = wifi.shortcutUrl ?? '';
  const shortcutIsLink = /^https?:\/\//i.test(shortcutUrl);

  return (
    <section id="wifi" className={`rounded-card border border-line bg-card p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-forestText">
            <Wifi size={17} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">Guest Wi-Fi</h2>
            <p className="text-xs text-muted">Stay connected while you dine.</p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {wifi.ssid && <CopyValue label="Network" value={wifi.ssid} />}
        {wifi.password && <CopyValue label="Password" value={wifi.password} />}
      </div>

      {wifi.instructions && <p className="mt-3 text-sm text-muted">{wifi.instructions}</p>}

      {shortcutIsLink && (
        <Button asChild variant="secondary" size="sm" className="mt-3">
          <a href={shortcutUrl} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={14} /> Open Wi-Fi shortcut
          </a>
        </Button>
      )}
    </section>
  );
}
