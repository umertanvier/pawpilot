'use client';
import { Download, Link2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  PASSPORT_SECTIONS,
  PASSPORT_SECTION_LABEL,
  formatDateUS,
  type PassportDto,
  type PassportSection,
  type ReportContent,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { CheckboxField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { ReportContentView } from './report-view';
import { DownloadLink, ReportShareDialog } from './share-dialog';

type Full = PassportDto & { content: ReportContent };

export function PassportEditor({
  initial,
  documents,
  plusReports,
  isOwner,
}: {
  initial: Full;
  documents: { id: string; title: string; date: string | null }[];
  plusReports: boolean;
  isOwner: boolean;
}) {
  const [p, setP] = useState(initial);
  const [sections, setSections] = useState<PassportSection[]>(initial.sections);
  const [docIds, setDocIds] = useState<string[]>(initial.documentIds);
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const reload = async () => setP(await apiFetch<Full>(`/pets/${p.petId}/passport`));

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/pets/${p.petId}/passport`, {
        method: 'PATCH',
        body: { sections, documentIds: docIds, notes },
      });
      await reload();
      setMsg({ tone: 'success', text: 'Passport saved.' });
    } catch (e) {
      setMsg({
        tone: 'danger',
        text: e instanceof ApiClientError ? e.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
      <div className="flex flex-col gap-6">
        {p.canEdit ? (
          <Card>
            <CardHeader title="Choose what to include" />
            <div className="flex flex-col gap-4">
              {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
              <fieldset className="flex flex-col gap-2.5">
                <legend className="sr-only">Sections</legend>
                {PASSPORT_SECTIONS.map((s) => (
                  <CheckboxField
                    key={s}
                    label={PASSPORT_SECTION_LABEL[s]}
                    checked={sections.includes(s)}
                    onChange={(e) =>
                      setSections(
                        e.target.checked ? [...sections, s] : sections.filter((x) => x !== s),
                      )
                    }
                  />
                ))}
              </fieldset>
              {sections.includes('documents') && (
                <fieldset className="flex flex-col gap-2.5 rounded-lg bg-surface-muted p-3">
                  <legend className="mb-1 text-[15px] font-semibold text-ink">
                    Supporting documents
                  </legend>
                  {documents.length === 0 ? (
                    <p className="text-sm text-muted">
                      No documents yet. Upload certificates in the{' '}
                      <Link
                        href={`/inbox?pet=${p.petId}&upload=1`}
                        className="font-semibold text-primary-strong underline"
                      >
                        Care Inbox
                      </Link>
                      .
                    </p>
                  ) : (
                    documents.map((d) => (
                      <CheckboxField
                        key={d.id}
                        label={`${d.title}${d.date ? ` (${formatDateUS(d.date)})` : ''}`}
                        checked={docIds.includes(d.id)}
                        onChange={(e) =>
                          setDocIds(
                            e.target.checked
                              ? [...docIds, d.id].slice(0, 30)
                              : docIds.filter((x) => x !== d.id),
                          )
                        }
                      />
                    ))
                  )}
                  <p className="text-sm text-muted">
                    Chosen documents can be downloaded from a share link if you allow downloads.
                  </p>
                </fieldset>
              )}
              <TextAreaField
                label="Notes for the passport (optional)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={2000}
                hint="Shown under Important health information."
              />
              <div className="flex justify-end">
                <Button onClick={save} loading={busy}>
                  Save passport
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Alert tone="info">
            You can view this passport. Only people allowed to edit {p.petName}’s records can change
            it.
          </Alert>
        )}
        <Card>
          <CardHeader title="Print and share" />
          {plusReports ? (
            <div className="flex flex-wrap gap-2">
              <DownloadLink href={`/api/v1/pets/${p.petId}/passport/file`}>
                <Download className="size-4" aria-hidden /> Download PDF
              </DownloadLink>
              {p.canShare && (
                <Button
                  variant="secondary"
                  onClick={() => setSharing(true)}
                  icon={<Link2 className="size-4" aria-hidden />}
                >
                  Share links{p.shareLinks.length ? ` (${p.shareLinks.length})` : ''}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-[15px] text-muted">
              Downloading and sharing the passport is part of the Plus and Family plans.{' '}
              {isOwner && (
                <Link
                  href="/settings/subscription"
                  className="font-semibold text-primary-strong underline"
                >
                  See plans
                </Link>
              )}
            </p>
          )}
        </Card>
      </div>
      <Card>
        <ReportContentView content={p.content} />
      </Card>
      {sharing && (
        <ReportShareDialog
          title={`Share ${p.petName}’s passport`}
          description="A private link to a copy of the passport as it is right now. Later changes don’t show on existing links."
          createPath={`/pets/${p.petId}/passport/share`}
          links={p.shareLinks}
          timezone={p.content.timezone ?? 'America/New_York'}
          downloadsLabel="Let them download the PDF and the chosen documents"
          onClose={() => setSharing(false)}
          onChanged={() => void reload()}
        />
      )}
    </div>
  );
}
