import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';

export const dynamic = 'force-dynamic';

/**
 * Liveness/readiness probe used by deployment verification.
 *
 * A healthy response proves the Worker can reach the configured data adapter and
 * read the tenant snapshot. It deliberately exposes no restaurant data, keys or
 * error details.
 */
export async function GET() {
  try {
    const adapter = await getAdapter();
    await adapter.getSnapshot();
    return NextResponse.json(
      {
        ok: true,
        adapter: adapter.name,
        checkedAt: new Date().toISOString(),
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    console.error('[dineloop] health check failed', error);
    return NextResponse.json(
      { ok: false, adapter: 'unknown', checkedAt: new Date().toISOString() },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
