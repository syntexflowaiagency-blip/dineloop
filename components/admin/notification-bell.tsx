'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, CircleAlert, Inbox } from 'lucide-react';
import { useTableFlow } from '@/components/providers/snapshot-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { notificationHref } from '@/lib/domain/operations';
import type { NotificationPriority, Role } from '@/lib/domain/types';
import { cn, formatTime } from '@/lib/utils';

const priorityClass: Record<NotificationPriority, string> = {
  low: 'border-line bg-surface text-muted',
  normal: 'border-line bg-card text-ink',
  high: 'border-amber/50 bg-amber/10 text-[#7a551c]',
  urgent: 'border-terracotta/40 bg-terracotta/10 text-terracotta',
};

/**
 * Shared notification centre. Each staff surface shows only the events routed
 * to its role, with unread counts and mark-as-read. Read state is per role.
 */
export function NotificationBell({ role, tone = 'light' }: { role: Role; tone?: 'light' | 'dark' }) {
  const { snapshot, mutate } = useTableFlow();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const notifications = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.notifications
      .filter((notification) => notification.roles.includes(role))
      .slice(0, 40);
  }, [snapshot, role]);

  const unread = notifications.filter((notification) => !notification.readBy.includes(role));

  async function markRead(notificationId?: string) {
    setBusy(true);
    await mutate({ type: 'MARK_NOTIFICATION_READ', role, notificationId: notificationId ?? null });
    setBusy(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Notifications${unread.length ? `, ${unread.length} unread` : ''}`}
        className={cn(
          'relative inline-flex h-11 w-11 items-center justify-center rounded-xl border',
          tone === 'dark'
            ? 'border-white/15 text-kitchen-secondary hover:text-kitchen-text'
            : 'border-line bg-card text-muted hover:text-ink',
        )}
      >
        <Bell size={17} />
        {unread.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-bold text-white">
            {unread.length > 9 ? '9+' : unread.length}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div>
              <DialogTitle className="flex items-center gap-2"><Inbox size={18} /> Notifications</DialogTitle>
              <DialogDescription>
                {unread.length === 0 ? 'You are all caught up.' : `${unread.length} unread for the ${role} view.`}
              </DialogDescription>
            </div>
            {unread.length > 0 && (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => void markRead()}>
                <CheckCheck size={14} /> Mark all read
              </Button>
            )}
          </div>

          <div className="mt-4 max-h-[60vh] space-y-2 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
                No notifications yet. New orders, payments, feedback and requests will appear here.
              </div>
            ) : (
              notifications.map((notification) => {
                const isUnread = !notification.readBy.includes(role);
                return (
                  <Link
                    key={notification.id}
                    href={notificationHref(notification)}
                    onClick={() => {
                      if (isUnread) void markRead(notification.id);
                      setOpen(false);
                    }}
                    className={cn(
                      'block rounded-xl border p-3 transition-colors hover:border-forest/30',
                      priorityClass[notification.priority],
                      !isUnread && 'opacity-60',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          {notification.priority === 'urgent' && <CircleAlert size={14} />}
                          {notification.title}
                        </div>
                        <p className="mt-0.5 text-xs opacity-90">{notification.body}</p>
                      </div>
                      {isUnread && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-forest" />}
                    </div>
                    <div className="mt-1.5 text-[11px] opacity-70">
                      {formatTime(notification.createdAt)} · {notification.event.replace(/_/g, ' ')}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
