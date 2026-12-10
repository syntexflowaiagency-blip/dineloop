import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getAdapter } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { errorResponse } from '@/lib/server/respond';
import { configuredBaseUrl, isLocalhostUrl, publicBaseUrl } from '@/lib/server/public-url';
import { safeQrDark } from '@/lib/qr/brand';

export const dynamic = 'force-dynamic';

/**
 * Bulk QR toolkit source. Returns the exact destination URL plus a PNG data URL
 * for every active table, so the owner never has to type or copy a URL by hand.
 */
export async function GET(request: Request) {
  try {
    await requireStaff(request, ['owner', 'manager']);
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const origin = publicBaseUrl(request.url);
    const tables = [...snapshot.tables].sort((a, b) => a.tableNumber - b.tableNumber);
    const dark = safeQrDark(snapshot.restaurant.theme.primary);

    const items = await Promise.all(
      tables.map(async (table) => {
        const url = new URL(`/menu/${snapshot.restaurant.slug}`, origin);
        url.searchParams.set('table', String(table.tableNumber));
        const dataUrl = await QRCode.toDataURL(url.toString(), {
          width: 480,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark, light: '#FFFFFF' },
        });
        return {
          tableId: table.id,
          tableNumber: table.tableNumber,
          label: table.label,
          active: table.active,
          url: url.toString(),
          dataUrl,
          pngUrl: `/api/tables/${table.id}/qr`,
          svgUrl: `/api/tables/${table.id}/qr?format=svg`,
        };
      }),
    );

    return NextResponse.json(
      {
        restaurant: { name: snapshot.restaurant.name, slug: snapshot.restaurant.slug },
        generatedAt: new Date().toISOString(),
        baseUrlSource: configuredBaseUrl() ? 'environment' : 'request',
        localhost: isLocalhostUrl(origin),
        items,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
