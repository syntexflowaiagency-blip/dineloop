import { Badge } from '@/components/ui/badge';
import {
  ORDER_LABELS,
  PAYMENT_LABELS,
  REQUEST_LABELS,
  statusPillClass,
} from '@/lib/domain/rules';
import type { OrderStatus, PaymentStatus, RequestStatus } from '@/lib/domain/types';
import { cn, formatINR } from '@/lib/utils';

export function StatusBadge({
  status,
  kind = 'order',
}: {
  status: OrderStatus | PaymentStatus | RequestStatus;
  kind?: 'order' | 'payment' | 'request';
}) {
  const label =
    kind === 'order'
      ? ORDER_LABELS[status as OrderStatus]
      : kind === 'payment'
        ? PAYMENT_LABELS[status as PaymentStatus]
        : REQUEST_LABELS[status as RequestStatus];
  return <Badge className={statusPillClass(status)}>{label}</Badge>;
}

export function Money({ paise, className }: { paise: number; className?: string }) {
  return <span className={cn('tabular-nums', className)}>{formatINR(paise)}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse-soft rounded-xl bg-line/60', className)} aria-hidden="true" />;
}

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 md:px-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: cards }, (_, index) => (
          <div key={index} className="rounded-card border border-line bg-card p-5 space-y-3">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-10 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-card border border-dashed border-line bg-card/70 p-8 text-center">
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-ink md:text-2xl">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
