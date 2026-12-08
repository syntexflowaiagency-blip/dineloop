import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { getAdapter } from '@/lib/data';
import { requireStaff } from '@/lib/auth';
import { errorResponse } from '@/lib/server/respond';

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

    const url = new URL(`/menu/${snapshot.restaurant.slug}`, request.url);
    url.searchParams.set('table', String(table.tableNumber));
    const dataUrl = await QRCode.toDataURL(url.toString(), {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: snapshot.restaurant.theme.primary, light: '#FFFFFF' },
    });
    const png = Buffer.from(dataUrl.split(',')[1], 'base64');
    const download = new URL(request.url).searchParams.get('download') === '1';

    return new NextResponse(png, {
      headers: {
        'Content-Type': 'image/png',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="table-${table.label}.png"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
