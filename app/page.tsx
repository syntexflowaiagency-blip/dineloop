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
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

export default function DemoEntryPage() {
  const { snapshot, role, setRole, setTableNumber, tableNumber, mutate, staff } = useTableFlow();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const menuHref = snapshot ? `/menu/${snapshot.restaurant.slug}?table=${tableNumber}` : '/menu/olive-kitchen?table=7';

  return (
    <main className="min-h-screen bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-8 md:px-8 md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-forest text-base font-bold tracking-widest text-white">
              {snapshot?.restaurant.logoUrl ? (
                <img src={snapshot.restaurant.logoUrl} alt={`${snapshot.restaurant.name} logo`} className="h-full w-full object-contain p-1" />
              ) : (snapshot?.restaurant.logoText ?? 'TF').slice(0, 3)}
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight">{snapshot?.restaurant.name ?? 'TableFlow'}</div>
              <div className="text-xs text-muted">{snapshot?.restaurant.tagline ?? 'Restaurant table service'}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-line bg-card px-3 py-2 text-xs font-semibold text-muted">
              Demo environment · {snapshot?.adapter === 'supabase' ? 'Supabase connected' : 'Local demo data'}
            </span>
            <ThemeToggle compact />
            <Link href="/setup" className="tf-btn-secondary px-3 py-2 text-xs"><Palette size={14} /> Café setup</Link>
          </div>
        </div>

        <section className="mt-14 max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-forestText">
            <QrCode size={14} /> Table ordering, connected end to end
          </div>
          <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight text-ink md:text-5xl">
            One order. Three views. One calm operation.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted md:text-lg">
            Explore TableFlow as a guest at {snapshot?.restaurant.name ?? 'the café'}, then watch the same order move through
            kitchen and management. Payments and role switching are simulated for this demo.
          </p>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-3">
          {roles.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.role}
                href={item.role === 'customer' ? menuHref : item.href}
                onClick={() => { if (item.role === 'customer') setRole('customer'); }}
                className="group rounded-card border border-line bg-card p-5 shadow-card transition-colors hover:border-forest/30 hover:bg-card"
              >
                <div className={`mb-5 flex h-11 w-11 items-center justify-center rounded-xl ${item.accent}`}>
                  <Icon size={20} />
                </div>
                <h2 className="text-base font-semibold text-ink">{item.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{item.description}</p>
                <div className="mt-5 flex items-center gap-1 text-sm font-semibold text-forestText">
                  Open {item.title.toLowerCase()} <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            );
          })}
        </section>

        <section className="mt-8 grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Start at table</div>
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
            <p className="mt-3 text-xs text-muted">Customer links will open table T{tableNumber}.</p>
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
          <Card className="p-5">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">Demo controls</div>
            <p className="mt-3 text-sm text-muted">Restore all seed data after exploring the workflow.</p>
            {!staff ? (
              <Link href="/login?next=/" className="tf-btn-secondary mt-4 inline-flex px-3 py-2 text-xs">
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
                    await mutate({ type: 'RESET' });
                    setRole('customer');
                    setTableNumber(7);
                    setResetBusy(false);
                    setConfirmReset(false);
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
