import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { DomainError } from '@/lib/domain/rules';
import { errorResponse } from '@/lib/server/respond';

export const dynamic = 'force-dynamic';

/**
 * Guest Wi-Fi details for a diner who presented a valid, active table.
 * Kept out of the public `/api/state` snapshot so Wi-Fi credentials are never
 * part of a bulk tenant read.
 */
export async function GET(request: Request) {
  try {
    const tableNumber = Number(new URL(request.url).searchParams.get('table'));
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const wifi = snapshot.restaurant.settings.wifi;

    if (!Number.isInteger(tableNumber) || tableNumber <= 0) {
      throw new DomainError('VALIDATION_ERROR', 'A table number is required.', 400);
    }
    const table = snapshot.tables.find((entry) => entry.tableNumber === tableNumber && entry.active);
    if (!table) throw new DomainError('NOT_FOUND', 'Table not found.', 404);
    if (!wifi.enabled) return NextResponse.json({ enabled: false }, { headers: { 'Cache-Control': 'no-store' } });

    return NextResponse.json(
      {
        enabled: true,
        ssid: wifi.ssid,
        password: wifi.password,
        instructions: wifi.instructions,
        shortcutUrl: wifi.shortcutUrl,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
