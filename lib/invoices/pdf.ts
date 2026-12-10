import type { InvoiceDocument } from './invoice';

interface DrawLine {
  text: string;
  bold?: boolean;
  size?: number;
}

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 50;
const LINE_HEIGHT = 14;
const PAGE_LINES = 48;
const TEXT_WIDTH = 92;

/**
 * Minimal, dependency-free PDF writer. It emits an uncompressed, text-only
 * document using the standard Helvetica fonts, so the output is deterministic
 * and can be asserted byte-for-byte in a unit test. Non-Latin glyphs are
 * transliterated to ASCII rather than embedding a font.
 */
function toAscii(value: string): string {
  return value
    .replace(/₹/g, 'Rs ')
    .replace(/[×✕]/g, 'x')
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E]/g, '?');
}

function escapePdfText(value: string): string {
  return toAscii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

export function formatPaiseForPdf(paise: number): string {
  const amount = (Math.round(paise) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `Rs ${amount}`;
}

function row(left: string, right: string): string {
  const rightText = toAscii(right);
  const leftWidth = Math.max(4, TEXT_WIDTH - rightText.length - 1);
  return `${left.slice(0, leftWidth).padEnd(leftWidth)} ${rightText}`;
}

function invoiceLines(invoice: InvoiceDocument): DrawLine[] {
  const lines: DrawLine[] = [];
  const push = (text = '', bold = false, size = 10) => lines.push({ text, bold, size });

  push(invoice.restaurant.name, true, 16);
  if (invoice.restaurant.address) push(invoice.restaurant.address);
  const contact = [invoice.restaurant.phone, invoice.restaurant.email].filter(Boolean).join(' · ');
  if (contact) push(contact);
  push(invoice.restaurant.gstin ? `GSTIN: ${invoice.restaurant.gstin}` : 'GSTIN: not configured');
  push();
  push('TAX INVOICE', true, 13);
  push(`Invoice No: ${invoice.invoiceNumber}`);
  push(`Invoice Date: ${new Date(invoice.issuedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`);
  push(`Order(s): ${invoice.orderNumbers.map((number) => `#${number}`).join(', ')}`);
  push(`Payment: ${invoice.paymentStatus.toUpperCase()}${invoice.payment.receiptNumber ? ` · Receipt ${invoice.payment.receiptNumber}` : ''}`);
  push();
  push('Qty  Item', true, 9);
  push('------------------------------------------------------------------------------------------------', false, 8);

  let currentOrder: number | null = null;
  for (const line of invoice.lines) {
    if (line.orderNumber !== currentOrder) {
      currentOrder = line.orderNumber;
      push(`Order #${line.orderNumber}`, true, 9);
    }
    const options = line.options.length > 0 ? ` (${line.options.join(', ')})` : '';
    push(row(`  ${line.quantity} x ${line.name}${options}`, formatPaiseForPdf(line.lineTotalPaise)), false, 9);
    if (line.notes) push(`      note: ${line.notes}`, false, 8);
  }

  push();
  push(row('Subtotal', formatPaiseForPdf(invoice.subtotalPaise)));
  if (invoice.serviceChargePaise > 0) {
    push(row('Service charge', formatPaiseForPdf(invoice.serviceChargePaise)));
  }
  for (const tax of invoice.taxBreakup) {
    const rate = (tax.rateBps / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    push(row(`${tax.label} @ ${rate}%`, formatPaiseForPdf(tax.amountPaise)));
  }
  if (invoice.taxPaise > 0 && invoice.taxBreakup.length === 0) {
    push(row('Tax', formatPaiseForPdf(invoice.taxPaise)));
  }
  if (invoice.discountPaise > 0) {
    push(row('Discount', `- ${formatPaiseForPdf(invoice.discountPaise)}`));
  }
  push(row('Total', formatPaiseForPdf(invoice.totalPaise)), true, 11);
  if (invoice.paidPaise > 0) push(row('Paid', formatPaiseForPdf(invoice.paidPaise)));
  push(row(invoice.paymentStatus === 'paid' ? 'Balance due' : 'Amount due', formatPaiseForPdf(invoice.amountPaise)), true, 11);
  push();
  push(invoice.payment.method ? `Payment method: ${invoice.payment.method}` : 'Payment method: not recorded', false, 8);
  push('This is a computer-generated invoice. Totals are derived from server-side bill data.', false, 8);
  if (invoice.restaurant.gstin) push('Tax breakup follows the GST configuration stored for this restaurant.', false, 8);

  return lines;
}

function paginate(lines: DrawLine[]): DrawLine[][] {
  const pages: DrawLine[][] = [];
  let page: DrawLine[] = [];
  for (const line of lines) {
    if (page.length >= PAGE_LINES) {
      pages.push(page);
      page = [];
    }
    page.push(line);
  }
  if (page.length > 0) pages.push(page);
  return pages;
}

function contentStream(lines: DrawLine[]): string {
  let y = PAGE_HEIGHT - MARGIN;
  const commands: string[] = [];
  for (const line of lines) {
    const size = line.size ?? 10;
    commands.push(
      `BT /${line.bold ? 'F2' : 'F1'} ${size} Tf ${MARGIN} ${y} Td (${escapePdfText(line.text)}) Tj ET`,
    );
    y -= Math.max(LINE_HEIGHT, size + 4);
  }
  return commands.join('\n');
}

export function buildInvoicePdf(invoice: InvoiceDocument): Buffer {
  const sourcePages = paginate(invoiceLines(invoice));
  const pages = sourcePages.length > 0 ? sourcePages : [[]];

  const objects: string[] = [];
  const addObject = (body: string) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  const catalogId = addObject('<< /Type /Catalog /Pages 2 0 R >>');
  // Reserve object 2 for the page tree; the ids are filled in after pages exist.
  addObject('');
  const fontRegularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds: number[] = [];
  for (let index = 0; index < pages.length; index += 1) {
    const pageLines = [...pages[index], { text: `Page ${index + 1} of ${pages.length}`, size: 8 }];
    const stream = contentStream(pageLines);
    const contentId = addObject(
      `<< /Length ${Buffer.byteLength(stream, 'binary')} >>\nstream\n${stream}\nendstream`,
    );
    const pageId = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
        `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  if (catalogId !== 1) {
    throw new Error('Unexpected PDF catalog object id.');
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let index = 0; index < objects.length; index += 1) {
    const objectNumber = index + 1;
    offsets[objectNumber] = Buffer.byteLength(pdf, 'binary');
    pdf += `${objectNumber} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'binary');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let index = 1; index <= objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'binary');
}
