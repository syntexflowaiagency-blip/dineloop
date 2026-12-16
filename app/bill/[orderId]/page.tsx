'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Banknote, CheckCircle2, CircleAlert, CreditCard, Download, ExternalLink, FileText, Loader2, Printer, ReceiptText, RefreshCw, ShieldCheck, Star, XCircle,
} from 'lucide-react';
import { DemoBanner } from '@/components/layout/demo-banner';
import { PoweredByDineLoop } from '@/components/brand/logo';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { LoyaltyCard } from '@/components/customer/loyalty-card';
import { ReviewPrompt } from '@/components/customer/review-prompt';
import { EmptyState, Money, PageSkeleton, StatusBadge } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { useGuestToken } from '@/lib/guest';
import type { PaymentStatus } from '@/lib/domain/types';
import { formatDate, formatINR, formatTime } from '@/lib/utils';

type RazorpaySuccessResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayFailedResponse = {
  error?: { code?: string; description?: string; reason?: string };
};

type RazorpayInstance = {
  open(): void;
  on(event: 'payment.failed', handler: (response: RazorpayFailedResponse) => void): void;
};

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<RazorpayConstructor | null> | null = null;

function loadRazorpayCheckout(): Promise<RazorpayConstructor | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-tableflow-razorpay="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay ?? null), { once: true });
      existing.addEventListener('error', () => { razorpayScriptPromise = null; resolve(null); }, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.tableflowRazorpay = 'true';
    script.onload = () => resolve(window.Razorpay ?? null);
    script.onerror = () => {
      razorpayScriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });
  return razorpayScriptPromise;
}

type SessionBill = {
  sessionId: string;
  orderIds: string[];
  orderNumbers: number[];
  amountPaise: number;
  paidPaise: number;
  totalPaise: number;
  status: string;
  tableId: string;
  latestIntent: { id: string; status: string; gateway: string; amountPaise: number } | null;
};

type InvoicePreview = {
  invoiceNumber: string;
  taxBreakup: Array<{ label: string; rateBps: number; amountPaise: number }>;
};

function BillContent() {
  const params = useParams<{ orderId: string }>();
  const search = useSearchParams();
  const { snapshot, mutate, refresh } = useTableFlow();
  const { pushToast } = useToast();
  const guestToken = useGuestToken();
  const [tipPercent, setTipPercent] = useState(0);
  const [customTip, setCustomTip] = useState('');
  const [busy, setBusy] = useState<'success' | 'failure' | 'intent' | 'razorpay' | 'verifying' | 'cancelling' | 'refresh' | 'bill_request' | 'cash' | null>(null);
  const [intentId, setIntentId] = useState<string | null>(null);
  const [sessionBill, setSessionBill] = useState<SessionBill | null>(null);
  const [invoice, setInvoice] = useState<InvoicePreview | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [payNotice, setPayNotice] = useState<string | null>(null);

  const order = snapshot?.orders.find((entry) => entry.id === params.orderId);

  const loadBill = useCallback(async () => {
    if (!order) return;
    try {
      const headers = guestToken ? { 'x-guest-token': guestToken } : undefined;
      const tableNumber = search.get('table') ?? '';
      const tableToken = search.get('k') ?? '';
      const qrQuery = tableNumber && tableToken
        ? `?table=${encodeURIComponent(tableNumber)}&k=${encodeURIComponent(tableToken)}`
        : '';
      const endpoint = order.sessionId ? `/api/sessions/${order.sessionId}/bill${qrQuery}` : `/api/orders/${order.id}/bill${qrQuery}`;
      const res = await fetch(endpoint, { cache: 'no-store', headers });
      if (res.ok) {
        const data = (await res.json()) as SessionBill;
        setSessionBill(data);
        if (data.latestIntent?.status === 'pending' || data.latestIntent?.status === 'created') {
          setIntentId(data.latestIntent.id);
        }
      }
      const invoiceRes = await fetch(`/api/orders/${order.id}/invoice?format=json${qrQuery ? `&${qrQuery.slice(1)}` : ''}`, { cache: 'no-store', headers });
      if (invoiceRes.ok) {
        const invoiceData = (await invoiceRes.json()) as InvoicePreview;
        setInvoice(invoiceData);
      }
    } catch {
      // snapshot totals remain the fallback
    }
  }, [order, guestToken, search]);

  useEffect(() => { void loadBill(); }, [loadBill]);

  if (!snapshot) {
    return (
      <main className="min-h-screen bg-surface">
        <DemoBanner compact />
        <PageSkeleton cards={3} />
      </main>
    );
  }

  if (!order) {
    return (
      <main className="min-h-screen bg-surface"><DemoBanner compact />
        <div className="mx-auto max-w-2xl p-6"><EmptyState title="Bill not found" /><Button asChild><Link href="/">Back to demo</Link></Button></div>
      </main>
    );
  }

  const table = order.tableId ? snapshot.tables.find((entry) => entry.id === order.tableId) : null;
  const tableQuery = search.get('table') ?? (table ? String(table.tableNumber) : '');
  const tableTokenQuery = search.get('k') ? `&k=${encodeURIComponent(search.get('k')!)}` : '';
  const backSuffix = tableQuery ? `?table=${tableQuery}${tableTokenQuery}` : `?mode=${order.fulfilmentMode ?? 'counter'}`;
  const invoiceQuery = tableQuery && search.get('k')
    ? `?table=${encodeURIComponent(tableQuery)}&k=${encodeURIComponent(search.get('k')!)}`
    : '';
  const sessionOrders = order.sessionId
    ? snapshot.orders.filter((o) => o.sessionId === order.sessionId && o.status !== 'cancelled')
    : [order];
  const unpaidOrders = sessionOrders.filter(
    (o) => o.paymentStatus === 'unpaid' || o.paymentStatus === 'failed' || o.paymentStatus === 'pending' || o.paymentStatus === 'cash_pending',
  );
  const cashPending = sessionOrders.some((o) => o.paymentStatus === 'cash_pending');
  const sessionTotal = unpaidOrders.reduce((sum, o) => sum + o.totalPaise, 0);
  const displayAmount = sessionBill?.amountPaise ?? sessionTotal;
  const parsedCustom = Number(customTip);
  const customPaise = Number.isFinite(parsedCustom) && parsedCustom > 0 ? Math.min(100_000, Math.round(parsedCustom * 100)) : 0;
  const tipPaise = customPaise || Math.round((displayAmount * tipPercent) / 100);
  const billTotal = displayAmount + tipPaise;
  const latestPayment = snapshot.payments
    .filter((payment) =>
      (Boolean(order.sessionId) && payment.sessionId === order.sessionId) ||
      unpaidOrders.some((o) => o.id === payment.orderId) ||
      payment.orderId === order.id,
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const latestIntent = snapshot.paymentIntents
    .filter((intent) =>
      order.sessionId ? intent.sessionId === order.sessionId : intent.orderIds.includes(order.id),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const configuredProvider = snapshot.restaurant.settings.payments.provider;
  const sandboxMode = snapshot.restaurant.settings.payments.mode === 'sandbox';
  const isPendingVerification = latestIntent?.status === 'pending';
  const hasOpenCreatedIntent = latestIntent?.status === 'created';
  const allPaid = displayAmount === 0 && sessionOrders.length > 0 && sessionOrders.every((o) => o.paymentStatus === 'paid');

  const sessionPaymentStatus: PaymentStatus = allPaid
    ? 'paid'
    : cashPending
      ? 'cash_pending'
      : isPendingVerification || unpaidOrders.some((o) => o.paymentStatus === 'pending')
        ? 'pending'
        : unpaidOrders.length > 0 && unpaidOrders.every((o) => o.paymentStatus === 'failed')
          ? 'failed'
          : 'unpaid';

  async function refreshStatus() {
    setBusy('refresh');
    await refresh();
    await loadBill();
    setBusy(null);
  }

  async function cancelOpenIntent(targetId: string, reason = 'Customer cancelled open checkout.') {
    setBusy('cancelling');
    setPayError(null);
    try {
      const res = await fetch('/api/payments/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intentId: targetId, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPayError(data?.error?.message ?? 'Could not release the active payment session.');
      } else {
        setIntentId(null);
        setPayNotice('Previous unsubmitted checkout cleared. You can now choose a tip and pay again.');
      }
    } catch {
      setPayError('Could not reach the payment service.');
    }
    await refresh();
    await loadBill();
    setBusy(null);
  }

  async function openRazorpayModal(
    createdIntentId: string,
    checkoutPayload: {
      orderId: string;
      keyId: string;
      amountPaise: number;
      currency: string;
      name: string;
      description: string;
      image?: string;
      theme?: { color?: string };
    },
  ) {
    const RazorpayCtor = await loadRazorpayCheckout();
    if (!RazorpayCtor) {
      setPayError('Could not load Razorpay Checkout. Check your internet connection and try again.');
      await cancelOpenIntent(createdIntentId, 'Razorpay checkout script failed to load.');
      return;
    }

    setBusy('razorpay');
    let handlerStarted = false;
    let failedInModal = false;

    const rzp = new RazorpayCtor({
      key: checkoutPayload.keyId,
      amount: checkoutPayload.amountPaise,
      currency: checkoutPayload.currency,
      name: checkoutPayload.name,
      description: checkoutPayload.description,
      image: checkoutPayload.image,
      order_id: checkoutPayload.orderId,
      theme: checkoutPayload.theme,
      handler: async (response: RazorpaySuccessResponse) => {
        handlerStarted = true;
        setBusy('verifying');
        try {
          const verifyRes = await fetch('/api/payments/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          });
          const verifyData = await verifyRes.json();
          if (!verifyRes.ok) {
            setPayError(
              verifyData?.error?.message ??
                'Payment verification could not complete yet. Refresh status before retrying.',
            );
          } else if (verifyData.intent?.status === 'pending') {
            setPayNotice('Payment is awaiting confirmation from Razorpay. Do not pay again yet — refresh status shortly.');
          } else if (verifyData.intent?.status === 'failed') {
            setPayError(verifyData.intent.failureReason || 'Payment failed at the gateway. You can retry.');
          } else {
            setPayNotice(`Payment verified. Receipt ${verifyData.intent?.receiptNumber ?? ''}`.trim());
          }
        } catch {
          setPayError('Verification request timed out. Refresh status to check whether the webhook confirmed payment.');
        }
        await refresh();
        await loadBill();
        setBusy(null);
      },
      modal: {
        ondismiss: async () => {
          if (handlerStarted) return;
          try {
            await fetch('/api/payments/cancel', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                intentId: createdIntentId,
                reason: failedInModal ? 'Checkout closed after gateway failure.' : 'Checkout dismissed before payment.',
              }),
            });
          } catch {
            // refresh still reconciles current server state
          }
          if (!failedInModal) {
            setPayNotice('Checkout was dismissed before payment. Your bill is unchanged and you can retry anytime.');
          }
          setIntentId(null);
          await refresh();
          await loadBill();
          setBusy(null);
        },
      },
    });

    rzp.on('payment.failed', (response: RazorpayFailedResponse) => {
      failedInModal = true;
      setPayError(response.error?.description ?? 'Payment failed at Razorpay. Close checkout to retry.');
    });

    try {
      rzp.open();
    } catch {
      setPayError('Could not open Razorpay checkout window.');
      await cancelOpenIntent(createdIntentId, 'Razorpay checkout failed to open.');
    }
  }

  async function payWithRazorpay() {
    if (busy !== null) return;
    setBusy('intent');
    setPayError(null);
    setPayNotice(null);

    if (hasOpenCreatedIntent && latestIntent?.gateway === 'razorpay_sandbox' && latestIntent.checkoutKeyId) {
      await openRazorpayModal(latestIntent.id, {
        orderId: latestIntent.gatewayOrderId,
        keyId: latestIntent.checkoutKeyId,
        amountPaise: latestIntent.amountPaise,
        currency: 'INR',
        name: snapshot!.restaurant.name,
        description: `Table ${table?.label ?? 'order'}`,
        image: snapshot!.restaurant.logoUrl || undefined,
        theme: { color: snapshot!.restaurant.theme.primary },
      });
      return;
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (guestToken) headers['x-guest-token'] = guestToken;
      const targetBody = order!.sessionId ? { sessionId: order!.sessionId, tipPaise } : { orderId: order!.id, tipPaise };
      const res = await fetch('/api/payments/intent', {
        method: 'POST',
        headers,
        body: JSON.stringify(targetBody),
      });
      const data = await res.json();
      if (!res.ok || !data?.checkout?.orderId || !data?.checkout?.keyId) {
        setPayError(data?.error?.message ?? 'Could not start Razorpay sandbox checkout.');
        setBusy(null);
        return;
      }
      const createdIntentId = data.intentId ?? data.intent?.id ?? '';
      setIntentId(createdIntentId);
      await openRazorpayModal(createdIntentId, data.checkout);
    } catch {
      setPayError('Could not reach the payment service.');
      setBusy(null);
    }
  }

  async function simulate(outcome: 'success' | 'failure') {
    setPayError(null);
    setPayNotice(null);
    let targetIntent = intentId ?? (hasOpenCreatedIntent ? latestIntent?.id : null) ?? null;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (guestToken) headers['x-guest-token'] = guestToken;
    if (!targetIntent || latestIntent?.status === 'failed' || latestIntent?.status === 'cancelled') {
      setBusy('intent');
      try {
        const targetBody = order!.sessionId ? { sessionId: order!.sessionId, tipPaise } : { orderId: order!.id, tipPaise };
        const res = await fetch('/api/payments/intent', {
          method: 'POST',
          headers,
          body: JSON.stringify(targetBody),
        });
        const data = await res.json();
        if (!res.ok) { setPayError(data?.error?.message ?? 'Could not create payment intent.'); setBusy(null); return; }
        targetIntent = data.intentId;
        setIntentId(data.intentId);
      } catch {
        setPayError('Could not reach the payment service.'); setBusy(null); return;
      }
    }
    setBusy(outcome);
    try {
      const res = await fetch('/api/payments/simulate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ intentId: targetIntent, outcome }),
      });
      const data = await res.json();
      if (!res.ok) setPayError(data?.error?.message ?? 'Simulation failed.');
      await refresh();
      await loadBill();
    } catch {
      setPayError('Could not reach the payment simulator.');
    }
    setBusy(null);
  }

  async function requestPaperBill() {
    if (!table || !order?.sessionId) return;
    setBusy('bill_request');
    setPayError(null);
    const result = await mutate({
      type: 'REQUEST_BILL',
      role: 'customer',
      sessionId: order.sessionId,
      orderId: order.id,
    });
    setBusy(null);
    if (result.ok) setPayNotice('Bill request sent to the restaurant team. The preview above stays read-only.');
    else setPayError(result.error ?? 'Could not send bill request.');
    await loadBill();
  }

  async function requestCashPayment() {
    setBusy('cash');
    setPayError(null);
    setPayNotice(null);
    const result = await mutate({
      type: 'REQUEST_CASH_PAYMENT',
      role: 'customer',
      ...(order!.sessionId ? { sessionId: order!.sessionId } : { orderId: order!.id }),
    });
    setBusy(null);
    if (result.ok) {
      setPayNotice('Cash payment requested. Please pay at reception; staff will confirm the bill once collected.');
      pushToast({ tone: 'info', title: 'Cash payment requested', description: 'Please pay at reception so staff can confirm.' });
    } else {
      const msg = result.error ?? 'Could not start the cash payment.';
      setPayError(msg);
      pushToast({ tone: 'error', title: 'Cash request failed', description: msg });
    }
    await refresh();
    await loadBill();
  }

  const paidPayment = allPaid
    ? snapshot.payments
        .filter((p) => ((Boolean(order.sessionId) && p.sessionId === order.sessionId) || sessionOrders.some((o) => o.id === p.orderId)) && p.status === 'succeeded')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
    : null;
  const channelLabel = table
    ? `Table ${table.label}`
    : order.fulfilmentMode === 'pickup'
      ? `Pickup ${order.pickupCode || `#${order.orderNumber}`}`
      : `Counter ${order.pickupCode || `#${order.orderNumber}`}`;

  return (
    <main className="min-h-screen bg-surface pb-20">
      <DemoBanner compact />
      <div className="mx-auto max-w-2xl px-4 py-6 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-muted">
              {order.sessionId ? 'Session bill' : 'Order bill'} · {channelLabel} · {unpaidOrders.length} unpaid order{unpaidOrders.length === 1 ? '' : 's'}
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
              {allPaid ? (order.isComplimentary ? 'Complimentary loyalty receipt' : order.sessionId ? 'Table receipt' : 'Order receipt') : order.sessionId ? 'Pay for your table' : 'Pay for your order'}
            </h1>
          </div>
          <StatusBadge status={sessionPaymentStatus} kind="payment" />
        </div>

        {allPaid && (
          <section className="mt-5 rounded-card border border-success/30 bg-success/10 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 text-success" size={20} />
                <div>
                  <h2 className="text-base font-semibold text-ink">Payment confirmed</h2>
                  <p className="mt-0.5 text-sm text-muted">
                    {snapshot.restaurant.name}
                    {snapshot.restaurant.gstin ? ` · GSTIN ${snapshot.restaurant.gstin}` : ''}
                    {paidPayment?.confirmedAt ? ` · ${formatDate(paidPayment.confirmedAt)} at ${formatTime(paidPayment.confirmedAt)}` : ''}
                  </p>
                  {(paidPayment?.receiptNumber || paidPayment?.transactionReference) && (
                    <p className="mt-1 font-mono text-xs font-semibold text-ink">
                      Receipt: {paidPayment.receiptNumber || paidPayment.transactionReference}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button className="no-print" size="sm" variant="secondary" onClick={() => window.print()}>
                  <Printer size={14} /> Print receipt
                </Button>
                <Button className="no-print" size="sm" variant="secondary" asChild>
                  <a href={`/api/orders/${order.id}/invoice${invoiceQuery}`} target="_blank" rel="noreferrer">
                    <FileText size={14} /> PDF invoice
                  </a>
                </Button>
              </div>
            </div>
          </section>
        )}

        {allPaid && (
          <div className="no-print mt-4 grid gap-4">
            <ReviewPrompt orderId={order.id} />
            <LoyaltyCard guestToken={guestToken} />
          </div>
        )}

        <div className="mt-6 rounded-card border border-line bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink"><ReceiptText size={16} /> Itemised bill</h2>
            {invoice && <span className="font-mono text-xs font-semibold text-muted">{invoice.invoiceNumber}</span>}
          </div>
          <div className="mt-4 space-y-4">
            {sessionOrders.map((sessionOrder) => (
              <div key={sessionOrder.id} className={sessionOrder.paymentStatus === 'paid' && !allPaid ? 'opacity-65' : ''}>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
                  <span>Order #{sessionOrder.orderNumber}</span>
                  <StatusBadge status={sessionOrder.paymentStatus} kind="payment" />
                </div>
                <div className="divide-y divide-line rounded-xl border border-line/60">
                  {sessionOrder.items.map((item) => (
                    <div key={item.id} className="flex justify-between gap-4 px-3 py-2.5 text-sm">
                      <div>
                        <div className="font-semibold text-ink">{item.quantity} × {item.name}</div>
                        {item.options.length > 0 && <div className="text-xs text-muted">{item.options.map((option) => option.optionName).join(' · ')}</div>}
                      </div>
                      <Money paise={item.lineTotalPaise} className="font-semibold text-ink" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
            <div className="flex justify-between text-muted"><dt>Orders total</dt><dd><Money paise={sessionOrders.reduce((s, o) => s + o.totalPaise, 0)} /></dd></div>
            {invoice && invoice.taxBreakup.length > 0 && invoice.taxBreakup.map((tax) => (
              <div key={tax.label} className="flex justify-between text-muted">
                <dt>{tax.label} @ {(tax.rateBps / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')}%</dt>
                <dd><Money paise={tax.amountPaise} /></dd>
              </div>
            ))}
            <div className="flex justify-between text-muted"><dt>Already paid</dt><dd><Money paise={sessionBill?.paidPaise ?? sessionOrders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.totalPaise, 0)} /></dd></div>
            <div className="flex justify-between text-muted"><dt>Outstanding</dt><dd><Money paise={displayAmount} /></dd></div>
            {!allPaid && <div className="flex justify-between text-muted"><dt>Tip</dt><dd>{formatINR(tipPaise)}</dd></div>}
            <div className="flex justify-between border-t border-line pt-3 text-lg font-semibold text-ink">
              <dt>{allPaid ? 'Total paid' : 'Total due'}</dt>
              <dd><Money paise={allPaid ? (paidPayment?.amountPaise ?? sessionOrders.reduce((s, o) => s + o.totalPaise, 0)) : billTotal} /></dd>
            </div>
          </dl>
        </div>

        {snapshot.restaurant.settings.tippingEnabled && !allPaid && !isPendingVerification && !hasOpenCreatedIntent && configuredProvider !== 'none' && (
          <div className="no-print mt-4 rounded-card border border-line bg-card p-5">
            <h2 className="text-base font-semibold text-ink">Add a tip <span className="text-xs font-normal text-muted">(optional)</span></h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {[0, 5, 10, 15].map((percent) => (
                <button
                  key={percent}
                  disabled={busy !== null}
                  onClick={() => { setTipPercent(percent); setCustomTip(''); setIntentId(null); }}
                  className={`min-h-10 rounded-xl border px-4 text-sm font-semibold ${tipPercent === percent && !customTip ? 'border-forest bg-forest text-white' : 'border-line bg-card text-ink'}`}
                >
                  {percent === 0 ? 'No tip' : `${percent}%`}
                </button>
              ))}
            </div>
            <div className="mt-3">
              <label className="tf-label" htmlFor="custom-tip">Or enter an amount (₹)</label>
              <input id="custom-tip" type="number" min="0" step="1" disabled={busy !== null} value={customTip} onChange={(event) => { setCustomTip(event.target.value); setTipPercent(0); setIntentId(null); }} className="tf-input max-w-40" placeholder="0" />
            </div>
          </div>
        )}

        {!allPaid && (
          <div className="no-print mt-4 rounded-card border border-amber/40 bg-amber/10 p-5">
            <div className="flex items-start gap-3">
              <CreditCard className="mt-0.5 text-[#8a5d18]" size={19} />
              <div>
                <h2 className="text-base font-semibold text-ink">
                  {configuredProvider === 'none'
                    ? 'Pay at the table or counter'
                    : configuredProvider === 'razorpay_sandbox'
                      ? 'Razorpay sandbox checkout'
                      : sandboxMode
                        ? 'Sandbox payment'
                        : 'Simulated payment'}
                </h2>
                <p className="mt-1 text-sm text-[#7a551c]">
                  {configuredProvider === 'none'
                    ? 'Online payment is not enabled for this restaurant. Request your bill to pay with staff.'
                    : configuredProvider === 'razorpay_sandbox'
                      ? 'DEMO / SANDBOX ONLY — no real payment is processed. Opens Razorpay Test Mode (UPI/card/netbanking). Server-side signature verification and webhooks confirm payment.'
                      : 'DEMO / SANDBOX ONLY — no real payment is processed. Uses the local signed simulator for testing.'}
                </p>
              </div>
            </div>

            {configuredProvider !== 'none' && (
              <div className="mt-3 flex items-center gap-2 text-xs text-[#7a551c]">
                <ShieldCheck size={14} /> Amount is calculated server-side. The browser cannot mark an order paid.
              </div>
            )}

            {payNotice && <p className="mt-3 rounded-xl bg-forest/10 px-3 py-2 text-sm text-forestText">{payNotice}</p>}
            {payError && <p role="alert" className="mt-3 rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{payError}</p>}

            {cashPending ? (
              <div className="mt-4 space-y-3 rounded-xl border border-amber/40 bg-card p-4">
                <div className="text-sm font-semibold text-ink">Cash payment requested</div>
                <p className="text-xs text-muted">
                  Please pay {formatINR(sessionBill?.amountPaise ?? sessionTotal)} at reception. The bill stays open until
                  staff confirm they received the cash — this page will update after confirmation.
                </p>
                <Button variant="secondary" onClick={() => void refreshStatus()} disabled={busy !== null}>
                  <RefreshCw size={15} className={busy === 'refresh' ? 'animate-spin' : ''} /> {busy === 'refresh' ? 'Checking…' : 'Refresh status'}
                </Button>
              </div>
            ) : configuredProvider === 'none' ? (
              <div className="mt-4">
                <Button variant="secondary" onClick={() => void requestPaperBill()} disabled={busy !== null}>
                  <ReceiptText size={15} /> {busy === 'bill_request' ? 'Requesting…' : 'Request bill from staff'}
                </Button>
              </div>
            ) : isPendingVerification ? (
              <div className="mt-4 space-y-3 rounded-xl border border-amber/40 bg-card p-4">
                <div className="text-sm font-semibold text-ink">Payment verification pending</div>
                <p className="text-xs text-muted">
                  A gateway payment is awaiting confirmation. Do not start a second payment yet — refresh status to check for webhook confirmation.
                </p>
                <Button variant="secondary" onClick={() => void refreshStatus()} disabled={busy !== null}>
                  <RefreshCw size={15} className={busy === 'refresh' ? 'animate-spin' : ''} /> {busy === 'refresh' ? 'Checking…' : 'Refresh status'}
                </Button>
              </div>
            ) : hasOpenCreatedIntent && latestIntent ? (
              <div className="mt-4 space-y-3 rounded-xl border border-amber/40 bg-card p-4">
                <div className="text-sm font-semibold text-ink">Unfinished checkout session ({formatINR(latestIntent.amountPaise)})</div>
                <p className="text-xs text-muted">
                  A checkout attempt was started earlier without completing payment. Resume it or cancel to adjust tip and restart.
                </p>
                <div className="flex flex-wrap gap-2">
                  {configuredProvider === 'razorpay_sandbox' ? (
                    <Button onClick={() => void payWithRazorpay()} disabled={busy !== null}>
                      <CreditCard size={15} /> Resume Razorpay ({formatINR(latestIntent.amountPaise)})
                    </Button>
                  ) : (
                    <>
                      <Button onClick={() => void simulate('success')} disabled={busy !== null}>
                        <CheckCircle2 size={15} /> Complete simulation
                      </Button>
                      <Button variant="secondary" onClick={() => void simulate('failure')} disabled={busy !== null}>
                        <CircleAlert size={15} /> Simulate failure
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" onClick={() => void cancelOpenIntent(latestIntent.id)} disabled={busy !== null}>
                    <XCircle size={15} /> {busy === 'cancelling' ? 'Clearing…' : 'Cancel & restart'}
                  </Button>
                </div>
              </div>
            ) : configuredProvider === 'razorpay_sandbox' ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button onClick={() => void payWithRazorpay()} disabled={busy !== null || billTotal < 100}>
                  {busy === 'intent' || busy === 'razorpay' || busy === 'verifying' ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <CreditCard size={16} />
                  )}
                  {busy === 'intent'
                    ? 'Preparing checkout…'
                    : busy === 'razorpay'
                      ? 'Checkout open…'
                      : busy === 'verifying'
                        ? 'Verifying payment…'
                        : latestIntent?.status === 'failed'
                          ? `Retry Razorpay (${formatINR(billTotal)})`
                          : `Pay ${formatINR(billTotal)} with Razorpay`}
                </Button>
                <Button variant="ghost" onClick={() => void refreshStatus()} disabled={busy !== null}>
                  <RefreshCw size={15} className={busy === 'refresh' ? 'animate-spin' : ''} /> Refresh status
                </Button>
              </div>
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <Button onClick={() => void simulate('success')} disabled={busy !== null}>
                  <CheckCircle2 size={16} /> {busy === 'success' || busy === 'intent' ? 'Processing…' : latestIntent?.status === 'failed' ? 'Retry (simulate success)' : 'Simulate success'}
                </Button>
                <Button variant="secondary" onClick={() => void simulate('failure')} disabled={busy !== null}>
                  <CircleAlert size={16} /> {busy === 'failure' ? 'Processing…' : 'Simulate failure'}
                </Button>
              </div>
            )}

            {!cashPending && !isPendingVerification && snapshot.restaurant.settings.payments.cashEnabled && (
              <div className="mt-4 border-t border-line pt-3">
                <Button variant="secondary" onClick={() => void requestCashPayment()} disabled={busy !== null}>
                  <Banknote size={16} /> {busy === 'cash' ? 'Requesting…' : 'Pay cash at reception'}
                </Button>
                <p className="mt-1.5 text-xs text-[#7a551c]">
                  No online payment is taken. Staff confirm the cash at reception before the bill is marked paid.
                </p>
              </div>
            )}
          </div>
        )}

        {(latestIntent || latestPayment) && (
          <div className="mt-4 rounded-card border border-line bg-card p-5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-ink">Payment record</span>
              <StatusBadge status={latestIntent?.status === 'succeeded' || latestPayment?.status === 'succeeded' ? 'paid' : latestIntent?.status === 'failed' || latestPayment?.status === 'failed' ? 'failed' : 'pending'} kind="payment" />
            </div>
            {latestIntent && (
              <div className="mt-2 space-y-1 text-muted">
                <div>Intent: {latestIntent.id}</div>
                <div>Gateway: {latestIntent.gateway} · Status: {latestIntent.status}</div>
                <div>Amount: {formatINR(latestIntent.amountPaise)}</div>
                {latestIntent.status === 'succeeded' && <div>Receipt: {latestIntent.receiptNumber}</div>}
                {latestIntent.failureReason && <div className="text-terracotta">Note: {latestIntent.failureReason}</div>}
              </div>
            )}
            {latestPayment && (
              <div className="mt-2 space-y-1 text-muted">
                <div>Reference: {latestPayment.transactionReference}</div>
                {latestPayment.receiptNumber && <div>Receipt: {latestPayment.receiptNumber}</div>}
                {latestPayment.gatewayReference && <div>Gateway ref: {latestPayment.gatewayReference}</div>}
                {latestPayment.reconciliationState && latestPayment.reconciliationState !== 'not_required' && (
                  <div>Reconciliation: {latestPayment.reconciliationState}</div>
                )}
                <div>Amount: {formatINR(latestPayment.amountPaise)}{latestPayment.tipPaise ? ` · Tip: ${formatINR(latestPayment.tipPaise)}` : ''}</div>
              </div>
            )}
          </div>
        )}

        <div className="no-print mt-6 flex flex-wrap gap-3">
          <Button asChild variant="secondary"><a href={`/api/orders/${order.id}/invoice${invoiceQuery}`} target="_blank" rel="noreferrer"><Download size={15} /> Download PDF invoice</a></Button>
          <Button asChild variant="secondary"><Link href={`/feedback/${order.id}${backSuffix}`}><Star size={15} /> Leave feedback</Link></Button>
          <Button asChild variant="ghost"><Link href={`/orders/${order.id}${backSuffix}`}>Back to tracking</Link></Button>
          <Button asChild variant="ghost"><Link href={`/menu/${snapshot.restaurant.slug}${backSuffix}`}><ExternalLink size={15} /> Order more</Link></Button>
        </div>
      </div>
      <PoweredByDineLoop className="mt-8 pb-4" />
    </main>
  );
}

export default function BillPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface"><PageSkeleton cards={3} /></main>}>
      <BillContent />
    </Suspense>
  );
}
