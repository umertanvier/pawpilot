'use client';
import { AlertTriangle, Check, Pencil, Undo2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABEL,
  FIELD_LABEL,
  ITEM_FIELD_LABEL,
  LIST_ITEM_FIELDS,
  LIST_KINDS,
  LIST_LABEL,
  SAFETY_COPY,
  type ContactDto,
  type DocumentDto,
  type ExtractedField,
  type FieldKey,
  type ListKind,
  type ReviewAction,
} from '@pawpilot/shared';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { PageViewer } from './page-viewer';
import { ConfidenceBadge } from './status-chip';

type Decision = { action: ReviewAction; value?: string };

const GROUPS: { title: string; keys: FieldKey[] }[] = [
  { title: 'Clinic and dates', keys: ['clinic_name', 'clinic_phone', 'clinic_address', 'provider_name', 'document_date', 'visit_date'] },
  { title: 'Weight', keys: ['patient_weight'] },
  { title: 'Costs', keys: ['subtotal', 'tax', 'discount', 'total', 'amount_paid', 'balance_due', 'payment_terms', 'exclusions'] },
  { title: 'Insurance', keys: ['insurance_provider', 'insurance_policy_number', 'insurance_claim_number'] },
];

function FieldRow({
  path,
  label,
  field,
  decision,
  error,
  onDecide,
  onPage,
}: {
  path: string;
  label: string;
  field: ExtractedField;
  decision: Decision | undefined;
  error?: string;
  onDecide: (d: Decision | undefined) => void;
  onPage: (p: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(decision?.value ?? field.value ?? '');
  const shown = decision?.action === 'corrected' ? decision.value : field.value;
  const state = decision?.action;
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border p-3 ${
        state === 'rejected'
          ? 'border-line bg-surface-muted/60 opacity-70'
          : field.needsReview && !state
            ? 'border-warning/40 bg-warning-bg/50'
            : state
              ? 'border-success/30 bg-success-bg/40'
              : 'border-line bg-surface'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">{label}</span>
        <ConfidenceBadge confidence={field.confidence} />
        {field.page && (
          <button type="button" onClick={() => onPage(field.page!)} className="text-xs font-semibold text-primary-strong underline">
            Show page {field.page}
          </button>
        )}
      </div>
      {editing ? (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            onDecide({ action: draft.trim() === field.value ? 'confirmed' : 'corrected', value: draft.trim() });
            setEditing(false);
          }}
        >
          <label className="sr-only" htmlFor={`f-${path}`}>
            {label}
          </label>
          <input
            id={`f-${path}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="min-h-10 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-[15px]"
            autoFocus
          />
          <Button size="sm" type="submit">
            Save
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <p className={`text-[16px] font-semibold text-ink ${state === 'rejected' ? 'line-through' : ''}`}>{shown}</p>
      )}
      {field.quote && field.quote !== shown && (
        <p className="text-sm text-muted">
          On the document: “{field.quote}”
        </p>
      )}
      {field.needsReview && field.reason && !state && (
        <p className="flex items-start gap-1.5 text-sm font-medium text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {field.reason}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {!editing && (
        <div className="flex flex-wrap items-center gap-2">
          {state ? (
            <>
              <span className="text-sm font-semibold text-ink">
                {state === 'confirmed' ? 'Confirmed' : state === 'corrected' ? 'Corrected' : 'Won’t be saved'}
              </span>
              <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" aria-hidden />} onClick={() => onDecide(undefined)}>
                Undo
              </Button>
            </>
          ) : (
            <>
              <Button size="sm" variant="secondary" icon={<Check className="size-4" aria-hidden />} onClick={() => onDecide({ action: 'confirmed' })}>
                Correct
              </Button>
              <Button size="sm" variant="ghost" icon={<Pencil className="size-4" aria-hidden />} onClick={() => { setDraft(field.value ?? ''); setEditing(true); }}>
                Fix
              </Button>
              <Button size="sm" variant="ghost" icon={<X className="size-4" aria-hidden />} onClick={() => onDecide({ action: 'rejected' })}>
                Remove
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function ReviewForm({
  doc,
  contacts,
  petName,
  canEditPet,
}: {
  doc: DocumentDto;
  contacts: ContactDto[];
  petName: string;
  canEditPet: boolean;
}) {
  const router = useRouter();
  const ext = doc.extraction!;
  const [page, setPage] = useState(1);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [type, setType] = useState<string>(ext.classifiedType ?? '');
  const [typeDecided, setTypeDecided] = useState(false);
  const [clinicAction, setClinicAction] = useState<'create' | 'link' | 'skip'>('skip');
  const [clinicContact, setClinicContact] = useState(contacts[0]?.id ?? '');
  const [addWeight, setAddWeight] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const all = useMemo(() => {
    const out: { path: string; field: ExtractedField }[] = [];
    for (const [k, f] of Object.entries(ext.fields)) if (f) out.push({ path: `fields.${k}`, field: f });
    for (const kind of LIST_KINDS)
      (ext.lists[kind] ?? []).forEach((item, i) => {
        for (const [k, f] of Object.entries(item)) out.push({ path: `${kind}.${i}.${k}`, field: f });
      });
    return out;
  }, [ext]);
  const decide = (path: string, d: Decision | undefined) =>
    setDecisions((s) => {
      const n = { ...s };
      if (d) n[path] = d;
      else delete n[path];
      return n;
    });
  const pending = all.filter((x) => !decisions[x.path]);
  const easy = pending.filter((x) => !x.field.needsReview);
  const counts = {
    confirmed: Object.values(decisions).filter((d) => d.action === 'confirmed').length,
    corrected: Object.values(decisions).filter((d) => d.action === 'corrected').length,
    rejected: Object.values(decisions).filter((d) => d.action === 'rejected').length,
  };
  const clinicName =
    decisions['fields.clinic_name']?.action === 'corrected'
      ? decisions['fields.clinic_name'].value
      : ext.fields.clinic_name?.value;
  const clinicConfirmed = ['confirmed', 'corrected'].includes(decisions['fields.clinic_name']?.action ?? '');
  const weightConfirmed = ['confirmed', 'corrected'].includes(decisions['fields.patient_weight']?.action ?? '');

  async function save() {
    setSaving(true);
    setError(null);
    setFieldErrors({});
    const list = Object.entries(decisions).map(([path, d]) => ({ path, action: d.action, value: d.value }));
    if (typeDecided && type)
      list.push(type === ext.classifiedType ? { path: 'type', action: 'confirmed', value: undefined } : { path: 'type', action: 'corrected', value: type });
    try {
      await apiFetch(`/documents/${doc.id}/review`, {
        body: {
          extractionId: ext.id,
          decisions: list,
          clinic: clinicAction === 'link' ? { action: 'link', contactId: clinicContact } : { action: clinicConfirmed ? clinicAction : 'skip' },
          addWeight,
        },
      });
      router.replace(`/inbox/${doc.id}?reviewed=1`);
      router.refresh();
    } catch (e) {
      if (e instanceof ApiClientError) {
        setFieldErrors(e.fields);
        setError(e.message);
      } else setError('Your review wasn’t saved. Please try again.');
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-6 lg:self-start">
        <PageViewer docId={doc.id} title={doc.title} pageCount={doc.pageCount ?? 1} page={page} onPageChange={setPage} compact />
      </div>

      <div className="flex flex-col gap-5">
        <Alert tone="info">{SAFETY_COPY.aiUnconfirmed} Only what you mark as correct or fix is saved.</Alert>
        {ext.validationIssues.length > 0 && (
          <Alert tone="warning" title="Please check carefully">
            <ul className="list-disc pl-5">
              {ext.validationIssues.map((i, n) => (
                <li key={n}>{i.message}</li>
              ))}
            </ul>
          </Alert>
        )}

        <section aria-labelledby="type-title" className="flex flex-col gap-2 rounded-xl bg-surface p-4 shadow-card">
          <h2 id="type-title" className="text-base font-bold text-ink">
            What kind of document is this?
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="doc-type">
              Document type
            </label>
            <select
              id="doc-type"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setTypeDecided(true);
              }}
              className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px]"
            >
              <option value="">Choose a type</option>
              {DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {DOCUMENT_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            {ext.typeConfidence != null && <ConfidenceBadge confidence={ext.typeConfidence} />}
            {!typeDecided ? (
              <Button size="sm" variant="secondary" icon={<Check className="size-4" aria-hidden />} onClick={() => setTypeDecided(true)} disabled={!type}>
                Correct
              </Button>
            ) : (
              <span className="text-sm font-semibold text-success">Decided</span>
            )}
          </div>
        </section>

        {easy.length > 0 && (
          <Button
            variant="secondary"
            className="self-start"
            onClick={() => setDecisions((s) => ({ ...s, ...Object.fromEntries(easy.map((x) => [x.path, { action: 'confirmed' as const }])) }))}
          >
            Mark the {easy.length} high-confidence detail{easy.length === 1 ? '' : 's'} as correct
          </Button>
        )}

        {GROUPS.map((g) => {
          const keys = g.keys.filter((k) => ext.fields[k]);
          if (!keys.length) return null;
          return (
            <section key={g.title} aria-label={g.title} className="flex flex-col gap-2">
              <h2 className="text-base font-bold text-ink">{g.title}</h2>
              {keys.map((k) => (
                <FieldRow
                  key={k}
                  path={`fields.${k}`}
                  label={FIELD_LABEL[k]}
                  field={ext.fields[k]!}
                  decision={decisions[`fields.${k}`]}
                  error={fieldErrors[`fields.${k}`]}
                  onDecide={(d) => decide(`fields.${k}`, d)}
                  onPage={setPage}
                />
              ))}
              {g.title === 'Clinic and dates' && ext.fields.clinic_name && (
                <fieldset className="flex flex-col gap-2 rounded-lg bg-surface-muted/60 p-3">
                  <legend className="text-sm font-semibold text-ink">Save the clinic?</legend>
                  {!clinicConfirmed && <p className="text-sm text-muted">Mark the clinic name as correct first.</p>}
                  <label className="flex items-center gap-2 text-[15px]">
                    <input type="radio" name="clinic" checked={clinicAction === 'create'} disabled={!clinicConfirmed} onChange={() => setClinicAction('create')} />
                    Add “{clinicName}” to Vets and contacts
                  </label>
                  {contacts.length > 0 && (
                    <label className="flex flex-wrap items-center gap-2 text-[15px]">
                      <input type="radio" name="clinic" checked={clinicAction === 'link'} onChange={() => setClinicAction('link')} />
                      It’s one I already have:
                      <select
                        aria-label="Existing contact"
                        value={clinicContact}
                        onChange={(e) => {
                          setClinicContact(e.target.value);
                          setClinicAction('link');
                        }}
                        className="min-h-10 rounded-md border border-line bg-surface px-2 text-[15px]"
                      >
                        {contacts.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="flex items-center gap-2 text-[15px]">
                    <input type="radio" name="clinic" checked={clinicAction === 'skip'} onChange={() => setClinicAction('skip')} />
                    Don’t save the clinic
                  </label>
                </fieldset>
              )}
              {g.title === 'Weight' && weightConfirmed && canEditPet && (
                <label className="flex items-center gap-2 text-[15px] text-ink">
                  <input type="checkbox" className="size-5" checked={addWeight} onChange={(e) => setAddWeight(e.target.checked)} />
                  Add to {petName}’s weight history
                </label>
              )}
            </section>
          );
        })}

        {LIST_KINDS.map((kind: ListKind) => {
          const items = ext.lists[kind];
          if (!items?.length) return null;
          return (
            <section key={kind} aria-label={LIST_LABEL[kind]} className="flex flex-col gap-3">
              <h2 className="text-base font-bold text-ink">{LIST_LABEL[kind]}</h2>
              {kind === 'medications' && (
                <p className="text-sm text-muted">Doses and instructions are shown exactly as written. Always follow your vet’s instructions.</p>
              )}
              {items.map((item, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-xl bg-surface p-3 shadow-card">
                  {LIST_ITEM_FIELDS[kind]
                    .filter((k) => item[k])
                    .map((k) => (
                      <FieldRow
                        key={k}
                        path={`${kind}.${i}.${k}`}
                        label={ITEM_FIELD_LABEL[k] ?? k}
                        field={item[k]!}
                        decision={decisions[`${kind}.${i}.${k}`]}
                        error={fieldErrors[`${kind}.${i}.${k}`]}
                        onDecide={(d) => decide(`${kind}.${i}.${k}`, d)}
                        onPage={setPage}
                      />
                    ))}
                </div>
              ))}
            </section>
          );
        })}

        {all.length === 0 && <Alert tone="info">PawPilot didn’t find details to pull out. You can still set the type and keep the document.</Alert>}

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t border-line bg-bg/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:px-4">
          {error && <Alert tone="danger">{error}</Alert>}
          <p className="text-sm text-ink" aria-live="polite">
            {counts.confirmed} correct · {counts.corrected} fixed · {counts.rejected} removed ·{' '}
            <strong>{pending.length} not decided (won’t be saved)</strong>
          </p>
          <Button onClick={save} loading={saving} disabled={!typeDecided && counts.confirmed + counts.corrected + counts.rejected === 0}>
            Save my review
          </Button>
        </div>
      </div>
    </div>
  );
}
