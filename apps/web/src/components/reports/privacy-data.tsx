'use client';
import { Download, Link2Off } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { relativeTime } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { ReauthDialog } from '../app/reauth-dialog';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { CheckboxField } from '../ui/field';

/** Settings → Privacy → Download my data (a ZIP built on request). */
export function DataExportCard() {
  const [docs, setDocs] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [reauth, setReauth] = useState(false);

  async function download() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/v1/me/export', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ includeDocuments: docs }),
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        if (j?.error?.code === 'REAUTH_REQUIRED') {
          setReauth(true);
          return;
        }
        throw new ApiClientError(
          j?.error?.code ?? 'INTERNAL',
          j?.error?.message ?? 'We couldn’t prepare your download. Please try again.',
        );
      }
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
        'pawpilot-data.zip';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      setMsg({
        tone: 'success',
        text: `Downloaded ${name}. Open README.txt inside for what’s included.`,
      });
    } catch (e) {
      setMsg({
        tone: 'danger',
        text: e instanceof ApiClientError ? e.message : 'You appear to be offline. Try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Download my data"
        description="A ZIP file with everything you can see in PawPilot: your records as spreadsheet (CSV) and JSON files, your documents and your pets’ photos."
      />
      <div className="flex flex-col gap-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <CheckboxField
          label="Include uploaded documents (larger download)"
          checked={docs}
          onChange={(e) => setDocs(e.target.checked)}
        />
        <p className="text-sm text-muted">
          We’ll ask for your password first. Security secrets such as share-link passcodes are never
          included.
        </p>
        <Button
          onClick={download}
          loading={busy}
          className="self-start"
          icon={<Download className="size-4" aria-hidden />}
        >
          {busy ? 'Preparing your file…' : 'Download my data'}
        </Button>
      </div>
      <ReauthDialog
        open={reauth}
        onCancel={() => {
          setReauth(false);
          setBusy(false);
        }}
        onDone={() => {
          setReauth(false);
          void download();
        }}
      />
    </Card>
  );
}

type Overview = {
  id: string;
  kindLabel: string;
  subject: string;
  manageHref: string | null;
  expiresAt: string;
  revokedAt: string | null;
  hasPasscode: boolean;
  accessCount: number;
  lastAccessedAt: string | null;
};

/** Every active share link, with a one-click "turn off". */
export function ShareLinksOverview({ initial }: { initial: Overview[] }) {
  const [links, setLinks] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nowMs = useNow();
  const active = links.filter((l) => !l.revokedAt && new Date(l.expiresAt).getTime() > nowMs);
  return (
    <Card>
      <CardHeader
        title="Shared links"
        description="Links you’ve made to reports. Each shows a frozen copy, expires on its own, and can be turned off here."
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {active.length === 0 ? (
        <p className="text-[15px] text-muted">No active links.</p>
      ) : (
        <ul className="divide-y divide-line">
          {active.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <span className="block font-semibold text-ink">
                  {l.kindLabel}: {l.subject}
                </span>
                <span className="block text-sm text-muted">
                  Expires {relativeTime(l.expiresAt)} · {l.hasPasscode ? 'passcode' : 'no passcode'}{' '}
                  · opened {l.accessCount} time{l.accessCount === 1 ? '' : 's'}
                  {l.manageHref && (
                    <>
                      {' · '}
                      <Link
                        href={l.manageHref}
                        className="font-semibold text-primary-strong underline"
                      >
                        Open
                      </Link>
                    </>
                  )}
                </span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                loading={busy === l.id}
                icon={<Link2Off className="size-4" aria-hidden />}
                onClick={async () => {
                  setBusy(l.id);
                  setError(null);
                  try {
                    await apiFetch(`/share-links/${l.id}`, { method: 'DELETE' });
                    setLinks(
                      links.map((x) =>
                        x.id === l.id ? { ...x, revokedAt: new Date().toISOString() } : x,
                      ),
                    );
                  } catch (e) {
                    setError(e instanceof ApiClientError ? e.message : 'Please try again.');
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                Turn off
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
