import { NextResponse } from 'next/server';
import { getAdapter } from '@/lib/data';
import { getStaffSession } from '@/lib/auth';
import { orderBill, sessionBill } from '@/lib/domain/rules';
import { buildInvoice } from '@/lib/invoices/invoice';
import { buildInvoicePdf } from '@/lib/invoices/pdf';
import { errorResponse } from '@/lib/server/respond';
import { assertGuestPaymentTargetScope, customerScopeFromRequest } from '@/lib/server/scope';

export const dynamic = 'force-dynamic';

/**
 * Deterministic PDF tax invoice for a standalone order or a whole table
 * session. The line items, totals and tax breakup come from the same
 * server-side bill preview used by the payment flow; the browser cannot supply
 * amounts. `?format=json` is available for tests and integrations.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const adapter = await getAdapter();
    const snapshot = await adapter.getSnapshot();
    const staff = await getStaffSession(request);
    const order = snapshot.orders.find((entry) => entry.id === id);
    if (!order) {
      return NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Order not found.' } },
        { status: 404 },
      );
    }

    if (!staff) {
      assertGuestPaymentTargetScope(
        order.sessionId ? { sessionId: order.sessionId } : { orderId: order.id },
        snapshot,
        customerScopeFromRequest(request).guestToken,
      );
    }

    const bill = order.sessionId ? sessionBill(snapshot, order.sessionId) : orderBill(snapshot, order.id);
    const invoice = buildInvoice(snapshot, bill);
    const format = new URL(request.url).searchParams.get('format');

    if (format === 'json') {
      return NextResponse.json(invoice, { headers: { 'Cache-Control': 'no-store' } });
    }

    const pdf = buildInvoicePdf(invoice);
    const filename = `${invoice.invoiceNumber.replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
