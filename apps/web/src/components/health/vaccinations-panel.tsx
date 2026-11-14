'use client';
import { Pencil, Plus, Syringe, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  COMMON_VACCINES,
  PROVENANCE_LABEL,
  formatDateUS,
  vaccinationCreateSchema,
  type ContactDto,
  type VaccinationDto,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';
import { EmptyState } from '../ui/empty-state';
import { CheckboxField, SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { DocumentSelect, ProvenanceBadge, StatusPill, type DocOption } from './bits';

export function VaccinationsPanel({
  petId,
  petName,
  species,
  items,
  contacts,
  documents,
  canEdit,
  today,
}: {
  petId: string;
  petName: string;
  species: 'dog' | 'cat';
  items: VaccinationDto[];
  contacts: ContactDto[];
  documents: DocOption[];
  canEdit: boolean;
  today: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<VaccinationDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<VaccinationDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[60ch] text-[15px] text-muted">
          Next due dates come only from you or from a document you confirmed — PawPilot never
          estimates them.
        </p>
        {canEdit && (
          <Button
            size="sm"
            icon={<Plus className="size-4" aria-hidden />}
            onClick={() => setEditing('new')}
          >
            Add vaccination
          </Button>
        )}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {items.length === 0 ? (
        <EmptyState
          icon={<Syringe className="size-5" aria-hidden />}
          title={`No vaccinations recorded for ${petName}`}
        >
          Add them from a vaccination certificate, or upload the certificate to the Care Inbox and
          confirm what PawPilot reads.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-xl bg-surface shadow-card">
          {items.map((v) => (
            <li key={v.id} className="flex flex-wrap items-start gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{v.vaccineName}</p>
                <p className="text-[15px] text-muted">
                  Given {formatDateUS(v.administeredOn)}
                  {v.clinicName ? ` · ${v.clinicName}` : ''}
                  {v.lotNumber ? ` · Lot ${v.lotNumber}` : ''}
                </p>
                <p className="mt-1 text-[15px]">
                  {v.nextDueOn ? (
                    <>
                      Next due <strong>{formatDateUS(v.nextDueOn)}</strong>
                      <span className="text-sm text-muted">
                        {' '}
                        (
                        {v.nextDueProvenance === 'document_confirmed'
                          ? 'from a document you confirmed'
                          : 'date you entered'}
                        )
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">No next due date entered</span>
                  )}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <ProvenanceBadge provenance={v.provenance} />
                  {v.sourceDocumentId && (
                    <Link
                      href={`/inbox/${v.sourceDocumentId}`}
                      className="text-xs font-semibold text-primary-strong hover:underline"
                    >
                      View document
                    </Link>
                  )}
                </div>
              </div>
              {v.nextDueOn && <StatusPill status={v.dueStatus} />}
              {v.canEdit && (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(v)}
                    className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
                  >
                    <Pencil className="size-4" aria-hidden />
                    <span className="sr-only">Edit {v.vaccineName}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleting(v)}
                    className="grid size-10 place-items-center rounded-md hover:bg-surface-muted"
                  >
                    <Trash2 className="size-4" aria-hidden />
                    <span className="sr-only">Delete {v.vaccineName}</span>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={editing !== null}
        title={editing === 'new' ? 'Add a vaccination' : 'Edit vaccination'}
        description={
          editing !== 'new' && editing?.provenance === 'document_confirmed'
            ? `${PROVENANCE_LABEL.document_confirmed}. Your changes are saved as yours.`
            : undefined
        }
        onClose={() => setEditing(null)}
      >
        {editing !== null && (
          <VaccinationForm
            petId={petId}
            species={species}
            contacts={contacts}
            documents={documents}
            today={today}
            vac={editing === 'new' ? undefined : editing}
            onSaved={() => {
              setEditing(null);
              router.refresh();
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.vaccineName ?? 'this vaccination'}?`}
        confirmLabel="Delete"
        loading={busy}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await apiFetch(`/vaccinations/${deleting!.id}`, { method: 'DELETE' });
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
            setDeleting(null);
          }
        }}
      >
        Its due-date reminder is removed too.
      </ConfirmDialog>
    </div>
  );
}

function VaccinationForm({
  petId,
  species,
  contacts,
  documents,
  today,
  vac,
  onSaved,
}: {
  petId: string;
  species: 'dog' | 'cat';
  contacts: ContactDto[];
  documents: DocOption[];
  today: string;
  vac?: VaccinationDto;
  onSaved: () => void;
}) {
  const [remind, setRemind] = useState(Boolean(vac?.reminderId) || !vac);
  const { submit, pending, fieldErrors, formError } = useSubmit(
    vaccinationCreateSchema,
    (input) => {
      if (vac) {
        const { petId: _p, ...patch } = input;
        void _p;
        return apiFetch(`/vaccinations/${vac.id}`, { method: 'PATCH', body: patch });
      }
      return apiFetch('/vaccinations', { body: input });
    },
  );
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const str = (k: string) => String(f.get(k) ?? '').trim() || null;
        const ok = await submit({
          petId,
          vaccineName: str('vaccineName') ?? '',
          administeredOn: str('administeredOn') ?? '',
          nextDueOn: str('nextDueOn'),
          clinicContactId: str('clinicContactId'),
          lotNumber: str('lotNumber'),
          notes: str('notes'),
          sourceDocumentId: documents.length
            ? str('sourceDocumentId')
            : (vac?.sourceDocumentId ?? null),
          remind,
          remindDaysBefore: Number(f.get('remindDaysBefore') ?? 14),
        });
        if (ok) onSaved();
      }}
    >
      {formError && <Alert tone="danger">{formError.message}</Alert>}
      <TextField
        label="Vaccine"
        name="vaccineName"
        list="common-vaccines"
        defaultValue={vac?.vaccineName}
        placeholder="e.g. Rabies"
        error={fieldErrors.vaccineName}
      />
      <datalist id="common-vaccines">
        {COMMON_VACCINES[species].map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Date given"
          name="administeredOn"
          type="date"
          max={today}
          defaultValue={vac?.administeredOn}
          error={fieldErrors.administeredOn}
        />
        <TextField
          label="Next due (optional)"
          name="nextDueOn"
          type="date"
          defaultValue={vac?.nextDueOn ?? ''}
          hint="Only a date from your vet or the certificate."
          error={fieldErrors.nextDueOn}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Clinic (optional)"
          name="clinicContactId"
          defaultValue={vac?.clinicContactId ?? ''}
        >
          <option value="">Not chosen</option>
          {contacts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Lot number (optional)"
          name="lotNumber"
          defaultValue={vac?.lotNumber ?? ''}
          error={fieldErrors.lotNumber}
        />
      </div>
      <TextAreaField
        label="Notes (optional)"
        name="notes"
        rows={2}
        defaultValue={vac?.notes ?? ''}
        error={fieldErrors.notes}
      />
      <DocumentSelect
        label="Certificate or record (optional)"
        name="sourceDocumentId"
        documents={documents}
        defaultValue={vac?.sourceDocumentId}
      />
      <CheckboxField
        label="Remind me before the next due date"
        checked={remind}
        onChange={(e) => setRemind(e.target.checked)}
      />
      {remind && (
        <SelectField label="How early" name="remindDaysBefore" defaultValue="14">
          <option value="0">On the day</option>
          <option value="7">1 week before (and on the day)</option>
          <option value="14">2 weeks before (and on the day)</option>
          <option value="30">1 month before (and on the day)</option>
        </SelectField>
      )}
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {vac ? 'Save changes' : 'Add vaccination'}
        </Button>
      </div>
    </form>
  );
}
