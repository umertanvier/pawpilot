'use client';
import { Download, Eye, FileText, Link2, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useNow } from '@/lib/use-now';
import {
  HANDOVER_SECTIONS,
  HANDOVER_SECTION_LABEL,
  handoverSchema,
  shareLinkCreateSchema,
  type HandoverReportDto,
  type HandoverSection,
  type ShareLinkDto,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { dateTimeIn, relativeTime, shortDate } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { CopyLink } from './members-panel';

/** Mirrors the server's HandoverContent (built from live data when previewed or shared). */
export interface HandoverContentView {
  title: string;
  householdName: string;
  validFrom: string | null;
  validUntil: string | null;
  generatedAt: string;
  pets: {
    name: string;
    species: string;
    breed: string | null;
    sex: string | null;
    notes: string | null;
    allergies: string[];
    conditions: string[];
    microchip: string | null;
  }[];
  sections: { key: HandoverSection; label: string; text: string | null; items: string[] }[];
}

const SECTION_HINT: Partial<Record<HandoverSection, string>> = {
  profile: 'Name, species, breed, allergies and conditions — filled in from each pet’s profile.',
  feeding: 'Feeding tasks and any sitter feeding instructions.',
  medications: 'Active medications with dose and timing.',
  schedule: 'Recurring tasks in order through the day.',
  health: 'Allergies, conditions and special-care notes.',
  emergency: 'Emergency vet and emergency person from your contacts.',
  vet: 'Your regular clinic and pharmacy.',
  appointments: 'What’s booked in the next few weeks.',
  responsibilities: 'Who is assigned to what.',
  notes: 'Anything else — the house, the neighbourhood, the routine.',
};

export function HandoverPanel({
  householdId,
  canManage,
  timezone,
  reports,
  pets,
  sitters,
}: {
  householdId: string;
  canManage: boolean;
  timezone: string;
  reports: HandoverReportDto[];
  pets: { id: string; name: string }[];
  sitters: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<HandoverReportDto | null>(null);
  const [previewing, setPreviewing] = useState<HandoverReportDto | null>(null);
  const [sharing, setSharing] = useState<HandoverReportDto | null>(null);
  const [deleting, setDeleting] = useState<HandoverReportDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => router.refresh();
  const nowMs = useNow();

  if (!canManage)
    return (
      <Card>
        <CardHeader title="Handover reports" />
        <p className="text-[15px] text-muted">
          Handover reports are written by the household owner or family members. Ask them to share
          one with you.
        </p>
      </Card>
    );

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <CardHeader
          title="Handover reports"
          description="Everything a sitter or helper needs on one page: feeding, medications, the daily schedule, emergency contacts. Built from what’s already in PawPilot, so it’s always current when you preview or share it."
          action={
            <Button
              size="sm"
              icon={<Plus className="size-4" aria-hidden />}
              onClick={() => setCreating(true)}
            >
              New report
            </Button>
          }
        />
        {reports.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" aria-hidden />}
            title="No handover reports yet"
            action={<Button onClick={() => setCreating(true)}>Create one</Button>}
          >
            Pick the pets and sections, add your own notes, then preview it, download a PDF or share
            a private link that expires.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {reports.map((r) => {
              const live = r.shareLinks.filter(
                (l) => !l.revokedAt && new Date(l.expiresAt).getTime() > nowMs,
              );
              return (
                <li
                  key={r.id}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{r.title}</p>
                    <p className="text-sm text-muted">
                      {r.petNames.join(', ')}
                      {r.validFrom &&
                        r.validUntil &&
                        ` · ${shortDate(r.validFrom)} – ${shortDate(r.validUntil)}`}{' '}
                      · updated {relativeTime(r.updatedAt)}
                    </p>
                    <p className="text-sm text-muted">
                      {live.length === 0
                        ? 'Not shared'
                        : `${live.length} active link${live.length === 1 ? '' : 's'} · opened ${live.reduce((n, l) => n + l.accessCount, 0)} time${live.reduce((n, l) => n + l.accessCount, 0) === 1 ? '' : 's'}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Eye className="size-4" aria-hidden />}
                      onClick={() => setPreviewing(r)}
                    >
                      Preview
                    </Button>
                    <a
                      href={`/api/v1/handover-reports/${r.id}/content?format=pdf`}
                      className="inline-flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink hover:bg-surface-muted"
                    >
                      <Download className="size-4" aria-hidden /> PDF
                    </a>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Link2 className="size-4" aria-hidden />}
                      onClick={() => setSharing(r)}
                    >
                      Share
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setEditing(r)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="size-4" aria-hidden />}
                      onClick={() => setDeleting(r)}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {(creating || editing) && (
        <Dialog
          open
          wide
          title={editing ? 'Edit report' : 'New handover report'}
          onClose={() => (editing ? setEditing(null) : setCreating(false))}
        >
          <ReportForm
            householdId={householdId}
            pets={pets}
            sitters={sitters}
            report={editing ?? undefined}
            onSaved={(r) => {
              setEditing(null);
              setCreating(false);
              setNotice(
                editing
                  ? 'The report was updated. Existing share links keep the version they were made with.'
                  : 'The report was created.',
              );
              refresh();
              if (!editing) setPreviewing(r);
            }}
          />
        </Dialog>
      )}
      {previewing && <PreviewDialog report={previewing} onClose={() => setPreviewing(null)} />}
      {sharing && (
        <ShareDialog
          report={sharing}
          timezone={timezone}
          onClose={() => setSharing(null)}
          onChanged={() => refresh()}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete “${deleting?.title}”?`}
        confirmLabel="Delete report"
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          const r = deleting!;
          setDeleting(null);
          setError(null);
          try {
            await apiFetch(`/handover-reports/${r.id}`, { method: 'DELETE' });
            setNotice('The report was deleted and its share links stopped working.');
            refresh();
          } catch (e) {
            setError(e instanceof ApiClientError ? e.message : 'Please try again.');
          }
        }}
      >
        Any links you shared stop working right away.
      </ConfirmDialog>
    </div>
  );
}

function ReportForm({
  householdId,
  pets,
  sitters,
  report,
  onSaved,
}: {
  householdId: string;
  pets: { id: string; name: string }[];
  sitters: { id: string; label: string }[];
  report?: HandoverReportDto;
  onSaved: (r: HandoverReportDto) => void;
}) {
  const [petIds, setPetIds] = useState<string[]>(report?.petIds ?? pets.map((p) => p.id));
  const [sections, setSections] = useState<Record<string, { included: boolean; text: string }>>(
    Object.fromEntries(
      HANDOVER_SECTIONS.map((k) => [
        k,
        { included: report?.sections[k]?.included ?? true, text: report?.sections[k]?.text ?? '' },
      ]),
    ),
  );
  const { submit, pending, fieldErrors, formError } = useSubmit(handoverSchema, (input) =>
    report
      ? apiFetch<HandoverReportDto>(`/handover-reports/${report.id}`, {
          method: 'PATCH',
          body: input,
        })
      : apiFetch<HandoverReportDto>('/handover-reports', { body: { ...input, householdId } }),
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const r = await submit({
          title: String(f.get('title') ?? ''),
          petIds,
          sections: Object.fromEntries(
            Object.entries(sections).map(([k, v]) => [
              k,
              { included: v.included, text: v.text.trim() || null },
            ]),
          ),
          sitterAccessId: String(f.get('sitterAccessId') ?? '') || null,
          validFrom: String(f.get('validFrom') ?? '') || null,
          validUntil: String(f.get('validUntil') ?? '') || null,
        });
        if (r) onSaved(r);
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <TextField
        label="Title"
        name="title"
        defaultValue={report?.title ?? ''}
        placeholder="e.g. Thanksgiving week with Biscuit"
        error={fieldErrors.title}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Covers from (optional)"
          name="validFrom"
          type="date"
          defaultValue={report?.validFrom ?? ''}
          error={fieldErrors.validFrom}
        />
        <TextField
          label="Until (optional)"
          name="validUntil"
          type="date"
          defaultValue={report?.validUntil ?? ''}
          error={fieldErrors.validUntil}
        />
      </div>
      {sitters.length > 0 && (
        <SelectField
          label="Include a sitter’s instructions"
          name="sitterAccessId"
          defaultValue={report?.sitterAccessId ?? ''}
        >
          <option value="">None</option>
          {sitters.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
      )}
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold text-ink">Pets</legend>
        {pets.map((p) => (
          <CheckboxField
            key={p.id}
            label={p.name}
            checked={petIds.includes(p.id)}
            onChange={(e) =>
              setPetIds((ids) =>
                e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id),
              )
            }
          />
        ))}
        {fieldErrors.petIds && (
          <p className="text-sm font-medium text-danger">{fieldErrors.petIds}</p>
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold text-ink">Sections</legend>
        <p className="text-sm text-muted">
          Each section is filled in from your records. Add your own words underneath — they go in
          right after.
        </p>
        {HANDOVER_SECTIONS.map((k) => (
          <div key={k} className="rounded-lg border border-line p-3">
            <CheckboxField
              label={
                <span>
                  <span className="font-semibold">{HANDOVER_SECTION_LABEL[k]}</span>
                  {SECTION_HINT[k] && (
                    <span className="block text-sm text-muted">{SECTION_HINT[k]}</span>
                  )}
                </span>
              }
              checked={sections[k]!.included}
              onChange={(e) =>
                setSections((s) => ({ ...s, [k]: { ...s[k]!, included: e.target.checked } }))
              }
            />
            {sections[k]!.included && (
              <div className="mt-2 pl-8">
                <TextAreaField
                  label={`Your notes for ${HANDOVER_SECTION_LABEL[k].toLowerCase()}`}
                  rows={2}
                  value={sections[k]!.text}
                  onChange={(e) =>
                    setSections((s) => ({ ...s, [k]: { ...s[k]!, text: e.target.value } }))
                  }
                />
              </div>
            )}
          </div>
        ))}
      </fieldset>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {report ? 'Save changes' : 'Create report'}
        </Button>
      </div>
    </form>
  );
}

export function HandoverContentView({ content }: { content: HandoverContentView }) {
  return (
    <article className="flex flex-col gap-6 text-[15px] leading-6 text-ink">
      <header>
        <h2 className="text-2xl font-bold tracking-tight">{content.title}</h2>
        <p className="text-muted">
          {content.householdName}
          {content.validFrom &&
            content.validUntil &&
            ` · ${shortDate(content.validFrom)} – ${shortDate(content.validUntil)}`}{' '}
          · prepared {content.generatedAt}
        </p>
      </header>
      {content.sections.map((s) => (
        <section key={s.key} aria-labelledby={`ho-${s.key}`}>
          <h3 id={`ho-${s.key}`} className="mb-2 border-b border-line pb-1 text-lg font-bold">
            {s.label}
          </h3>
          {s.text && <p className="mb-2 whitespace-pre-wrap">{s.text}</p>}
          {s.items.length > 0 ? (
            <ul className="list-disc space-y-1 pl-5">
              {s.items.map((it, i) => (
                <li key={i} className="whitespace-pre-wrap">
                  {it}
                </li>
              ))}
            </ul>
          ) : (
            !s.text && <p className="text-muted">Nothing recorded yet.</p>
          )}
        </section>
      ))}
    </article>
  );
}

function PreviewDialog({ report, onClose }: { report: HandoverReportDto; onClose: () => void }) {
  const [content, setContent] = useState<HandoverContentView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiFetch<HandoverContentView>(`/handover-reports/${report.id}/content`)
      .then((c) => !cancelled && setContent(c))
      .catch(
        (e) =>
          !cancelled &&
          setError(e instanceof ApiClientError ? e.message : 'Could not load the report.'),
      );
    return () => {
      cancelled = true;
    };
  }, [report.id]);
  return (
    <Dialog
      open
      wide
      title="Preview"
      onClose={onClose}
      description="This is what a sitter sees from a share link or the PDF."
    >
      {error && <Alert tone="danger">{error}</Alert>}
      {!content && !error && <p className="text-muted">Building the report…</p>}
      {content && <HandoverContentView content={content} />}
      <div className="mt-6 flex justify-end gap-2">
        <a
          href={`/api/v1/handover-reports/${report.id}/content?format=pdf`}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-5 font-semibold text-ink hover:bg-surface-muted"
        >
          <Download className="size-4" aria-hidden /> Download PDF
        </a>
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}

function ShareDialog({
  report,
  timezone,
  onClose,
  onChanged,
}: {
  report: HandoverReportDto;
  timezone: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [created, setCreated] = useState<ShareLinkDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const nowMs = useNow();
  const { submit, pending, fieldErrors, formError } = useSubmit(shareLinkCreateSchema, (input) =>
    apiFetch<ShareLinkDto>(`/handover-reports/${report.id}/share`, { body: input }),
  );
  const links = report.shareLinks;
  return (
    <Dialog
      open
      title={`Share “${report.title}”`}
      onClose={onClose}
      description="A private link to a copy of the report as it is right now. Anyone with the link (and the passcode, if you set one) can open it until it expires or you turn it off."
    >
      <div className="flex flex-col gap-5">
        {error && <Alert tone="danger">{error}</Alert>}
        {created ? (
          <div className="flex flex-col gap-3">
            <Alert tone="success" title="Link ready">
              Works until {dateTimeIn(created.expiresAt, timezone)}
              {created.hasPasscode ? ' and needs the passcode you chose.' : '.'} Send it by text,
              email or any messaging app.
            </Alert>
            <CopyLink url={created.url!} label="Share link" />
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
              const r = await submit({
                expiresInDays: Number(f.get('expiresInDays') ?? 14),
                passcode: String(f.get('passcode') ?? '').trim() || null,
                allowDownloads: f.get('allowDownloads') === 'on',
              });
              if (r) {
                setCreated(r);
                onChanged();
              }
            }}
          >
            {formError && <Alert tone="danger">{formError.message}</Alert>}
            <SelectField label="Link expires in" name="expiresInDays" defaultValue="14">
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
              hint="Share it separately — by voice or a different message."
              error={fieldErrors.passcode}
            />
            <CheckboxField name="allowDownloads" label="Let them download a PDF" defaultChecked />
            <div className="flex justify-end">
              <Button type="submit" loading={pending}>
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
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className={off ? 'text-muted' : 'text-ink'}>
                      {l.revokedAt
                        ? 'Turned off'
                        : expired
                          ? 'Expired'
                          : `Until ${dateTimeIn(l.expiresAt, timezone)}`}{' '}
                      · {l.hasPasscode ? 'passcode' : 'no passcode'} · opened {l.accessCount} time
                      {l.accessCount === 1 ? '' : 's'}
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
                            onClose();
                          } catch (e) {
                            setError(e instanceof ApiClientError ? e.message : 'Please try again.');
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
  );
}
