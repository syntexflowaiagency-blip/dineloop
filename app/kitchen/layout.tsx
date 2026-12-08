'use client';

import { StaffGate } from '@/components/auth/staff-gate';

export default function KitchenLayout({ children }: { children: React.ReactNode }) {
  return <StaffGate allow={['owner', 'manager', 'kitchen']}>{children}</StaffGate>;
}
