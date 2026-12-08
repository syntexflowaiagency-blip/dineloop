import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { authorizeMutation } from '@/lib/auth/permissions';
import type { Mutation } from '@/lib/domain/reducer';
import { errorResponse } from '@/lib/server/respond';
import { customerScopeForGuest, customerScopeFromRequest, assertGuestMutationScope, sanitizeSnapshotForViewer } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Single typed mutation endpoint.
 *
 * The actor role is always derived from the verified staff session (guests are
 * pinned to `customer`); any client-supplied `role` or `restaurantId` is
 * discarded. Payment settlement and the payment intent lifecycle are rejected
 * here and only reachable through the verified payment endpoints.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as Mutation | null;
    if (!body || typeof body !== 'object' || typeof body.type !== 'string') {
      return NextResponse.json(
        { error: { code: 'VALIDATION_ERROR', message: 'Invalid mutation payload.' } },
        { status: 400 },
      );
    }

    const session = await getStaffSession(request);
    const authorized = authorizeMutation(
      body as Mutation & { restaurantId?: unknown },
      session ? { role: session.role } : null,
    );

    const adapter = await getAdapter();
    if (!session) {
      const before = await adapter.getSnapshot();
      assertGuestMutationScope(
        authorized as { type: string; orderId?: unknown; sessionId?: unknown },
        before,
        customerScopeFromRequest(request).guestToken,
      );
    }
    const snapshot = await adapter.apply(authorized);

    const viewerScope = session
      ? customerScopeFromRequest(request)
      : {
          ...customerScopeForGuest(
            authorized as { tableNumber?: unknown; tableId?: unknown; orderId?: unknown; guestToken?: unknown },
            snapshot,
          ),
          guestToken:
            customerScopeForGuest(authorized as { guestToken?: unknown }, snapshot).guestToken ||
            customerScopeFromRequest(request).guestToken,
        };

    const responseBody = session ? snapshot : sanitizeSnapshotForViewer(snapshot, viewerScope);
    return NextResponse.json(responseBody, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
