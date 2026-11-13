'use client';
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  Clock,
  FileText,
  MailOpen,
  Pill,
  ShieldCheck,
  SkipForward,
  Stethoscope,
  Syringe,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { NotificationCategory, NotificationDto } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { relativeTime } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { useOccurrenceAction } from '../health/bits';

type Filter = 'all' | 'unread' | 'archived';
type Page = { items: NotificationDto[]; unread: number; nextBefore: string | null };

const ICON: Partial<Record<NotificationCategory, typeof Bell>> = {
  medication: Pill,
  appointment: Stethoscope,
  vaccination: Syringe,
  preventive_care: ShieldCheck,
  document_processing: FileText,
};

const OPEN = new Set(['scheduled', 'notified', 'acknowledged', 'unanswered']);

/** Tells the bell in the menu to refresh its count. */
export const UNREAD_EVENT = 'pp:notifications-changed';
const announce = () => window.dispatchEvent(new Event(UNREAD_EVENT));

export function NotificationCenter() {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback((f: Filter) => {
    return apiFetch<Page>(`/notifications?filter=${f}`)
      .then((p) => {
        setPage(p);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  const {
    act,
    isBusy,
    error: actError,
  } = useOccurrenceAction(() => {
    void load(filter);
    announce();
  });

  async function mark(body: {
    ids?: string[];
    all?: boolean;
    action: 'read' | 'unread' | 'archive' | 'unarchive';
  }) {
    try {
      await apiFetch('/notifications/mark', { body });
      await load(filter);
      announce();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function more() {
    if (!page?.nextBefore) return;
    setLoadingMore(true);
    try {
      const next = await apiFetch<Page>(
        `/notifications?filter=${filter}&before=${encodeURIComponent(page.nextBefore)}`,
      );
      setPage({ ...next, items: [...page.items, ...next.items] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Show"
          className="flex rounded-full border border-line bg-surface p-1"
        >
          {(['all', 'unread', 'archived'] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`min-h-9 rounded-full px-3.5 text-sm font-semibold capitalize ${filter === f ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface-muted'}`}
            >
              {f}
            </button>
          ))}
        </div>
        {page && page.unread > 0 && filter !== 'archived' && (
          <Button
            size="sm"
            variant="secondary"
            icon={<CheckCheck className="size-4" aria-hidden />}
            onClick={() => mark({ all: true, action: 'read' })}
          >
            Mark all as read
          </Button>
        )}
      </div>
      {(error || actError) && <Alert tone="danger">{error ?? actError}</Alert>}
      {page === null && !error && <p className="text-muted">Loading…</p>}
      {page && page.items.length === 0 && (
        <EmptyState
          icon={<Bell className="size-5" aria-hidden />}
          title={
            filter === 'unread'
              ? 'You’re all caught up'
              : filter === 'archived'
                ? 'Nothing archived'
                : 'No notifications yet'
          }
        >
          {filter === 'all' &&
            'Reminders for doses, appointments, vaccinations and preventive care appear here, and on your phone if you allow it.'}
        </EmptyState>
      )}
      {page && page.items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-card">
          {page.items.map((n) => {
            const Icon = ICON[n.category] ?? BellRing;
            const o = n.occurrence;
            const canAct = o && o.canComplete && OPEN.has(o.status);
            const isDose = o?.sourceType === 'medication_schedule';
            return (
              <li key={n.id} className={`flex gap-3 p-4 ${n.readAt ? '' : 'bg-info-bg/40'}`}>
                <span
                  className={`grid size-10 shrink-0 place-items-center rounded-lg ${n.readAt ? 'bg-surface-muted text-muted' : 'bg-lavender text-primary-strong'}`}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    {n.deepLink ? (
                      <Link
                        href={n.deepLink}
                        onClick={() => {
                          if (!n.readAt)
                            void apiFetch('/notifications/mark', {
                              body: { ids: [n.id], action: 'read' },
                            }).then(announce);
                        }}
                        className="font-semibold text-ink hover:underline"
                      >
                        {!n.readAt && <span className="sr-only">Unread: </span>}
                        {n.title}
                      </Link>
                    ) : (
                      <p className="font-semibold text-ink">{n.title}</p>
                    )}
                    <time dateTime={n.createdAt} className="text-sm text-muted">
                      {relativeTime(n.createdAt)}
                    </time>
                  </div>
                  <p className="text-[15px] text-muted">{n.body}</p>
                  {o && !OPEN.has(o.status) && (
                    <p className="mt-1 text-sm font-semibold text-success">
                      {o.status === 'completed'
                        ? isDose
                          ? 'Logged as given'
                          : 'Done'
                        : o.status === 'skipped'
                          ? 'Logged as skipped'
                          : ''}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {canAct && (
                      <>
                        <Button
                          size="sm"
                          loading={isBusy(o.reminderId, o.scheduledFor, 'complete')}
                          icon={<Check className="size-4" aria-hidden />}
                          onClick={() => act(o.reminderId, o.scheduledFor, 'complete')}
                        >
                          {isDose ? 'Given' : 'Done'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={isBusy(o.reminderId, o.scheduledFor, 'skip')}
                          icon={<SkipForward className="size-4" aria-hidden />}
                          onClick={() => act(o.reminderId, o.scheduledFor, 'skip')}
                        >
                          Skip
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={isBusy(o.reminderId, o.scheduledFor, 'snooze')}
                          icon={<Clock className="size-4" aria-hidden />}
                          onClick={() =>
                            act(o.reminderId, o.scheduledFor, 'snooze', { snoozeMinutes: 15 })
                          }
                        >
                          In 15 min
                        </Button>
                      </>
                    )}
                    {filter !== 'archived' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={
                          n.readAt ? (
                            <MailOpen className="size-4" aria-hidden />
                          ) : (
                            <Check className="size-4" aria-hidden />
                          )
                        }
                        onClick={() => mark({ ids: [n.id], action: n.readAt ? 'unread' : 'read' })}
                      >
                        {n.readAt ? 'Mark unread' : 'Mark read'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={
                        n.archivedAt ? (
                          <ArchiveRestore className="size-4" aria-hidden />
                        ) : (
                          <Archive className="size-4" aria-hidden />
                        )
                      }
                      onClick={() =>
                        mark({ ids: [n.id], action: n.archivedAt ? 'unarchive' : 'archive' })
                      }
                    >
                      {n.archivedAt ? 'Restore' : 'Archive'}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page?.nextBefore && (
        <Button variant="secondary" className="self-center" loading={loadingMore} onClick={more}>
          Show older
        </Button>
      )}
      <p className="text-sm text-muted">
        Choose what reaches your phone or email in{' '}
        <Link
          href="/settings/notifications"
          className="font-semibold text-primary-strong hover:underline"
        >
          Notification settings
        </Link>
        .
      </p>
    </div>
  );
}

/** The bell in the app menu with an unread count; refreshes every minute and when the tab regains focus. */
export function NotificationBell({ onNavigate }: { onNavigate?: () => void }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let live = true;
    const refresh = () =>
      apiFetch<{ unread: number }>('/notifications/unread')
        .then((r) => {
          if (live) setUnread(r.unread);
        })
        .catch(() => {});
    void refresh();
    const t = window.setInterval(refresh, 60_000);
    const onFocus = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    window.addEventListener(UNREAD_EVENT, refresh);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      live = false;
      window.clearInterval(t);
      window.removeEventListener(UNREAD_EVENT, refresh);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);
  return (
    <Link
      href="/notifications"
      onClick={onNavigate}
      className="relative grid size-11 place-items-center rounded-lg text-ink hover:bg-surface"
      aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
    >
      <Bell className="size-6" aria-hidden />
      {unread > 0 && (
        <span
          className="absolute right-1 top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] font-bold leading-5 text-white tabular"
          aria-hidden
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </Link>
  );
}
