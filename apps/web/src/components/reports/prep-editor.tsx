'use client';
import { Download, Link2, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  PREP_SECTIONS,
  PREP_SECTION_LABEL,
  formatDateUS,
  type PrepDto,
  type PrepSection,
  type ReportContent,
  type ShareLinkSummary,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { ReportContentView } from './report-view';
import { DownloadLink, ReportShareDialog } from './share-dialog';

type Option = { id: string; label: string };
type Full = PrepDto & {
  content: ReportContent;
  candidates: Record<string, string[]>;
  shareLinks: ShareLinkSummary[];
};

/** Start a summary, optionally for one of the pet's upcoming vet appointments. */
export function NewPrepForm({ petId, appointments }: { petId: string; appointments: Option[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4 sm:flex-row sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError(null);
        try {
          const r = await apiFetch<PrepDto>('/vet-visit-preps', {
            body: {
              petId,
              appointmentId: String(f.get('appointmentId') ?? '') || null,
              title: String(f.get('title') ?? '').trim() || null,
            },
          });
          router.push(`/pets/${petId}/vet-visit/${r.id}`);
        } catch (err) {
          setError(err instanceof ApiClientError ? err.message : 'Please try again.');
          setBusy(false);
        }
      }}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex-1">
        <SelectField
          label="For which visit?"
          name="appointmentId"
          defaultValue={appointments[0]?.id ?? ''}
        >
          {appointments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
          <option value="">Not a scheduled appointment</option>
        </SelectField>
      </div>
      <div className="flex-1">
        <TextField
          label="Title (optional)"
          name="title"
          maxLength={120}
          placeholder="Ear recheck"
        />
      </div>
      <Button type="submit" loading={busy} icon={<Plus className="size-4" aria-hidden />}>
        Start
      </Button>
    </form>
  );
}

export function PrepEditor({
  initial,
  appointments,
  documents,
}: {
  initial: Full;
  appointments: Option[];
  documents: { id: string; title: string; date: string | null }[];
}) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [draft, setDraft] = useState(() => ({
    title: initial.title,
    appointmentId: initial.appointmentId ?? '',
    sections: initial.sections,
    observations: initial.observations ?? '',
    questions: initial.questions,
    documentIds: initial.documentIds,
  }));
  const [newQ, setNewQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notesOpen, setNotesOpen] = useState<string[]>([]);
  const reload = async () => setP(await apiFetch<Full>(`/vet-visit-preps/${p.id}`));
  const setSection = (k: PrepSection, v: Partial<Full['sections'][PrepSection]>) =>
    setDraft((d) => ({ ...d, sections: { ...d.sections, [k]: { ...d.sections[k], ...v } } }));

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch(`/vet-visit-preps/${p.id}`, {
        method: 'PATCH',
        body: {
          title: draft.title,
          appointmentId: draft.appointmentId || null,
          sections: draft.sections,
          observations: draft.observations,
          questions: draft.questions,
          documentIds: draft.documentIds,
        },
      });
      await reload();
      setMsg({ tone: 'success', text: 'Saved. The preview is up to date.' });
    } catch (e) {
      setMsg({
        tone: 'danger',
        text: e instanceof ApiClientError ? e.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[30px]">
          {p.title}
        </h1>
        <p className="text-[15px] text-muted">
          {p.petName} · {p.appointmentLabel ?? 'Not linked to an appointment'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <DownloadLink href={`/api/v1/vet-visit-preps/${p.id}/file`}>
          <Download className="size-4" aria-hidden /> Download PDF
        </DownloadLink>
        {p.canEdit && (
          <Button
            variant="secondary"
            onClick={() => setSharing(true)}
            icon={<Link2 className="size-4" aria-hidden />}
          >
            Send to the clinic
          </Button>
        )}
      </div>
    </header>
  );

  if (!p.canEdit)
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Card>
          <ReportContentView content={p.content} />
        </Card>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {header}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader title="About this visit" />
            <div className="flex flex-col gap-4">
              <TextField
                label="Title"
                value={draft.title}
                maxLength={120}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
              <SelectField
                label="Appointment"
                value={draft.appointmentId}
                onChange={(e) => setDraft({ ...draft, appointmentId: e.target.value })}
              >
                <option value="">Not a scheduled appointment</option>
                {appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </SelectField>
            </div>
          </Card>
          <Card>
            <CardHeader
              title="What I’ve noticed"
              description="Symptoms, changes, when they started — in your own words."
            />
            <TextAreaField
              label="Observations"
              value={draft.observations}
              maxLength={4000}
              rows={5}
              onChange={(e) => setDraft({ ...draft, observations: e.target.value })}
            />
          </Card>
          <Card>
            <CardHeader title="Questions for the vet" />
            <ul className="mb-3 flex flex-col gap-2">
              {draft.questions.map((q) => (
                <li
                  key={q.id}
                  className="flex items-start justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2"
                >
                  <span>{q.text}</span>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-surface"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        questions: draft.questions.filter((x) => x.id !== q.id),
                      })
                    }
                  >
                    <X className="size-4" aria-hidden />
                    <span className="sr-only">Remove question</span>
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const t = newQ.trim();
                if (t.length < 2 || draft.questions.length >= 40) return;
                setDraft({
                  ...draft,
                  questions: [...draft.questions, { id: crypto.randomUUID().slice(0, 8), text: t }],
                });
                setNewQ('');
              }}
            >
              <div className="flex-1">
                <TextField
                  label="Add a question"
                  value={newQ}
                  maxLength={400}
                  onChange={(e) => setNewQ(e.target.value)}
                  placeholder="Should we recheck the ear in two weeks?"
                />
              </div>
              <Button type="submit" variant="secondary">
                Add
              </Button>
            </form>
          </Card>
          <Card>
            <CardHeader
              title="Sections"
              description="Untick a section to leave it out, or remove single lines."
            />
            <div className="flex flex-col gap-4">
              {PREP_SECTIONS.filter((k) => k !== 'observations' && k !== 'questions').map((k) => {
                const s = draft.sections[k];
                const items = p.candidates[k] ?? [];
                return (
                  <div key={k} className="rounded-lg border border-line p-3">
                    <CheckboxField
                      label={<span className="font-semibold">{PREP_SECTION_LABEL[k]}</span>}
                      checked={s.included}
                      onChange={(e) => setSection(k, { included: e.target.checked })}
                    />
                    {s.included && k !== 'documents' && items.length > 0 && (
                      <ul className="mt-2 flex flex-col gap-1 pl-8 text-[15px]">
                        {items.map((it) => {
                          const removed = s.removed.includes(it);
                          return (
                            <li key={it} className="flex items-start justify-between gap-2">
                              <span className={removed ? 'text-muted line-through' : ''}>{it}</span>
                              <button
                                type="button"
                                className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary-strong hover:underline"
                                onClick={() =>
                                  setSection(k, {
                                    removed: removed
                                      ? s.removed.filter((x) => x !== it)
                                      : [...s.removed, it],
                                  })
                                }
                              >
                                {removed ? (
                                  <RotateCcw className="size-3.5" aria-hidden />
                                ) : (
                                  <Trash2 className="size-3.5" aria-hidden />
                                )}
                                {removed ? 'Put back' : 'Remove'}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {s.included && k === 'documents' && (
                      <div className="mt-2 flex flex-col gap-2 pl-8">
                        {documents.length === 0 && (
                          <p className="text-sm text-muted">
                            No documents you can see for this pet yet.
                          </p>
                        )}
                        {documents.map((d) => (
                          <CheckboxField
                            key={d.id}
                            label={`${d.title}${d.date ? ` (${formatDateUS(d.date)})` : ''}`}
                            checked={draft.documentIds.includes(d.id)}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                documentIds: e.target.checked
                                  ? [...draft.documentIds, d.id].slice(0, 30)
                                  : draft.documentIds.filter((x) => x !== d.id),
                              })
                            }
                          />
                        ))}
                      </div>
                    )}
                    {s.included &&
                      k !== 'documents' &&
                      (s.text || notesOpen.includes(k) ? (
                        <div className="mt-2 pl-8">
                          <TextAreaField
                            label="Your note for this section (optional)"
                            value={s.text ?? ''}
                            rows={2}
                            maxLength={4000}
                            onChange={(e) => setSection(k, { text: e.target.value })}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="mt-1 ml-8 text-sm font-semibold text-primary-strong hover:underline"
                          onClick={() => setNotesOpen([...notesOpen, k])}
                        >
                          Add a note to this section
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          </Card>
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="ghost"
              onClick={() => setDeleting(true)}
              icon={<Trash2 className="size-4" aria-hidden />}
            >
              Delete summary
            </Button>
            <Button onClick={save} loading={busy}>
              Save and update preview
            </Button>
          </div>
        </div>
        <div className="lg:sticky lg:top-6 lg:self-start">
          <Card>
            <ReportContentView content={p.content} />
          </Card>
        </div>
      </div>
      {sharing && (
        <ReportShareDialog
          title="Send the summary to the clinic"
          description="A private link to a copy of the summary as it is right now. Save first if you’ve made changes."
          createPath={`/vet-visit-preps/${p.id}/share`}
          links={p.shareLinks}
          timezone={p.content.timezone ?? 'America/New_York'}
          downloadsLabel="Let them download the PDF and the chosen documents"
          onClose={() => setSharing(false)}
          onChanged={() => void reload()}
        />
      )}
      <ConfirmDialog
        open={deleting}
        title="Delete this summary?"
        confirmLabel="Delete"
        loading={busy}
        onClose={() => setDeleting(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await apiFetch(`/vet-visit-preps/${p.id}`, { method: 'DELETE' });
            router.push(`/pets/${p.petId}/vet-visit`);
          } catch (e) {
            setMsg({
              tone: 'danger',
              text: e instanceof ApiClientError ? e.message : 'Please try again.',
            });
            setBusy(false);
            setDeleting(false);
          }
        }}
      >
        Its share links stop working too. Records it was built from aren’t touched.
      </ConfirmDialog>
    </div>
  );
}
