import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { sessionBill } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';
import { assertGuestPaymentTargetScope, customerScopeFromRequest } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Server-calculated session bill. The browser may display the same numbers, but
 * this endpoint is the authority used before creating a sandbox payment.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const staff = await getStaffSession(request);
    if (!staff) {
      assertGuestPaymentTargetScope({ sessionId: id }, snapshot, customerScopeFromRequest(request).guestToken);
    }
    const session = snapshot.sessions.find((entry) => entry.id === id);
    if (!session) {
      return NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Table session not found.' } },
        { status: 404 },
      );
    }
    const bill = sessionBill(snapshot, id);
    const intents = snapshot.paymentIntents
      .filter((intent) => intent.sessionId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return NextResponse.json(
      {
        ...bill,
        status: session.status,
        tableId: session.tableId,
        latestIntent: intents[0] ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
