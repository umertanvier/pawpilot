'use client';
import { BellRing, ClipboardList, Download, ExternalLink, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABEL,
  APP_DOC_ROLES,
  APP_DOC_ROLE_LABEL,
  BILL_COPY,
  centsToInput,
  formatMoney,
  parseMoneyToCents,
  type AppDocRole,
  type ApplicationDto,
  type ApplicationStatus,
} from '@pawpilot/shared';
import { apiFetch, ApiClientError } from '@/lib/api-client';
import { longDate, shortDate } from '@/lib/format';
import { Alert } from '../ui/alert';
import { Button, ButtonLink } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { DocumentChooser, Fact, MoneyField, SourceTag } from '../money/bits';

export function ApplicationsHome({
  applications,
  pets,
}: {
  applications: ApplicationDto[];
  pets: { id: string; name: string }[];
}) {
  const [adding, setAdding] = useState(false);
  const year = new Date().getFullYear();
  const open = applications.filter(
    (a) => !['approved', 'denied', 'withdrawn', 'closed'].includes(a.status),
  );
  const done = applications.filter((a) => !open.includes(a));
  const row = (a: ApplicationDto) => (
    <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link
          href={`/vet-bills/applications/${a.id}`}
          className="block truncate text-[15px] font-semibold hover:underline"
        >
          {a.program.name}
        </Link>
        <p className="text-sm text-muted">
          {a.petName ?? 'Household'} · {a.checklist.filter((c) => c.done).length} of{' '}
          {a.checklist.length} steps done
          {a.followUpOn ? ` · follow up ${shortDate(a.followUpOn, year)}` : ''}
        </p>
      </div>
      <SourceTag>{APPLICATION_STATUS_LABEL[a.status]}</SourceTag>
    </li>
  );
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader
          title="Applications for financial help"
          description={BILL_COPY.neverSubmits}
          action={
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/vet-bills/assistance" size="sm" variant="secondary">
                Find programs
              </ButtonLink>
              <Button
                size="sm"
                onClick={() => setAdding(true)}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Track another program
              </Button>
            </div>
          }
        />
        {applications.length === 0 ? (
          <EmptyState
            icon={<ClipboardList className="size-5" aria-hidden />}
            title="Nothing tracked yet"
          >
            Save a program from the Assistance Finder, or add one you found yourself, to keep its
            checklist, documents and follow-up date in one place.
          </EmptyState>
        ) : (
          <>
            {open.length > 0 && (
              <ul className="flex flex-col divide-y divide-line">{open.map(row)}</ul>
            )}
            {done.length > 0 && (
              <>
                <h3 className="mb-1 mt-5 text-sm font-semibold text-muted">Finished</h3>
                <ul className="flex flex-col divide-y divide-line">{done.map(row)}</ul>
              </>
            )}
          </>
        )}
      </Card>
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Track a program that isn’t listed"
        description="For a local rescue fund, a breed club, a crowdfunding page or anything else you’re applying to."
      >
        {adding && <CustomProgramForm pets={pets} onCancel={() => setAdding(false)} />}
      </Dialog>
    </div>
  );
}

function CustomProgramForm({
  pets,
  onCancel,
}: {
  pets: { id: string; name: string }[];
  onCancel: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    name: '',
    organization: '',
    websiteUrl: '',
    phone: '',
    email: '',
    applicationRequirements: '',
    petId: pets.length === 1 ? pets[0]!.id : '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) {
      setErrors({ name: 'Enter the program’s name.' });
      return;
    }
    const url = f.websiteUrl.trim();
    const website = url ? (/^https?:\/\//.test(url) ? url : `https://${url}`) : null;
    setPending(true);
    setFormError(null);
    try {
      const a = await apiFetch<ApplicationDto>('/assistance/applications', {
        body: {
          petId: f.petId || null,
          customProgram: {
            name: f.name.trim(),
            organization: f.organization.trim() || null,
            websiteUrl: website,
            phone: f.phone.trim() || null,
            email: f.email.trim() || null,
            applicationRequirements: f.applicationRequirements.trim() || null,
          },
        },
      });
      router.push(`/vet-bills/applications/${a.id}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        const fe: Record<string, string> = {};
        for (const [k, v] of Object.entries(err.fields)) fe[k.replace('customProgram.', '')] = v;
        setErrors(fe);
        setFormError(err.message);
      } else setFormError('Couldn’t save it.');
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <TextField
        label="Program name"
        value={f.name}
        onChange={(e) => set('name', e.target.value)}
        error={errors.name}
        maxLength={160}
      />
      <TextField
        label="Organization (optional)"
        value={f.organization}
        onChange={(e) => set('organization', e.target.value)}
        maxLength={160}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Website (optional)"
          inputMode="url"
          value={f.websiteUrl}
          onChange={(e) => set('websiteUrl', e.target.value)}
          error={errors.websiteUrl}
        />
        <TextField
          label="Phone (optional)"
          inputMode="tel"
          value={f.phone}
          onChange={(e) => set('phone', e.target.value)}
          maxLength={40}
        />
        <TextField
          label="Email (optional)"
          type="email"
          value={f.email}
          onChange={(e) => set('email', e.target.value)}
          error={errors.email}
        />
        <SelectField label="Pet" value={f.petId} onChange={(e) => set('petId', e.target.value)}>
          <option value="">Not one pet</option>
          {pets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SelectField>
      </div>
      <TextAreaField
        label="What they ask for (optional)"
        rows={2}
        value={f.applicationRequirements}
        onChange={(e) => set('applicationRequirements', e.target.value)}
        maxLength={2000}
      />
      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          Start tracking
        </Button>
      </div>
    </form>
  );
}

export function ApplicationDetail({
  application: a,
  pets,
}: {
  application: ApplicationDto;
  pets: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [f, setF] = useState({
    status: a.status as ApplicationStatus,
    petId: a.petId ?? '',
    appliedOn: a.appliedOn ?? '',
    followUpOn: a.followUpOn ?? '',
    decisionOn: a.decisionOn ?? '',
    requested: centsToInput(a.amountRequestedCents),
    received: centsToInput(a.amountReceivedCents),
    contactName: a.contactName ?? '',
    contactPhone: a.contactPhone ?? '',
    contactEmail: a.contactEmail ?? '',
    notes: a.notes ?? '',
    remindFollowUp: a.remindFollowUp || !a.followUpOn,
  });
  const [checklist, setChecklist] = useState(a.checklist);
  const [newStep, setNewStep] = useState('');
  const [docs, setDocs] = useState(
    a.documents.map((d) => ({ documentId: d.documentId, role: d.role })),
  );
  const [choosing, setChoosing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'docs' | 'delete' | 'check' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const closed = ['approved', 'denied', 'withdrawn', 'closed'].includes(f.status);

  async function patch(body: object, what: 'save' | 'check') {
    setBusy(what);
    setError(null);
    try {
      await apiFetch<ApplicationDto>(`/assistance/applications/${a.id}`, { method: 'PATCH', body });
      if (what === 'save') setNotice('Saved.');
      router.refresh();
      return true;
    } catch (e) {
      if (e instanceof ApiClientError) {
        setErrors(e.fields);
        setError(e.message);
      } else setError('Couldn’t save.');
      return false;
    } finally {
      setBusy(null);
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const requested = f.requested.trim() ? parseMoneyToCents(f.requested) : null;
    const received = f.received.trim() ? parseMoneyToCents(f.received) : null;
    if (f.requested.trim() && requested === null) errs.requested = 'Enter an amount like 500.';
    if (f.received.trim() && received === null) errs.received = 'Enter an amount like 250.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    await patch(
      {
        status: f.status,
        petId: f.petId || null,
        appliedOn: f.appliedOn || null,
        followUpOn: f.followUpOn || null,
        decisionOn: f.decisionOn || null,
        amountRequestedCents: requested,
        amountReceivedCents: received,
        contactName: f.contactName || null,
        contactPhone: f.contactPhone || null,
        contactEmail: f.contactEmail || null,
        notes: f.notes || null,
        remindFollowUp: f.remindFollowUp,
      },
      'save',
    );
  }
  async function saveChecklist(next: typeof checklist) {
    setChecklist(next);
    await patch({ checklist: next }, 'check');
  }
  async function saveDocs() {
    setBusy('docs');
    setError(null);
    try {
      await apiFetch(`/assistance/applications/${a.id}/documents`, {
        method: 'PUT',
        body: { documents: docs },
      });
      setChoosing(false);
      setNotice('Documents saved.');
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t save the documents.');
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    setBusy('delete');
    try {
      await apiFetch(`/assistance/applications/${a.id}`, { method: 'DELETE' });
      router.push('/vet-bills/applications');
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : 'Couldn’t delete it.');
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">{a.program.name}</h2>
            {a.program.organization && (
              <p className="text-[15px] text-muted">{a.program.organization}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <SourceTag>{APPLICATION_STATUS_LABEL[a.status]}</SourceTag>
              {a.program.fromDirectory ? (
                a.program.lastVerifiedAt && (
                  <SourceTag>
                    From the directory · checked {longDate(a.program.lastVerifiedAt.slice(0, 10))}
                  </SourceTag>
                )
              ) : (
                <SourceTag>You added this program</SourceTag>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(a.program.applicationUrl ?? a.program.websiteUrl) && (
              <a
                href={(a.program.applicationUrl ?? a.program.websiteUrl)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold hover:bg-surface-muted"
              >
                {a.program.applicationUrl ? 'How to apply' : 'Website'}{' '}
                <ExternalLink className="size-3.5" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            )}
            <a
              href={`/api/v1/assistance/applications/${a.id}/pack`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-sm font-semibold hover:bg-surface-muted"
            >
              <Download className="size-4" aria-hidden /> Application pack (PDF)
            </a>
          </div>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {a.program.phone && <Fact label="Phone">{a.program.phone}</Fact>}
          {a.program.email && <Fact label="Email">{a.program.email}</Fact>}
          {a.program.eligibility && (
            <Fact className="sm:col-span-2" label="Who it’s for">
              {a.program.eligibility}
            </Fact>
          )}
          {a.program.applicationRequirements && (
            <Fact className="sm:col-span-2" label="What they ask for">
              {a.program.applicationRequirements}
            </Fact>
          )}
        </dl>
        <p className="mt-4 text-sm text-muted">
          {BILL_COPY.assistanceChanges} {BILL_COPY.neverSubmits}
        </p>
      </Card>

      <Card>
        <CardHeader
          title="Checklist"
          description={`${checklist.filter((c) => c.done).length} of ${checklist.length} done`}
        />
        <ul className="flex flex-col gap-2">
          {checklist.map((c) => (
            <li key={c.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <CheckboxField
                  label={c.label}
                  checked={c.done}
                  disabled={!a.canEdit || busy === 'check'}
                  onChange={(e) =>
                    saveChecklist(
                      checklist.map((x) => (x.id === c.id ? { ...x, done: e.target.checked } : x)),
                    )
                  }
                />
              </div>
              {a.canEdit && (
                <button
                  type="button"
                  onClick={() => saveChecklist(checklist.filter((x) => x.id !== c.id))}
                  className="grid size-9 place-items-center rounded-md text-muted hover:bg-surface-muted"
                >
                  <Trash2 className="size-4" aria-hidden />
                  <span className="sr-only">Remove “{c.label}”</span>
                </button>
              )}
            </li>
          ))}
        </ul>
        {a.canEdit && (
          <form
            className="mt-4 flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newStep.trim()) return;
              void saveChecklist([
                ...checklist,
                { id: `s${Date.now().toString(36)}`, label: newStep.trim(), done: false },
              ]);
              setNewStep('');
            }}
          >
            <div className="min-w-0 flex-1 basis-60">
              <TextField
                label="Add a step"
                value={newStep}
                onChange={(e) => setNewStep(e.target.value)}
                maxLength={200}
              />
            </div>
            <Button type="submit" variant="secondary">
              Add step
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Documents to send"
          description="Collected into the application pack PDF. You send them yourself."
          action={
            a.canEdit &&
            !choosing && (
              <Button size="sm" variant="secondary" onClick={() => setChoosing(true)}>
                Choose documents
              </Button>
            )
          }
        />
        {choosing ? (
          <div className="flex flex-col gap-4">
            <DocumentChooser<AppDocRole>
              petId={f.petId || null}
              roles={APP_DOC_ROLES}
              roleLabels={APP_DOC_ROLE_LABEL}
              value={docs}
              onChange={setDocs}
              suggestRole={(d) =>
                d.documentType === 'vet_invoice'
                  ? 'invoice'
                  : d.documentType === 'vet_estimate' || d.documentType === 'treatment_plan'
                    ? 'estimate'
                    : d.documentType &&
                        [
                          'discharge_summary',
                          'visit_summary',
                          'lab_report',
                          'blood_test',
                          'imaging',
                        ].includes(d.documentType)
                      ? 'medical_record'
                      : 'other'
              }
            />
            <p className="text-sm text-muted">
              Need proof of income? Upload it in the Care Inbox first (it stays private to your
              household), then choose it here.
            </p>
            <div className="flex gap-3">
              <Button onClick={saveDocs} loading={busy === 'docs'}>
                Save documents
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setDocs(a.documents.map((d) => ({ documentId: d.documentId, role: d.role })));
                  setChoosing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : a.documents.length === 0 ? (
          <p className="text-[15px] text-muted">No documents chosen yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {a.documents.map((d) => (
              <li key={d.documentId} className="text-[15px]">
                <Link href={`/inbox/${d.documentId}`} className="font-semibold hover:underline">
                  {d.title}
                </Link>
                <span className="text-sm text-muted">
                  {' '}
                  · {APP_DOC_ROLE_LABEL[d.role]}
                  {d.documentDate
                    ? ` · ${shortDate(d.documentDate, new Date().getFullYear())}`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Where it stands" />
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <fieldset disabled={!a.canEdit} className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Status"
              value={f.status}
              onChange={(e) => set('status', e.target.value as ApplicationStatus)}
            >
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {APPLICATION_STATUS_LABEL[s]}
                </option>
              ))}
            </SelectField>
            <SelectField label="Pet" value={f.petId} onChange={(e) => set('petId', e.target.value)}>
              <option value="">Not one pet</option>
              {pets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Date you applied"
              type="date"
              value={f.appliedOn}
              onChange={(e) => set('appliedOn', e.target.value)}
              error={errors.appliedOn}
            />
            <TextField
              label="Follow up on"
              type="date"
              value={f.followUpOn}
              onChange={(e) => set('followUpOn', e.target.value)}
              error={errors.followUpOn}
            />
            <TextField
              label="Decision date"
              type="date"
              value={f.decisionOn}
              onChange={(e) => set('decisionOn', e.target.value)}
            />
            <div className="flex items-end pb-2">
              <CheckboxField
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <BellRing className="size-4" aria-hidden /> Remind me on the follow-up date
                  </span>
                }
                checked={f.remindFollowUp}
                disabled={closed}
                onChange={(e) => set('remindFollowUp', e.target.checked)}
              />
            </div>
            <MoneyField
              label="Amount you asked for"
              value={f.requested}
              onChange={(v) => set('requested', v)}
              error={errors.requested}
            />
            <MoneyField
              label="Amount you received"
              value={f.received}
              onChange={(v) => set('received', v)}
              error={errors.received}
            />
            <TextField
              label="Contact person (optional)"
              value={f.contactName}
              onChange={(e) => set('contactName', e.target.value)}
              maxLength={120}
            />
            <TextField
              label="Contact phone (optional)"
              value={f.contactPhone}
              onChange={(e) => set('contactPhone', e.target.value)}
              maxLength={40}
            />
            <TextField
              label="Contact email (optional)"
              type="email"
              value={f.contactEmail}
              onChange={(e) => set('contactEmail', e.target.value)}
              error={errors.contactEmail}
            />
          </fieldset>
          <TextAreaField
            label="Notes"
            rows={3}
            value={f.notes}
            onChange={(e) => set('notes', e.target.value)}
            maxLength={4000}
            disabled={!a.canEdit}
          />
          {closed && f.remindFollowUp && (
            <p className="text-sm text-muted">
              Finished applications don’t send follow-up reminders.
            </p>
          )}
          {a.amountReceivedCents != null && (
            <p className="text-[15px]">
              Received so far:{' '}
              <span className="tabular font-semibold">{formatMoney(a.amountReceivedCents)}</span>
            </p>
          )}
          {a.canEdit && (
            <div className="flex flex-wrap justify-between gap-3">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirm(true)}
                icon={<Trash2 className="size-4" aria-hidden />}
              >
                Delete
              </Button>
              <Button type="submit" loading={busy === 'save'}>
                Save
              </Button>
            </div>
          )}
        </form>
      </Card>
      <ConfirmDialog
        open={confirm}
        title="Stop tracking this application?"
        confirmLabel="Delete"
        loading={busy === 'delete'}
        onConfirm={remove}
        onClose={() => setConfirm(false)}
      >
        The checklist, notes and follow-up reminder are removed. Your documents stay in the Care
        Inbox.
      </ConfirmDialog>
    </div>
  );
}
