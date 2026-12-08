import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { customerScopeFromRequest, sanitizeSnapshotForViewer } from '@/lib/server/scope';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

/**
 * Guest reads are scoped to the table they presented and their own guest token.
 * Only a verified staff session receives the full tenant snapshot.
 */
export async function GET(request: Request) {
  try {
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const session = await getStaffSession(request);
    const body = session ? snapshot : sanitizeSnapshotForViewer(snapshot, customerScopeFromRequest(request));
    return NextResponse.json(body, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
