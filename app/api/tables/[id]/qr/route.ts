import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getAdapter } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { errorResponse } from '@/lib/server/respond';
import { isLocalhostUrl, publicBaseUrl } from '@/lib/server/public-url';
import { safeQrDark } from '@/lib/qr/brand';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireStaff(request, ['owner', 'manager']);
    const { id } = await context.params;
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const table = snapshot.tables.find((entry) => entry.id === id);
    if (!table) {
      return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Table not found.' } }, { status: 404 });
    }

    const params = new URL(request.url).searchParams;
    const url = new URL(`/menu/${snapshot.restaurant.slug}`, publicBaseUrl(request.url));
    url.searchParams.set('table', String(table.tableNumber));
    const dark = safeQrDark(snapshot.restaurant.theme.primary);
    const format = params.get('format') === 'svg' ? 'svg' : 'png';
    const download = params.get('download') === '1';
    const filename = `table-${table.label}.${format}`;
    const disposition = `${download ? 'attachment' : 'inline'}; filename="${filename}"`;

    if (format === 'svg') {
      const svg = await QRCode.toString(url.toString(), {
        type: 'svg',
        width: 640,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark, light: '#FFFFFF' },
      });
      return new NextResponse(svg, {
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Content-Disposition': disposition,
          'Cache-Control': 'no-store',
          // Expose the resolved destination so the toolkit can warn about localhost.
          'X-Menu-Url': url.toString(),
          'X-Menu-Url-Localhost': isLocalhostUrl(url.toString()) ? '1' : '0',
        },
      });
    }

    const dataUrl = await QRCode.toDataURL(url.toString(), {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark, light: '#FFFFFF' },
    });
    const png = Buffer.from(dataUrl.split(',')[1], 'base64');

    return new NextResponse(png, {
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': disposition,
        'Cache-Control': 'no-store',
        'X-Menu-Url': url.toString(),
        'X-Menu-Url-Localhost': isLocalhostUrl(url.toString()) ? '1' : '0',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
