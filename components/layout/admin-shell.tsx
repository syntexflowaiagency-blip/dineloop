'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageSquareText,
  Palette,
  ReceiptText,
  Settings,
  Utensils,
  Users,
  UserCog,
} from 'lucide-react';
import { NotificationBell } from '@/components/admin/notification-bell';
import { Logo } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { isDemoEntryAllowed } from '@/lib/auth/demo-mode';
import { cn } from '@/lib/utils';
import type { Role } from '@/lib/domain/types';

const nav = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/orders', label: 'Orders', icon: ReceiptText },
  { href: '/admin/tables', label: 'Tables', icon: LayoutGrid },
  { href: '/admin/menu', label: 'Menu', icon: Utensils },
  { href: '/admin/customers', label: 'Customers', icon: Users },
  { href: '/admin/feedback', label: 'Feedback', icon: MessageSquareText },
  { href: '/admin/analytics', label: 'Analytics', icon: ChartNoAxesCombined },
  { href: '/admin/staff', label: 'Staff', icon: UserCog },
  { href: '/admin/settings', label: 'Settings', icon: Settings },
  { href: '/setup', label: 'Café setup', icon: Palette },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { snapshot, role, staff, signOut } = useTableFlow();
  const openRequests = (snapshot?.assistance ?? []).filter((entry) => entry.status !== 'resolved').length;
  const readyOrders = (snapshot?.orders ?? []).filter((entry) => entry.status === 'ready').length;
  const activeOrders = (snapshot?.orders ?? []).filter((entry) => ['new', 'preparing', 'ready', 'served'].includes(entry.status)).length;
  const cashPending = (snapshot?.payments ?? []).filter((entry) => entry.method === 'cash' && entry.status === 'pending').length;
  const attentionCount = openRequests + readyOrders + cashPending;

  return (
    <div className="min-h-screen bg-surface">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-card/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-2 px-4 py-3 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/admin" className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/40" aria-label="DineLoop admin home">
              <Logo variant="mark" theme="auto" size={40} />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-bold tracking-tight text-ink">Admin</span>
                {attentionCount > 0 && (
                  <span
                    aria-label={`${attentionCount} items need attention`}
                    className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1.5 text-[10px] font-bold text-white md:hidden"
                  >
                    {attentionCount}
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-muted">{snapshot?.restaurant.name ?? 'Café setup pending'}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isDemoEntryAllowed({
              NODE_ENV: process.env.NODE_ENV,
              NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
            }) && (
              <span className="hidden rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted lg:inline">
                {snapshot?.adapter === 'supabase' ? 'Supabase connected' : 'Local store'}
              </span>
            )}
            <NotificationBell role={role} />
            <div className="hidden sm:block">
              <RoleBadge role={staff?.role ?? role} />
            </div>
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => void signOut().then(() => { router.replace('/login'); router.refresh(); })}
              className="tf-btn-secondary min-h-9 px-2.5 py-1.5 text-xs sm:px-3"
            >
              <LogOut size={14} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1500px] flex-col md:flex-row">
        <aside className="no-print border-b border-line bg-card md:flex md:w-60 md:shrink-0 md:flex-col md:border-b-0 md:border-r">
          <nav aria-label="Admin navigation" className="flex gap-1 overflow-x-auto px-3 py-2.5 md:sticky md:top-[65px] md:flex-1 md:flex-col md:overflow-visible md:px-3 md:py-5">
            {nav.map((item) => {
              const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              const Icon = item.icon;
              const badgeCount =
                item.href === '/admin' ? attentionCount : item.href === '/admin/orders' ? activeOrders : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
                    active ? 'bg-forest text-white shadow-card' : 'text-muted hover:bg-accent/45 hover:text-ink',
                  )}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon size={17} />
                    {item.label}
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                        active
                          ? 'bg-white/20 text-white'
                          : item.href === '/admin'
                            ? 'bg-terracotta text-white'
                            : 'bg-accent text-forestText',
                      )}
                    >
                      {badgeCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
          {staff && (
            <div className="hidden border-t border-line px-4 py-3 md:block">
              <div className="truncate text-xs font-semibold text-ink">{staff.name}</div>
              <div className="truncate text-[11px] capitalize text-muted">
                {staff.role} · {snapshot?.restaurant.name ?? 'Café setup pending'}
              </div>
            </div>
          )}
        </aside>
        <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span className="rounded-full bg-accent px-3 py-1.5 text-xs font-semibold capitalize text-forestText">
      {role} role
    </span>
  );
}
