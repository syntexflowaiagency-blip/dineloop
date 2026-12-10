'use client';

import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { useToast } from '@/components/providers/toast-provider';
import { EmptyState, PageSkeleton, SectionHeading } from '@/components/shared/ui-bits';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { StaffRecord, StaffRole } from '@/lib/domain/types';
import { cn, formatDate, makeId } from '@/lib/utils';

const roles: StaffRole[] = ['owner', 'manager', 'kitchen'];

export default function AdminStaffPage() {
  const { snapshot, mutate, role } = useTableFlow();
  const { pushToast } = useToast();
  const [editing, setEditing] = useState<StaffRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  if (!snapshot) return <PageSkeleton cards={3} />;

  function newStaff() {
    setFormError(null);
    setEditing({
      id: makeId('staff'),
      restaurantId: snapshot!.restaurant.id,
      name: '',
      role: 'manager',
      accountStatus: 'active',
      createdAt: new Date().toISOString(),
    });
  }

  async function save(staff: StaffRecord) {
    if (!staff.name.trim()) return;
    setBusyId(staff.id);
    setFormError(null);
    const result = await mutate({ type: 'UPSERT_STAFF', role, staff });
    setBusyId(null);
    if (result.ok) {
      setEditing(null);
      pushToast({ tone: 'success', title: `Saved ${staff.name}` });
    } else {
      setFormError(result.error ?? 'Could not save staff member.');
    }
  }

  return (
    <div>
      <SectionHeading title="Staff" description="Demo staff records. Role switching in the UI is not authentication.">
        <Button onClick={newStaff}><Plus size={16} /> Add staff</Button>
      </SectionHeading>

      {snapshot.staff.length === 0 ? (
        <EmptyState title="No staff records" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {snapshot.staff.map((member) => (
            <div key={member.id} className="rounded-card border border-line bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-sm font-bold text-forestText">
                    {member.name.split(' ').map((part) => part[0]).join('').slice(0, 2)}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-ink">{member.name}</div>
                    <div className="text-xs capitalize text-muted">{member.role === 'waiter' ? 'Floor staff' : member.role}</div>
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => { setFormError(null); setEditing(member); }}><Pencil size={13} /></Button>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                <span className={cn('rounded-full px-2 py-1 text-[11px] font-semibold', member.accountStatus === 'active' ? 'bg-success/10 text-success' : 'bg-terracotta/10 text-terracotta')}>
                  {member.accountStatus}
                </span>
                <span className="text-xs text-muted">Added {formatDate(member.createdAt)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogTitle>{editing && snapshot.staff.some((item) => item.id === editing.id) ? 'Edit staff member' : 'Add staff member'}</DialogTitle>
          <DialogDescription>Staff records are part of the demo dataset, not login credentials.</DialogDescription>
          {editing && (
            <StaffForm
              member={editing}
              busy={busyId === editing.id}
              error={formError}
              onChange={setEditing}
              onSave={(next) => void save(next)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StaffForm({
  member, busy, error, onChange, onSave, onCancel,
}: {
  member: StaffRecord;
  busy: boolean;
  error: string | null;
  onChange: (member: StaffRecord) => void;
  onSave: (member: StaffRecord) => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="mt-5 grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(member);
      }}
    >
      <div>
        <label className="tf-label" htmlFor="staff-name">Name</label>
        <Input id="staff-name" value={member.name} onChange={(event) => onChange({ ...member, name: event.target.value })} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="tf-label" htmlFor="staff-role">Role</label>
          <select id="staff-role" className="tf-input" value={member.role} onChange={(event) => onChange({ ...member, role: event.target.value as StaffRole })}>
            {roles.map((value) => <option key={value} value={value}>{value}</option>)}
            {member.role === 'waiter' && <option value="waiter">Floor staff (legacy)</option>}
          </select>
        </div>
        <div>
          <label className="tf-label" htmlFor="staff-status">Account status</label>
          <select
            id="staff-status"
            className="tf-input"
            value={member.accountStatus}
            onChange={(event) => onChange({ ...member, accountStatus: event.target.value as 'active' | 'disabled' })}
          >
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-terracotta/10 px-3 py-2 text-sm text-terracotta">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={busy}>Save staff member</Button>
      </div>
    </form>
  );
}
