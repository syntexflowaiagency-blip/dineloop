'use client';

import { useState } from 'react';
import { Bell, Check, Droplets, ReceiptText, Utensils, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { RequestType } from '@/lib/domain/types';

const requests: Array<{ type: RequestType; label: string; icon: typeof Bell }> = [
  { type: 'waiter', label: 'Call staff', icon: UserRound },
  { type: 'water', label: 'Request water', icon: Droplets },
  { type: 'cutlery', label: 'Request cutlery', icon: Utensils },
  { type: 'bill', label: 'Request bill', icon: ReceiptText },
  { type: 'other', label: 'Other request', icon: Bell },
];

export function AssistancePanel({
  open,
  onOpenChange,
  onSubmit,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (type: RequestType, note: string) => Promise<void>;
  busy?: boolean;
}) {
  const [note, setNote] = useState('');
  const [sent, setSent] = useState<RequestType | null>(null);

  async function submit(type: RequestType) {
    await onSubmit(type, note.trim());
    setSent(type);
    setNote('');
    window.setTimeout(() => {
      setSent(null);
      onOpenChange(false);
    }, 1200);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setSent(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogTitle>Request assistance</DialogTitle>
        <DialogDescription>Tell our team what you need at your table.</DialogDescription>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {requests.map((request) => {
            const Icon = request.icon;
            return (
              <Button
                key={request.type}
                variant="secondary"
                className="justify-start"
                disabled={busy}
                onClick={() => void submit(request.type)}
              >
                {sent === request.type ? <Check size={16} /> : <Icon size={16} />}
                {sent === request.type ? 'Sent' : request.label}
              </Button>
            );
          })}
        </div>
        <div className="mt-4">
          <label className="tf-label" htmlFor="assist-note">Optional note</label>
          <Input id="assist-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Anything else?" maxLength={160} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
