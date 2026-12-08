import { Badge } from '@/components/ui/badge';
import {
  ORDER_LABELS,
  PAYMENT_LABELS,
  REQUEST_LABELS,
  statusPillClass,
} from '@/lib/domain/rules';
import type { OrderStatus, PaymentStatus, RequestStatus } from '@/lib/domain/types';
import { formatINR } from '@/lib/utils';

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
  return <span className={className}>{formatINR(paise)}</span>;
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
    <div className="rounded-card border border-dashed border-line bg-card/60 p-8 text-center">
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
        <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
