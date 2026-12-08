import { NextResponse } from 'next/server';
import { demoAuthEnabled, getStaffSession } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Describes the current staff session. Never returns credentials or restaurant secrets. */
export async function GET(request: Request) {
  const session = await getStaffSession(request);
  const demoMode = await demoAuthEnabled();
  return NextResponse.json(
    {
      authenticated: Boolean(session),
      session: session
        ? {
            name: session.name,
            role: session.role,
            restaurantId: session.restaurantId,
            expiresAt: session.expiresAt,
          }
        : null,
      demoMode,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
