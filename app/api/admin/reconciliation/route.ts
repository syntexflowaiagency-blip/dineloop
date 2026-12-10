import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { reconcilePayments } from '@/lib/payments/reconcile';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

/** Owner/manager reconciliation report. Read-only; never mutates payments. */
export async function GET(request: Request) {
  try {
    await requireStaff(request, ['owner', 'manager']);
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    return NextResponse.json(reconcilePayments(snapshot), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
