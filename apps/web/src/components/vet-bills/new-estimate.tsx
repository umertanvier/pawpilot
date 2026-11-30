'use client';
import { FileCheck2, Keyboard } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type EstimateDto } from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { EstimateEditor } from './estimate-editor';

export interface DocCandidate {
  documentId: string;
  title: string;
  docKind: 'estimate' | 'final_invoice';
  documentDate: string | null;
  petId: string;
  petName: string;
  lineCount: number;
}

export function NewEstimate({
  candidates,
  pets,
  related,
  highlight,
}: {
  candidates: DocCandidate[];
  pets: { id: string; name: string }[];
  related: { id: string; petId: string; label: string }[];
  highlight: string | null;
}) {
  const router = useRouter();
  const [manual, setManual] = useState(candidates.length === 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const year = new Date().getFullYear();
  const ordered = highlight
    ? [...candidates].sort(
        (a, b) => Number(b.documentId === highlight) - Number(a.documentId === highlight),
      )
    : candidates;

  async function openDoc(c: DocCandidate) {
    setBusy(c.documentId);
    setError(null);
    try {
      const e = await apiFetch<EstimateDto>('/vet-estimates', {
        body: { petId: c.petId, docKind: c.docKind, fromReadyDocumentId: c.documentId, items: [] },
      });
      router.push(`/vet-bills/estimates/${e.id}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Couldn’t open that document.');
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {error && <Alert tone="danger">{error}</Alert>}
      {candidates.length > 0 && (
        <Card>
          <CardHeader
            title="From a document you confirmed"
            description="Estimates and bills you uploaded and checked in the Care Inbox. The lines and totals come straight from what you confirmed."
          />
          <ul className="flex flex-col divide-y divide-line">
            {ordered.map((c) => (
              <li
                key={c.documentId}
                className={`flex flex-wrap items-center gap-3 py-3 ${c.documentId === highlight ? 'rounded-lg bg-peach/60 px-3' : ''}`}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-mint text-success">
                  <FileCheck2 className="size-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{c.title}</p>
                  <p className="text-sm text-muted">
                    {c.petName} · {c.docKind === 'estimate' ? 'Estimate' : 'Bill'}
                    {c.documentDate ? ` · ${shortDate(c.documentDate, year)}` : ''} · {c.lineCount}{' '}
                    line{c.lineCount === 1 ? '' : 's'}
                  </p>
                </div>
                <Button size="sm" loading={busy === c.documentId} onClick={() => openDoc(c)}>
                  Explain this {c.docKind === 'estimate' ? 'estimate' : 'bill'}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <CardHeader
          title="Type it in yourself"
          description="For a paper estimate, or one you haven’t uploaded. You can also upload it to the Care Inbox first and come back."
          action={
            !manual && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setManual(true)}
                icon={<Keyboard className="size-4" aria-hidden />}
              >
                Enter lines
              </Button>
            )
          }
        />
        {manual &&
          (pets.length ? (
            <EstimateEditor pets={pets} related={related} />
          ) : (
            <p className="text-[15px] text-muted">
              You need permission to manage expenses for at least one pet to add estimates.
            </p>
          ))}
      </Card>
    </div>
  );
}
