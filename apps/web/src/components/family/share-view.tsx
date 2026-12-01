'use client';
import { Download, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { TextField } from '../ui/field';
import type { ReportContent, ReportDocumentRef } from '@pawpilot/shared';
import { ReportContentView } from '../reports/report-view';
import { HandoverContentView, type HandoverContentView as Content } from './handover-panel';

type State =
  | { kind: 'loading' }
  | { kind: 'passcode'; wrong: boolean }
  | { kind: 'gone' }
  | { kind: 'error' }
  | {
      kind: 'ok';
      reportKind: string;
      content: Content | ReportContent;
      allowDownloads: boolean;
      expiresAt: string;
    };

export function ShareView({ token }: { token: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(code?: string) {
    try {
      const res = await fetch(`/api/v1/share/${token}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(code ? { passcode: code } : {}),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) setState(res.status === 429 ? { kind: 'error' } : { kind: 'gone' });
      else if (json.state === 'ok')
        setState({
          kind: 'ok',
          reportKind: json.kind ?? 'handover_report',
          content: json.content,
          allowDownloads: json.allowDownloads,
          expiresAt: json.expiresAt,
        });
      else if (json.state === 'passcode')
        setState({ kind: 'passcode', wrong: Boolean(json.wrong) });
      else setState({ kind: 'gone' });
    } catch {
      setState({ kind: 'error' });
    }
  }
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/v1/share/${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !json) setState(res.status === 429 ? { kind: 'error' } : { kind: 'gone' });
        else if (json.state === 'ok')
          setState({
            kind: 'ok',
            reportKind: json.kind ?? 'handover_report',
            content: json.content,
            allowDownloads: json.allowDownloads,
            expiresAt: json.expiresAt,
          });
        else if (json.state === 'passcode') setState({ kind: 'passcode', wrong: false });
        else setState({ kind: 'gone' });
      })
      .catch(() => !cancelled && setState({ kind: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (state.kind === 'loading') return <p className="text-muted">Opening…</p>;
  if (state.kind === 'error')
    return (
      <Alert tone="danger">
        Something went wrong opening this link. Please try again in a moment.
      </Alert>
    );
  if (state.kind === 'gone')
    return (
      <div className="rounded-xl bg-surface p-6 shadow-card">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          This link is no longer available
        </h1>
        <p className="mt-2 text-[15px] text-muted">
          It may have expired or been turned off by the person who shared it. Ask them for a fresh
          link.
        </p>
      </div>
    );
  if (state.kind === 'passcode')
    return (
      <form
        className="flex max-w-md flex-col gap-4 rounded-xl bg-surface p-6 shadow-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await load(passcode);
          setBusy(false);
        }}
      >
        <div className="flex items-center gap-2">
          <Lock className="size-5 text-primary-strong" aria-hidden />
          <h1 className="text-xl font-bold tracking-tight text-ink">
            This report needs a passcode
          </h1>
        </div>
        <p className="text-[15px] text-muted">The person who shared it will have given you one.</p>
        {state.wrong && <Alert tone="danger">That passcode isn’t right.</Alert>}
        <TextField
          label="Passcode"
          type="password"
          autoComplete="off"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          required
        />
        <Button type="submit" loading={busy}>
          Open report
        </Button>
      </form>
    );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface-muted px-4 py-3 text-sm text-muted">
        <span>
          This link works until{' '}
          {new Date(state.expiresAt).toLocaleString('en-US', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          .
        </span>
        {state.allowDownloads && (
          <a
            href={`/api/v1/share/${token}?format=pdf`}
            onClick={(e) => {
              e.preventDefault();
              void downloadPdf(token, passcode);
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-primary-strong hover:underline"
          >
            <Download className="size-4" aria-hidden /> Download PDF
          </a>
        )}
      </div>
      <div className="rounded-xl bg-surface p-6 shadow-card sm:p-8">
        {state.reportKind === 'handover_report' ? (
          <HandoverContentView content={state.content as Content} />
        ) : (
          <ReportContentView
            content={state.content as ReportContent}
            documentAction={
              state.allowDownloads
                ? (d: ReportDocumentRef) => (
                    <button
                      type="button"
                      onClick={() => void downloadDocument(token, passcode, d)}
                      className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-primary-strong hover:underline"
                    >
                      <Download className="size-4" aria-hidden /> Download
                    </button>
                  )
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
}

async function downloadPdf(token: string, passcode: string) {
  const res = await fetch(`/api/v1/share/${token}?format=pdf`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(passcode ? { passcode } : {}),
  });
  if (!res.ok) return;
  await saveBlob(res, 'report.pdf');
}

async function downloadDocument(token: string, passcode: string, d: ReportDocumentRef) {
  const res = await fetch(`/api/v1/share/${token}/documents/${d.id}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(passcode ? { passcode } : {}),
  });
  if (!res.ok) return;
  await saveBlob(res, d.title);
}

async function saveBlob(res: Response, fallback: string) {
  const name =
    /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallback;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
