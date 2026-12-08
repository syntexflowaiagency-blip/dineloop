'use client';

import { StaffGate } from '@/components/auth/staff-gate';

export default function SetupLayout({ children }: { children: React.ReactNode }) {
  return <StaffGate allow={['owner', 'manager']}>{children}</StaffGate>;
}
