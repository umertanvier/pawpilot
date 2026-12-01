'use client';
import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { reportShareSchema, type ShareLinkSummary } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn, relativeTime } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { ReauthDialog } from '../app/reauth-dialog';
import { CopyLink } from '../family/members-panel';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { CheckboxField, SelectField, TextField } from '../ui/field';

type Created = ShareLinkSummary & { url: string };

/**
 * Make a private, expiring link to a frozen copy of a report, or turn existing links off.
 * `reauth` asks for the password first (the Lost Pet link is meant to be posted publicly).
 */
export function ReportShareDialog({
  title,
  description,
  createPath,
  links,
  timezone,
  downloadsLabel = 'Let them download a PDF',
  warning,
  defaultDays = '14',
  onClose,
  onChanged,
}: {
  title: string;
  description: React.ReactNode;
  createPath: string;
  links: ShareLinkSummary[];
  timezone: string;
  downloadsLabel?: string;
  warning?: React.ReactNode;
  defaultDays?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [retry, setRetry] = useState<null | (() => Promise<void>)>(null);
  const nowMs = useNow();

  async function create(input: unknown) {
    setError(null);
    setFields({});
    const parsed = reportShareSchema.safeParse(input);
    if (!parsed.success) {
      setFields({ passcode: parsed.error.issues[0]?.message ?? 'Check this.' });
      return;
    }
    const run = async () => {
      setPending(true);
      try {
        const r = await apiFetch<Created>(createPath, { body: parsed.data });
        setCreated(r);
        onChanged();
      } catch (e) {
        if (e instanceof ApiClientError && e.code === 'REAUTH_REQUIRED') setRetry(() => run);
        else setError(e instanceof ApiClientError ? e.message : 'Please try again.');
      } finally {
        setPending(false);
      }
    };
    await run();
  }

  return (
    <>
      <Dialog open title={title} onClose={onClose} description={description}>
        <div className="flex flex-col gap-5">
          {error && <Alert tone="danger">{error}</Alert>}
          {created ? (
            <div className="flex flex-col gap-3">
              <Alert tone="success" title="Link ready">
                Works until {dateTimeIn(created.expiresAt, timezone)}
                {created.hasPasscode ? ' and needs the passcode you chose.' : '.'} You can turn it
                off at any time.
              </Alert>
              <CopyLink url={created.url} label="Share link" />
              <div className="flex justify-end">
                <Button onClick={onClose}>Done</Button>
              </div>
            </div>
          ) : (
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                await create({
                  expiresInDays: Number(f.get('expiresInDays') ?? defaultDays),
                  passcode: String(f.get('passcode') ?? '').trim() || null,
                  allowDownloads: f.get('allowDownloads') === 'on',
                });
              }}
            >
              {warning}
              <SelectField label="Link expires in" name="expiresInDays" defaultValue={defaultDays}>
                <option value="1">1 day</option>
                <option value="3">3 days</option>
                <option value="7">7 days</option>
                <option value="14">14 days</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
              </SelectField>
              <TextField
                label="Passcode (optional, 4–32 characters)"
                name="passcode"
                autoComplete="off"
                hint="Share it separately — by voice or in a different message."
                error={fields.passcode}
              />
              <CheckboxField name="allowDownloads" label={downloadsLabel} defaultChecked />
              <div className="flex justify-end">
                <Button
                  type="submit"
                  loading={pending}
                  icon={<Link2 className="size-4" aria-hidden />}
                >
                  Create link
                </Button>
              </div>
            </form>
          )}
          {links.length > 0 && !created && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-muted">Existing links</h3>
              <ul className="divide-y divide-line text-[15px]">
                {links.map((l) => {
                  const expired = new Date(l.expiresAt).getTime() <= nowMs;
                  const off = Boolean(l.revokedAt) || expired;
                  return (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span className={off ? 'text-muted' : 'text-ink'}>
                        {l.revokedAt
                          ? 'Turned off'
                          : expired
                            ? 'Expired'
                            : `Until ${dateTimeIn(l.expiresAt, timezone)}`}{' '}
                        · {l.hasPasscode ? 'passcode' : 'no passcode'}
                        {l.documentCount > 0 &&
                          ` · ${l.documentCount} document${l.documentCount === 1 ? '' : 's'}`}{' '}
                        · opened {l.accessCount} time{l.accessCount === 1 ? '' : 's'}
                        {l.lastAccessedAt && `, last ${relativeTime(l.lastAccessedAt)}`}
                      </span>
                      {!off && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy === l.id}
                          onClick={async () => {
                            setBusy(l.id);
                            setError(null);
                            try {
                              await apiFetch(`/share-links/${l.id}`, { method: 'DELETE' });
                              onChanged();
                            } catch (e) {
                              setError(
                                e instanceof ApiClientError ? e.message : 'Please try again.',
                              );
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          Turn off
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </Dialog>
      <ReauthDialog
        open={retry !== null}
        onCancel={() => setRetry(null)}
        onDone={async () => {
          const r = retry;
          setRetry(null);
          await r?.();
        }}
      />
    </>
  );
}

/** A plain download link styled as a secondary button (files come from our own API). */
export function DownloadLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 text-[15px] font-semibold text-ink hover:bg-surface-muted"
    >
      {children}
    </a>
  );
}
