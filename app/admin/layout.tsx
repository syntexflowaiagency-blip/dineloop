'use client';

import { StaffGate } from '@/components/auth/staff-gate';
import { AdminShell } from '@/components/layout/admin-shell';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffGate allow={['owner', 'manager']}>
      <AdminShell>{children}</AdminShell>
    </StaffGate>
  );
}
