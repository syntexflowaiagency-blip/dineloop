'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Copy, Download, Pencil, Plus, Printer, QrCode, ReceiptText, RefreshCw, Trash2 } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, Money, PageSkeleton, SectionHeading } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { deriveTableStatus, sessionBill } from '@/lib/domain/rules';
import type { RestaurantTable } from '@/lib/domain/types';
import { cn, makeId } from '@/lib/utils';

export default function AdminTablesPage() {
  const { snapshot, mutate, role } = useTableFlow();
  const { pushToast } = useToast();
  const [editing, setEditing] = useState<RestaurantTable | null>(null);
  const [qrTable, setQrTable] = useState<RestaurantTable | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<RestaurantTable | null>(null);
  const [forceClose, setForceClose] = useState<{ table: RestaurantTable; sessionId: string; amountPaise: number } | null>(null);
  const [forceReason, setForceReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toolkitOpen, setToolkitOpen] = useState(false);
  const [toolkit, setToolkit] = useState<Array<{ tableId: string; tableNumber: number; label: string; active: boolean; url: string; dataUrl: string; svgUrl?: string }>>([]);
  const [toolkitWarning, setToolkitWarning] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!toolkitOpen) return;
    let cancelled = false;
    void fetch('/api/tables/qr', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setToolkit(data.items ?? []);
        setToolkitWarning(
          data.localhost
            ? 'These links point at localhost and will not open on a guest phone. Set PUBLIC_APP_URL (or NEXT_PUBLIC_APP_URL) to the deployed domain or LAN address, then reload this toolkit.'
            : null,
        );
      })
      .catch(() => { if (!cancelled) setToolkit([]); });
    return () => { cancelled = true; };
  }, [toolkitOpen]);

  const tables = useMemo(
    () => (snapshot?.tables ?? []).slice().sort((a, b) => a.tableNumber - b.tableNumber),
    [snapshot],
  );

  if (!snapshot) return <PageSkeleton cards={4} />;

  function newTable() {
    setModalError(null);
    const max = tables.reduce((value, table) => Math.max(value, table.tableNumber), 0);
    setEditing({
      id: makeId('table'),
      restaurantId: snapshot!.restaurant.id,
      tableNumber: max + 1,
      label: `T${max + 1}`,
      qrCode: `${snapshot!.restaurant.slug}-table-${max + 1}`,
      qrToken: '',
      active: true,
    });
  }

  async function save(table: RestaurantTable) {
    setModalError(null);
    if (!Number.isInteger(table.tableNumber) || table.tableNumber < 1) {
      setModalError('Table number must be a positive integer.');
      return;
    }
    setBusyId(table.id);
    const result = await mutate({ type: 'UPSERT_TABLE', role, table });
    setBusyId(null);
    if (result.ok) {
      setEditing(null);
      pushToast({ tone: 'success', title: `Saved table ${table.label}` });
    } else {
      setModalError(result.error ?? 'Could not save table.');
    }
  }

  async function remove(table: RestaurantTable) {
    setPageError(null);
    setBusyId(table.id);
    const result = await mutate({ type: 'DELETE_TABLE', role, tableId: table.id });
    setBusyId(null);
    setConfirmDelete(null);
    if (result.ok) pushToast({ tone: 'info', title: `Removed table ${table.label}` });
    else setPageError(result.error ?? 'Could not delete table.');
  }

  async function closeSession(table: RestaurantTable, amountPaise = 0, reason?: string) {
    const session = snapshot!.sessions.find((entry) => entry.tableId === table.id && entry.status === 'open');
    if (!session) return;
    if (amountPaise > 0 && !reason) {
      setModalError(null);
      setForceReason('');
      setForceClose({ table, sessionId: session.id, amountPaise });
      return;
    }
    setPageError(null);
    setModalError(null);
    setBusyId(table.id);
    const result = await mutate({
      type: 'CLOSE_SESSION',
      role,
      sessionId: session.id,
      ...(reason ? { forceReason: reason } : {}),
    });
    setBusyId(null);
    if (result.ok) {
      setForceClose(null);
      setForceReason('');
      pushToast({ tone: 'success', title: `Closed session for ${table.label}` });
    } else if (forceClose) {
      setModalError(result.error ?? 'Could not force-close session.');
    } else {
      setPageError(result.error ?? 'Could not close session.');
    }
  }

  async function regenerateToken(table: RestaurantTable) {
    setPageError(null);
    setBusyId(table.id);
    const result = await mutate({ type: 'REGENERATE_TABLE_QR_TOKEN', role, tableId: table.id });
    setBusyId(null);
    if (result.ok) pushToast({ tone: 'success', title: `QR link regenerated for ${table.label}` });
    else setPageError(result.error ?? 'Could not regenerate the QR link.');
  }

  return (
    <div>
      <SectionHeading
        title="Tables"
        description="Create tables, print QR codes and monitor live session bills."
      >
        <Button variant="secondary" onClick={() => setToolkitOpen(true)}><Printer size={16} /> QR toolkit</Button>
        <Button onClick={newTable}><Plus size={16} /> Add table</Button>
      </SectionHeading>

      <div className="mb-4 flex flex-wrap gap-4 rounded-card border border-line bg-card p-4 text-xs text-muted">
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-success" /> Available — no open session</span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-forest" /> Occupied — active orders</span>
        <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-amber" /> Payment pending — served or received, unpaid</span>
      </div>

      {pageError && (
        <p role="alert" className="mb-4 rounded-xl bg-terracotta/10 px-4 py-3 text-sm text-terracotta">
          {pageError}
        </p>
      )}

      {tables.length === 0 ? (
        <EmptyState title="No tables yet" description="Add a table to generate its QR code."><Button onClick={newTable}>Add table</Button></EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {tables.map((table) => {
            const status = deriveTableStatus(table.id, snapshot);
            const session = snapshot.sessions.find((entry) => entry.tableId === table.id && entry.status === 'open');
            const bill = session ? sessionBill(snapshot, session.id) : null;
            const latestSessionOrder = session
              ? snapshot.orders
                  .filter((o) => o.sessionId === session.id && o.status !== 'cancelled')
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
              : null;

            return (
              <div key={table.id} className="rounded-card border border-line bg-card p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-lg font-semibold text-ink">{table.label}</div>
                    <div className="text-xs text-muted">Table {table.tableNumber}</div>
                  </div>
                  <span className={cn(
                    'rounded-full px-2 py-1 text-[11px] font-semibold',
                    status === 'available' ? 'bg-accent text-forestText' : status === 'occupied' ? 'bg-forest text-white' : 'bg-amber/25 text-[#7a551c]',
                  )}>
                    {status.replace('_', ' ')}
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                  <QrCode size={14} /> {table.active ? 'QR active' : 'Inactive'}
                </div>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => setQrTable(table)}><QrCode size={13} /> QR</Button>
                  <Button asChild size="sm" variant="ghost"><Link href={`/menu/${snapshot.restaurant.slug}?table=${table.tableNumber}&k=${encodeURIComponent(table.qrToken)}`}>Preview</Link></Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Regenerate QR token for ${table.label}`}
                    title="Regenerate QR token"
                    disabled={busyId === table.id}
                    onClick={() => void regenerateToken(table)}
                  ><RefreshCw size={13} /></Button>
                  <Button size="sm" variant="ghost" onClick={() => { setModalError(null); setEditing(table); }}><Pencil size={13} /></Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(table)} disabled={busyId === table.id}><Trash2 size={13} /></Button>
                </div>

                {session && bill && (
                  <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
                    <div className="text-muted">
                      Open since {new Date(session.openedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                    </div>
                    <div className="flex justify-between text-ink">
                      <span>Bill total</span>
                      <Money paise={bill.totalPaise} className="font-semibold" />
                    </div>
                    {bill.amountPaise > 0 && (
                      <div className="flex justify-between text-[#7a551c]">
                        <span>Outstanding</span>
                        <Money paise={bill.amountPaise} className="font-semibold" />
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5 pt-1">
                      {latestSessionOrder && (
                        <Button asChild size="sm" variant="ghost" className="w-full justify-start">
                          <Link href={`/bill/${latestSessionOrder.id}?table=${table.tableNumber}&k=${encodeURIComponent(table.qrToken)}`}>
                            <ReceiptText size={13} /> View session bill
                          </Link>
                        </Button>
                      )}
                      <Button size="sm" variant="secondary" className="w-full" onClick={() => void closeSession(table, bill.amountPaise)} disabled={busyId === table.id}>
                        Close session
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogTitle>{editing && tables.some((table) => table.id === editing.id) ? 'Edit table' : 'Add table'}</DialogTitle>
          <DialogDescription>Table numbers must be unique within the restaurant.</DialogDescription>
          {editing && (
            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const number = Number(event.currentTarget.elements.namedItem('number') instanceof HTMLInputElement ? (event.currentTarget.elements.namedItem('number') as HTMLInputElement).value : editing.tableNumber);
                const label = (event.currentTarget.elements.namedItem('label') as HTMLInputElement | null)?.value || `T${number}`;
                void save({ ...editing, tableNumber: number, label, qrCode: `${snapshot.restaurant.slug}-table-${number}` });
              }}
            >
              <div>
                <label className="tf-label" htmlFor="table-number">Table number</label>
                <Input id="table-number" name="number" type="number" min="1" defaultValue={editing.tableNumber} required />
              </div>
              <div>
                <label className="tf-label" htmlFor="table-label">Display label</label>
                <Input id="table-label" name="label" defaultValue={editing.label} placeholder="T1" />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-line p-3">
                <span className="text-sm font-semibold text-ink">Active</span>
                <Switch checked={editing.active} onCheckedChange={(checked) => setEditing({ ...editing, active: checked })} />
              </div>
              {modalError && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{modalError}</p>}
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                <Button type="submit" disabled={busyId === editing.id}>Save table</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirmDelete)} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Remove table {confirmDelete?.label}?</DialogTitle>
          <DialogDescription>
            Tables with an open session cannot be removed until the session is closed.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            {confirmDelete && (
              <Button variant="danger" disabled={busyId === confirmDelete.id} onClick={() => void remove(confirmDelete)}>
                {busyId === confirmDelete.id ? 'Removing…' : 'Remove table'}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(forceClose)} onOpenChange={(open) => !open && setForceClose(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Force-close unpaid table {forceClose?.table.label}?</DialogTitle>
          <DialogDescription>
            This table still has an unpaid balance due. Enter a reason (at least 5 characters) to override and log this event.
          </DialogDescription>
          {forceClose && (
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void closeSession(forceClose.table, forceClose.amountPaise, forceReason.trim());
              }}
            >
              <div className="flex items-center justify-between rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-[#7a551c]">
                <span>Amount due</span>
                <Money paise={forceClose.amountPaise} className="font-semibold" />
              </div>
              <div>
                <label className="tf-label" htmlFor="force-close-reason">Override reason</label>
                <Input
                  id="force-close-reason"
                  value={forceReason}
                  onChange={(event) => setForceReason(event.target.value)}
                  placeholder="e.g. Guest paid at counter / walkout"
                  minLength={5}
                  required
                />
              </div>
              {modalError && <p className="text-xs font-semibold text-terracotta">{modalError}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setForceClose(null)}>Cancel</Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={busyId === forceClose.table.id || forceReason.trim().length < 5}
                >
                  {busyId === forceClose.table.id ? 'Closing…' : 'Force-close session'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={toolkitOpen} onOpenChange={setToolkitOpen}>
        <DialogContent className="tf-print-dialog max-w-4xl">
          <div className="no-print">
            <DialogTitle>QR toolkit</DialogTitle>
            <DialogDescription>
              Print a clean sheet of table QR codes or copy a direct menu link. Always test-scan a printed code before a service.
            </DialogDescription>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => window.print()}><Printer size={14} /> Print sheet</Button>
              <Button size="sm" variant="secondary" onClick={() => {
                const csv = ['Table,Label,URL', ...toolkit.map((item) => `${item.tableNumber},${item.label},${item.url}`)].join('\n');
                const blob = new Blob([csv], { type: 'text/csv' });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = 'tableflow-qr-links.csv';
                anchor.click();
                URL.revokeObjectURL(url);
              }}>
                <Download size={14} /> Export links
              </Button>
            </div>
          </div>

          <div className="tf-print-sheet mt-4">
            {toolkitWarning && (
              <p className="no-print mb-3 rounded-xl border border-terracotta/30 bg-terracotta/10 px-3 py-2 text-xs font-semibold text-terracotta">
                {toolkitWarning}
              </p>
            )}
            <div className="mb-4 hidden print:block">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/dineloop-app-icon.png" alt="DineLoop" width={36} height={36} className="h-9 w-9 rounded-lg" />
                <div>
                  <h2 className="text-lg font-bold text-black">{snapshot.restaurant.name} — Table QR Codes</h2>
                  <p className="text-xs text-neutral-600">Scan to view menu, order and pay at your table. Powered by DineLoop.</p>
                </div>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-4">
              {toolkit.map((item) => (
                <div key={item.tableId} className="break-inside-avoid rounded-xl border border-line bg-card p-3 print:border-neutral-300 print:bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.dataUrl} alt={`QR for table ${item.label}`} className="mx-auto w-full max-w-[180px] rounded-lg border border-line bg-white p-2 print:max-w-[150px]" />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-ink print:text-black">{item.label}</div>
                      <div className="text-[11px] text-muted print:text-neutral-600">
                        {snapshot.restaurant.name} · Table {item.tableNumber}{item.active ? '' : ' · inactive'}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="no-print"
                      aria-label={`Copy link for ${item.label}`}
                      onClick={() => {
                        void navigator.clipboard.writeText(item.url).then(() => {
                          setCopiedId(item.tableId);
                          window.setTimeout(() => setCopiedId(null), 1500);
                        });
                      }}
                    >
                      <Copy size={13} /> {copiedId === item.tableId ? 'Copied' : 'Link'}
                    </Button>
                  </div>
                </div>
              ))}
              {toolkit.length === 0 && <p className="text-sm text-muted">No tables to show.</p>}
            </div>
          </div>

          <p className="no-print mt-4 rounded-xl bg-surface p-3 text-xs text-muted">
            Test scan: open the printed code with a phone camera and confirm it lands on the menu for the correct table before placing it on the table.
          </p>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(qrTable)} onOpenChange={(open) => !open && setQrTable(null)}>
        <DialogContent className="max-w-sm text-center">
          <DialogTitle>QR for {qrTable?.label}</DialogTitle>
          <DialogDescription>Guests scan this to open the menu for this table.</DialogDescription>
          {qrTable && (
            <div className="mt-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/tables/${qrTable.id}/qr`} alt={`QR code for table ${qrTable.label}`} className="mx-auto w-full max-w-[280px] rounded-xl border border-line bg-card p-3" />
              <Button asChild className="mt-4 w-full">
                <Link href={`/api/tables/${qrTable.id}/qr?download=1`} download={`table-${qrTable.label}.png`}>
                  <Download size={16} /> Download PNG
                </Link>
              </Button>
              <Button asChild variant="secondary" className="mt-2 w-full">
                <Link href={`/api/tables/${qrTable.id}/qr?format=svg&download=1`} download={`table-${qrTable.label}.svg`}>
                  <Download size={16} /> Download SVG
                </Link>
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
