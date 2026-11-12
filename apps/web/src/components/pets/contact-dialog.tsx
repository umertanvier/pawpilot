'use client';
import { useEffect, useRef } from 'react';
import {
  CONTACT_KINDS,
  CONTACT_KIND_LABEL,
  contactInputSchema,
  type ContactDto,
  type ContactKind,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { SelectField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';

/** Add or edit a vet / contact. Used from the pet form and the contacts page. */
export function ContactDialog({
  open,
  contact,
  defaultKind = 'vet_clinic',
  onSaved,
  onClose,
}: {
  open: boolean;
  contact?: ContactDto | null;
  defaultKind?: ContactKind;
  onSaved: (c: ContactDto) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { submit, pending, fieldErrors, formError } = useSubmit(contactInputSchema, (input) =>
    contact
      ? apiFetch<ContactDto>(`/contacts/${contact.id}`, { method: 'PUT', body: input })
      : apiFetch<ContactDto>('/contacts', { body: input }),
  );
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="contact-title"
      className="m-auto max-h-[92dvh] w-[min(94vw,560px)] overflow-y-auto rounded-xl bg-surface p-0 text-ink shadow-raised backdrop:bg-black/40"
    >
      {open && (
        <form
          noValidate
          className="flex flex-col gap-4 p-6"
          onSubmit={async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const f = new FormData(e.currentTarget);
            const v = (k: string) => String(f.get(k) ?? '');
            const saved = await submit({
              kind: v('kind'),
              name: v('name'),
              organization: v('organization') || null,
              phone: v('phone'),
              afterHoursPhone: v('afterHoursPhone'),
              email: v('email'),
              website: v('website'),
              address: v('address') || null,
              notes: v('notes') || null,
            });
            if (saved) onSaved(saved);
          }}
        >
          <h2 id="contact-title" className="text-xl font-bold tracking-tight">
            {contact ? 'Edit contact' : 'Add a contact'}
          </h2>
          {formError && <Alert tone="danger">{formError.message}</Alert>}
          <SelectField
            label="Type"
            name="kind"
            defaultValue={contact?.kind ?? defaultKind}
            error={fieldErrors.kind}
          >
            {CONTACT_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONTACT_KIND_LABEL[k]}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Name"
            name="name"
            defaultValue={contact?.name ?? ''}
            error={fieldErrors.name}
            hint="Clinic name, or the person’s name."
          />
          <TextField
            label="Organization or vet name (optional)"
            name="organization"
            defaultValue={contact?.organization ?? ''}
            error={fieldErrors.organization}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Phone"
              name="phone"
              type="tel"
              defaultValue={contact?.phone ?? ''}
              error={fieldErrors.phone}
            />
            <TextField
              label="After-hours phone"
              name="afterHoursPhone"
              type="tel"
              defaultValue={contact?.afterHoursPhone ?? ''}
              error={fieldErrors.afterHoursPhone}
            />
          </div>
          <TextField
            label="Email (optional)"
            name="email"
            type="email"
            defaultValue={contact?.email ?? ''}
            error={fieldErrors.email}
          />
          <TextField
            label="Website (optional)"
            name="website"
            type="url"
            placeholder="https://"
            defaultValue={contact?.website ?? ''}
            error={fieldErrors.website}
          />
          <TextField
            label="Address (optional)"
            name="address"
            defaultValue={contact?.address ?? ''}
            error={fieldErrors.address}
          />
          <TextAreaField
            label="Notes (optional)"
            name="notes"
            rows={2}
            defaultValue={contact?.notes ?? ''}
            error={fieldErrors.notes}
          />
          <div className="mt-2 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {contact ? 'Save contact' : 'Add contact'}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
