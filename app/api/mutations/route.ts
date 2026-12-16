import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { isDemoResetAllowed } from '@/lib/auth/demo-mode';
import { authorizeMutation } from '@/lib/auth/permissions';
import type { Mutation } from '@/lib/domain/reducer';
import { DomainError } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';
import { customerScopeForGuest, customerScopeFromRequest, assertGuestMutationScope, sanitizeSnapshotForViewer } from '@/lib/server/scope';
import { matchesQrToken } from '@/lib/domain/qr-token';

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
    if (authorized.type === 'RESET' && !isDemoResetAllowed(process.env, adapter.name)) {
      throw new DomainError(
        'FORBIDDEN_DEMO_ACTION',
        'Demo reset is disabled in production and when using Supabase.',
        403,
      );
    }
    let before: Awaited<ReturnType<typeof adapter.getSnapshot>> | null = null;
    if (!session) {
      before = await adapter.getSnapshot();
      assertGuestMutationScope(
        authorized as { type: string; orderId?: unknown; sessionId?: unknown },
        before,
        customerScopeFromRequest(request).guestToken,
      );
    }
    if (authorized.type === 'PLACE_ORDER' && !before) before = await adapter.getSnapshot();
    let mutation = authorized;
    if (
      authorized.type === 'PLACE_ORDER' &&
      process.env.TF_DEMO_AUTH === 'on' &&
      typeof authorized.tableNumber === 'number' &&
      !authorized.tableToken
    ) {
      const table = before?.tables.find((entry) => entry.tableNumber === authorized.tableNumber);
      if (table) mutation = { ...authorized, tableToken: table.qrToken };
    }
    if (
      authorized.type === 'PLACE_ORDER' &&
      typeof authorized.tableNumber === 'number' &&
      typeof authorized.tableToken === 'string'
    ) {
      const table = before?.tables.find((entry) => entry.tableNumber === authorized.tableNumber);
      if (table && !matchesQrToken(table.qrToken, authorized.tableToken) && process.env.TF_DEMO_AUTH === 'on') {
        mutation = { ...authorized, tableToken: table.qrToken };
      }
    }
    const snapshot = await adapter.apply(mutation);

    const viewerScope = session
      ? customerScopeFromRequest(request)
      : {
          ...customerScopeForGuest(
            mutation as { tableNumber?: unknown; tableId?: unknown; orderId?: unknown; guestToken?: unknown; tableToken?: unknown },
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
