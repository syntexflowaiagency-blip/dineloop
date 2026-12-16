'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ChefHat,
  LayoutDashboard,
  Palette,
  QrCode,
  RotateCcw,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Logo } from '@/components/brand/logo';
import { isDemoResetAllowed } from '@/lib/auth/demo-mode';
import type { Role } from '@/lib/domain/types';
import { formatINR } from '@/lib/utils';

const roles: Array<{
  role: Role;
  title: string;
  description: string;
  href: string;
  icon: typeof QrCode;
  accent: string;
}> = [
  { role: 'customer', title: 'Customer', description: 'Scan, browse, order and track from a table.', href: '/menu/olive-kitchen?table=7', icon: ShoppingBag, accent: 'bg-accent text-forestText' },
  { role: 'manager', title: 'Admin', description: 'Run the restaurant: orders, requests, tables, menu and insights.', href: '/api/auth/demo-login?role=manager&next=/admin', icon: LayoutDashboard, accent: 'bg-forest text-white' },
  { role: 'kitchen', title: 'Kitchen', description: 'Prepare incoming orders on a focused display.', href: '/api/auth/demo-login?role=kitchen&next=/kitchen', icon: ChefHat, accent: 'bg-[#232927] text-[#F5F5F0]' },
];

export function DemoEntryPage() {
  const { snapshot, role, setRole, setTableNumber, tableNumber, mutate, staff } = useTableFlow();
  const { pushToast } = useToast();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const selectedTable = snapshot?.tables.find((table) => table.tableNumber === tableNumber && table.active);
  const menuHref = snapshot
    ? snapshot.restaurant.fulfilmentModes.includes('table')
      ? selectedTable?.qrToken
        ? `/menu/${snapshot.restaurant.slug}?table=${tableNumber}&k=${encodeURIComponent(selectedTable.qrToken)}`
        : null
      : `/menu/${snapshot.restaurant.slug}?mode=${snapshot.restaurant.fulfilmentModes[0] ?? 'counter'}`
    : null;
  const canResetDemo =
    snapshot?.adapter === 'local' &&
    isDemoResetAllowed({ NODE_ENV: process.env.NODE_ENV }, snapshot.adapter);

  return (
    <main className="min-h-screen bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-12">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-5">
          <div className="flex items-center gap-3">
            <Logo variant="mark" theme="auto" size={44} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-tight text-ink">{snapshot?.restaurant.name ?? 'DineLoop'}</span>
                <span className="rounded-md bg-accent px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-forestText">
                  Demo
                </span>
              </div>
              <div className="text-xs text-muted">{snapshot?.restaurant.tagline ?? 'Restaurant table service'}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-line bg-card px-3 py-1.5 text-xs font-semibold text-muted">
              {snapshot?.adapter === 'supabase' ? 'Supabase connected' : 'Local demo store'}
            </span>
            <ThemeToggle compact />
            <Link href="/setup" className="tf-btn-secondary min-h-9 px-3 py-1.5 text-xs"><Palette size={14} /> Venue setup</Link>
          </div>
        </div>

        <section className="mt-10 max-w-3xl animate-slide-up-sm">
          <div className="inline-flex items-center gap-2 rounded-full border border-forest/20 bg-accent/80 px-3 py-1.5 text-xs font-semibold text-forestText">
            <QrCode size={14} /> DineLoop · QR Ordering &amp; Live Floor Operations
          </div>
          <h1 className="mt-4 font-display text-[clamp(2.1rem,5vw,3.4rem)] font-medium leading-[1.08] tracking-tight text-ink">
            One order. Three views. Calm restaurant operations.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted md:text-lg">
            Experience {snapshot?.restaurant.name ?? 'DineLoop'} from a guest table QR code, coordinate prep on the live
            kitchen display, and settle bills or loyalty rewards from Admin.
          </p>
        </section>

        <section className="mt-9 grid gap-4 sm:grid-cols-3">
          {roles.map((item) => {
            const Icon = item.icon;
            const customerUnavailable = item.role === 'customer' && !menuHref;
            const content = (
              <>
                <div className={`mb-5 flex h-12 w-12 items-center justify-center rounded-2xl ${item.accent}`}>
                  <Icon size={21} />
                </div>
                <h2 className="font-display text-xl font-semibold text-ink">{item.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {customerUnavailable ? 'Scan the current QR code on your table to open its menu.' : item.description}
                </p>
                <div className="mt-auto flex items-center gap-1 pt-5 text-sm font-semibold text-forestText">
                  {customerUnavailable ? 'Use table QR code' : <>Open {item.title.toLowerCase()} <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" /></>}
                </div>
              </>
            );
            const className = `flex min-h-[196px] flex-col rounded-card border border-line bg-card p-5 shadow-card ${
              customerUnavailable ? '' : 'group transition-all duration-150 hover:-translate-y-0.5 hover:border-forest/40 hover:shadow-elevated'
            }`;

            return customerUnavailable ? (
              <div key={item.role} className={className}>{content}</div>
            ) : (
              <Link
                key={item.role}
                href={item.role === 'customer' ? menuHref! : item.href}
                onClick={() => { if (item.role === 'customer') setRole('customer'); }}
                className={className}
              >
                {content}
              </Link>
            );
          })}
        </section>

        <section className={`mt-8 grid gap-4 ${canResetDemo ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Start at table</div>
            {staff ? (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  {[4, 7, 9].map((number) => (
                    <button
                      key={number}
                      onClick={() => setTableNumber(number)}
                      className={`min-h-10 rounded-xl border px-4 text-sm font-semibold ${tableNumber === number ? 'border-forest bg-forest text-white' : 'border-line bg-card text-ink'}`}
                    >
                      T{number}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-muted">Customer preview uses the current QR link for T{tableNumber}.</p>
              </>
            ) : (
              <p className="mt-3 text-xs text-muted">Scan the QR code on your table. Table selection is only available from a current QR link.</p>
            )}
          </Card>
          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Live demo data</div>
            <div className="mt-3 space-y-1 text-sm text-ink">
              {staff ? (
                <>
                  <div>{snapshot?.orders.length ?? 0} orders seeded</div>
                  <div>{snapshot?.tables.length ?? 0} tables · {snapshot?.menuItems.length ?? 0} menu items</div>
                  <div className="text-muted">
                    Today&apos;s recorded sales: {formatINR(snapshot?.payments.reduce((sum, payment) => sum + (payment.status === 'succeeded' ? payment.amountPaise : 0), 0) ?? 0)}
                  </div>
                </>
              ) : (
                <>
                  <div>{snapshot?.tables.length ?? 0} tables · {snapshot?.menuItems.length ?? 0} menu items</div>
                  <div className="text-muted">
                    Order and payment totals are only shown to a signed-in staff session.
                  </div>
                </>
              )}
            </div>
          </Card>
          {canResetDemo && (
            <Card className="p-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Demo controls</div>
              <p className="mt-3 text-sm text-muted">Restore all seed data after exploring the workflow.</p>
              {!staff ? (
                <Link href="/login?next=/demo" className="tf-btn-secondary mt-4 inline-flex px-3 py-2 text-xs">
                  Sign in to reset demo data
                </Link>
              ) : confirmReset ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={resetBusy}
                    onClick={async () => {
                      setResetBusy(true);
                      const result = await mutate({ type: 'RESET' });
                      setRole('customer');
                      setTableNumber(7);
                      setResetBusy(false);
                      setConfirmReset(false);
                      if (result.ok) pushToast({ tone: 'success', title: 'Demo data restored', description: 'Seed restaurant state is active again.' });
                      else pushToast({ tone: 'error', title: 'Reset failed', description: result.error ?? 'Could not reset demo data.' });
                    }}
                  >
                    {resetBusy ? 'Resetting…' : 'Confirm reset'}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmReset(false)}>Cancel</Button>
                </div>
              ) : (
                <Button variant="secondary" className="mt-4" onClick={() => setConfirmReset(true)}>
                  <RotateCcw size={16} /> Reset demo data
                </Button>
              )}
            </Card>
          )}
        </section>

        <footer className="mt-12 flex flex-wrap items-center gap-4 border-t border-line pt-6 text-xs text-muted">
          <span className="flex items-center gap-1"><Wallet size={13} /> Sandbox payments only · No real money moves</span>
          <span>·</span>
          <span>No account or phone number required to order</span>
          <span>·</span>
          <span>Current role: {role}</span>
        </footer>
      </div>
    </main>
  );
}
