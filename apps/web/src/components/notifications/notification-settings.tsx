'use client';
import { CalendarDays, Copy, Smartphone, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  ACTIVE_CATEGORIES,
  NOTIFICATION_CATEGORY_LABEL,
  type CalendarFeedDto,
  type NotificationCategory,
  type NotificationPrefsDto,
  type PushDeviceDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { relativeTime } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { CheckboxField, SelectField, TextField } from '../ui/field';

const HELP: Partial<Record<NotificationCategory, string>> = {
  medication: 'Each scheduled dose, and one follow-up if nobody logs it.',
  appointment: 'Before vet visits, grooming and other appointments.',
  vaccination: 'Before a next due date you or a confirmed document set.',
  preventive_care: 'Flea, tick, heartworm, grooming and other care you scheduled.',
  document_processing: 'When a document has been read and is ready to check.',
  account: 'Security and sign-in alerts. At least one way stays on.',
};

export function NotificationSettings({
  initial,
  devices: initialDevices,
  feeds: initialFeeds,
  householdId,
}: {
  initial: NotificationPrefsDto;
  devices: PushDeviceDto[];
  feeds: CalendarFeedDto[];
  householdId: string;
}) {
  const [prefs, setPrefs] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quietOn, setQuietOn] = useState(Boolean(initial.quietHoursStart));
  const [qs, setQs] = useState(initial.quietHoursStart ?? '22:00');
  const [qe, setQe] = useState(initial.quietHoursEnd ?? '07:00');
  const [devices, setDevices] = useState(initialDevices);
  const [feeds, setFeeds] = useState(initialFeeds);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoke, setRevoke] = useState<CalendarFeedDto | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function save(patch: Record<string, unknown>) {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const next = await apiFetch<NotificationPrefsDto>('/notifications/preferences', {
        method: 'PATCH',
        body: patch,
      });
      setPrefs(next);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function toggle(cat: NotificationCategory, channel: 'push' | 'email', value: boolean) {
    const cur = prefs.channels[cat];
    const next = { ...cur, [channel]: value };
    setPrefs({ ...prefs, channels: { ...prefs.channels, [cat]: next } });
    void save({ channels: { [cat]: next } });
  }

  return (
    <div className="flex flex-col gap-8">
      {error && <Alert tone="danger">{error}</Alert>}
      <p className="sr-only" aria-live="polite">
        {saving ? 'Saving…' : saved ? 'Saved.' : ''}
      </p>

      <section aria-labelledby="channels-title" className="flex flex-col gap-3">
        <div>
          <h2 id="channels-title" className="text-lg font-bold">
            What reaches you
          </h2>
          <p className="text-[15px] text-muted">
            Everything always shows in Notifications here. Choose what also goes to your phone or
            email.
          </p>
        </div>
        {!prefs.emailConfigured && (
          <Alert tone="info">
            Email reminders aren’t available yet on this PawPilot server. Phone and in-app
            notifications work.
          </Alert>
        )}
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-[15px]">
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                <th className="py-2 pr-3 font-semibold">Type</th>
                <th className="w-16 py-2 text-center font-semibold">Phone</th>
                <th className="w-16 py-2 text-center font-semibold">Email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ACTIVE_CATEGORIES.map((c) => (
                <tr key={c}>
                  <td className="py-3 pr-3">
                    <span className="block font-semibold text-ink">
                      {NOTIFICATION_CATEGORY_LABEL[c]}
                    </span>
                    {HELP[c] && <span className="block text-sm text-muted">{HELP[c]}</span>}
                  </td>
                  <td className="py-3 text-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--pp-primary)]"
                      aria-label={`${NOTIFICATION_CATEGORY_LABEL[c]} on your phone`}
                      checked={prefs.channels[c].push}
                      disabled={c === 'account' && !prefs.channels[c].email}
                      onChange={(e) => toggle(c, 'push', e.target.checked)}
                    />
                  </td>
                  <td className="py-3 text-center">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--pp-primary)]"
                      aria-label={`${NOTIFICATION_CATEGORY_LABEL[c]} by email`}
                      checked={prefs.emailConfigured && prefs.channels[c].email}
                      disabled={
                        !prefs.emailConfigured || (c === 'account' && !prefs.channels[c].push)
                      }
                      onChange={(e) => toggle(c, 'email', e.target.checked)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="quiet-title" className="flex flex-col gap-3">
        <div>
          <h2 id="quiet-title" className="text-lg font-bold">
            Quiet hours
          </h2>
          <p className="text-[15px] text-muted">
            Phone alerts wait until quiet hours end. Times are in your time zone (
            {prefs.timezone.replace(/_/g, ' ')}).
          </p>
        </div>
        <CheckboxField
          label="Use quiet hours"
          checked={quietOn}
          onChange={(e) => {
            setQuietOn(e.target.checked);
            if (!e.target.checked) void save({ quietHoursStart: null, quietHoursEnd: null });
            else void save({ quietHoursStart: qs, quietHoursEnd: qe });
          }}
        />
        {quietOn && (
          <>
            <div className="grid max-w-md grid-cols-2 gap-3">
              <TextField
                label="From"
                type="time"
                value={qs}
                onChange={(e) => setQs(e.target.value)}
                onBlur={() => save({ quietHoursStart: qs, quietHoursEnd: qe })}
              />
              <TextField
                label="Until"
                type="time"
                value={qe}
                onChange={(e) => setQe(e.target.value)}
                onBlur={() => save({ quietHoursStart: qs, quietHoursEnd: qe })}
              />
            </div>
            <CheckboxField
              label="Medication reminders still come through during quiet hours"
              checked={prefs.quietHoursBypass.includes('medication')}
              onChange={(e) => {
                const set = new Set(prefs.quietHoursBypass);
                if (e.target.checked) set.add('medication');
                else set.delete('medication');
                void save({ quietHoursBypass: [...set] });
              }}
            />
          </>
        )}
      </section>

      <section aria-labelledby="followup-title" className="flex flex-col gap-3">
        <div>
          <h2 id="followup-title" className="text-lg font-bold">
            If nobody logs a dose
          </h2>
          <p className="text-[15px] text-muted">
            You get one gentle follow-up. It never says the dose was missed — only that nobody
            logged it.
          </p>
        </div>
        <div className="max-w-xs">
          <SelectField
            label="Send the follow-up after"
            value={String(prefs.missedFollowupMinutes)}
            onChange={(e) => save({ missedFollowupMinutes: Number(e.target.value) })}
          >
            <option value="30">30 minutes</option>
            <option value="60">1 hour</option>
            <option value="120">2 hours</option>
            <option value="240">4 hours</option>
          </SelectField>
        </div>
      </section>

      <section aria-labelledby="devices-title" className="flex flex-col gap-3">
        <div>
          <h2 id="devices-title" className="text-lg font-bold">
            Phones
          </h2>
          <p className="text-[15px] text-muted">
            Install the PawPilot app and allow notifications to get phone alerts. Phones you’ve
            signed in on appear here.
          </p>
        </div>
        {devices.length === 0 ? (
          <p className="text-[15px] text-muted">No phones yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {devices.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2.5">
                <Smartphone className="size-5 text-muted" aria-hidden />
                <span className="flex-1 text-[15px]">
                  <span className="block font-semibold">
                    {d.deviceName ?? (d.platform === 'ios' ? 'iPhone' : 'Android phone')}
                  </span>
                  <span className="block text-sm text-muted">
                    {d.active
                      ? `Last used ${relativeTime(d.lastSeenAt)}`
                      : 'Not receiving notifications — open the app on this phone to turn them back on.'}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={busy === d.id}
                  icon={<Trash2 className="size-4" aria-hidden />}
                  onClick={async () => {
                    setBusy(d.id);
                    try {
                      await apiFetch('/push-tokens', { method: 'DELETE', body: { id: d.id } });
                      setDevices(devices.filter((x) => x.id !== d.id));
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section id="calendar-link" aria-labelledby="feed-title" className="flex flex-col gap-3">
        <div>
          <h2 id="feed-title" className="flex items-center gap-2 text-lg font-bold">
            <CalendarDays className="size-5" aria-hidden /> Private calendar link
          </h2>
          <p className="text-[15px] text-muted">
            Subscribe from Google Calendar, Apple Calendar or Outlook to see PawPilot appointments,
            doses and reminders there (read-only, updates about every hour). Anyone with the link
            can see it, so keep it private.
          </p>
        </div>
        {newUrl && (
          <div className="flex flex-col gap-2 rounded-lg bg-success-bg p-4">
            <p className="font-semibold text-success">
              Your new link — copy it now. For your safety it won’t be shown again.
            </p>
            <code className="break-all rounded bg-surface px-2 py-1.5 text-sm">{newUrl}</code>
            <Button
              size="sm"
              variant="secondary"
              className="self-start"
              icon={<Copy className="size-4" aria-hidden />}
              onClick={async () => {
                await navigator.clipboard.writeText(newUrl).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <p className="text-sm text-muted">
              In Google Calendar: Other calendars → + → From URL → paste. On iPhone: Settings →
              Calendar → Accounts → Add Account → Other → Add Subscribed Calendar.
            </p>
          </div>
        )}
        {feeds.map((f) => (
          <div
            key={f.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3"
          >
            <span className="flex-1 text-[15px]">
              Link made {relativeTime(f.createdAt)}
              <span className="block text-sm text-muted">
                {f.lastAccessedAt
                  ? `Last checked by a calendar app ${relativeTime(f.lastAccessedAt)}`
                  : 'Not used by a calendar app yet'}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => setRevoke(f)}>
              Turn off
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          className="self-start"
          loading={busy === 'feed'}
          onClick={async () => {
            setBusy('feed');
            setError(null);
            try {
              const f = await apiFetch<CalendarFeedDto>('/calendar/feeds', {
                body: { householdId },
              });
              setNewUrl(f.url ?? null);
              setCopied(false);
              setFeeds([f]);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        >
          {feeds.length ? 'Make a new link (turns off the old one)' : 'Make a calendar link'}
        </Button>
      </section>

      <ConfirmDialog
        open={revoke !== null}
        title="Turn off this calendar link?"
        confirmLabel="Turn off"
        loading={busy === 'revoke'}
        onClose={() => setRevoke(null)}
        onConfirm={async () => {
          setBusy('revoke');
          try {
            await apiFetch(`/calendar/feeds/${revoke!.id}`, { method: 'DELETE' });
            setFeeds(feeds.filter((x) => x.id !== revoke!.id));
            setNewUrl(null);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(null);
            setRevoke(null);
          }
        }}
      >
        Calendar apps using it will stop updating. You can make a new link any time.
      </ConfirmDialog>
    </div>
  );
}
