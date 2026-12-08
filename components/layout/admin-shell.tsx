'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  LayoutGrid,
  MessageSquareText,
  Palette,
  ReceiptText,
  Settings,
  Utensils,
  Users,
  UserCog,
} from 'lucide-react';
import { NotificationBell } from '@/components/admin/notification-bell';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { ThemeToggle } from '@/components/layout/theme-toggle';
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
  const { snapshot, role, staff, signOut } = useTableFlow();
  const openRequests = (snapshot?.assistance ?? []).filter((entry) => entry.status !== 'resolved').length;
  const readyOrders = (snapshot?.orders ?? []).filter((entry) => entry.status === 'ready').length;
  const attentionCount = openRequests + readyOrders;

  return (
    <div className="min-h-screen bg-surface">
      <header className="no-print border-b border-line bg-card">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3 md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-forest text-sm font-bold tracking-wider text-white">
              {snapshot?.restaurant.logoUrl ? (
                <img src={snapshot.restaurant.logoUrl} alt={`${snapshot.restaurant.name} logo`} className="h-full w-full object-contain p-1" />
              ) : (snapshot?.restaurant.logoText ?? 'TF').slice(0, 3)}
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-ink">TableFlow Admin</div>
              <div className="text-xs text-muted">{snapshot?.restaurant.name ?? 'Café setup pending'}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted sm:inline">
              Demo · {snapshot?.adapter === 'supabase' ? 'Supabase connected' : 'Local data'}
            </span>
            <NotificationBell role={role} />
            <RoleBadge role={staff?.role ?? role} />
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void signOut().then(() => { window.location.href = '/login'; })}
              className="tf-btn-secondary px-3 py-1.5 text-xs"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1500px] flex-col md:flex-row">
        <aside className="no-print border-b border-line bg-card md:w-60 md:shrink-0 md:border-b-0 md:border-r">
          <nav className="flex gap-1 overflow-x-auto px-3 py-3 md:sticky md:top-0 md:flex-col md:overflow-visible md:px-3 md:py-6">
            {nav.map((item) => {
              const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex min-h-10 shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors',
                    active ? 'bg-forest text-white' : 'text-muted hover:bg-accent/50 hover:text-ink',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon size={18} />
                    {item.label}
                  </span>
                  {item.href === '/admin' && attentionCount > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-bold',
                        active ? 'bg-white/20 text-white' : 'bg-terracotta text-white',
                      )}
                    >
                      {attentionCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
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
