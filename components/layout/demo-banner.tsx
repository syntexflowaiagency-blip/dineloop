'use client';

import Link from 'next/link';
import { FlaskConical } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { isDemoBannerVisible } from '@/lib/auth/demo-mode';

export function DemoBanner({ compact = false }: { compact?: boolean }) {
  const { snapshot, role, staff } = useTableFlow();
  if (
    !isDemoBannerVisible({
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE,
    })
  ) {
    return null;
  }
  return (
    <div
      className={`no-print flex flex-wrap items-center justify-between gap-2 border-b border-line bg-card/90 px-4 py-2 text-xs text-muted ${compact ? '' : 'md:px-6'}`}
    >
      <span className="flex items-center gap-2">
        <FlaskConical size={14} className="shrink-0 text-terracotta" />
        <span>
          <strong className="font-semibold text-ink">DineLoop</strong> · Demo environment (staff views require session login)
        </span>
      </span>
      <span className="flex items-center gap-3">
        <span className="capitalize">{staff ? `${staff.name} · ${staff.role}` : `${role} view`}</span>
        <span aria-hidden="true">·</span>
        <span>{snapshot?.adapter === 'supabase' ? 'Supabase connected' : 'Local demo data'}</span>
        <ThemeToggle compact />
        <Link href="/demo" className="font-semibold text-forestText underline underline-offset-2 hover:text-forest">
          Switch
        </Link>
      </span>
    </div>
  );
}
