'use client';
import { Download, ImageDown, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cardUpdateSchema, type CardDto } from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { Card, CardHeader } from '../ui/card';
import { CheckboxField, TextField } from '../ui/field';
import { TextAreaField } from '../ui/textarea';
import { ReportContentView } from './report-view';
import { DownloadLink } from './share-dialog';

type Person = { name: string; phone: string; relation: string | null };

export function CardEditor({ initial }: { initial: CardDto }) {
  const [card, setCard] = useState(initial);
  const [people, setPeople] = useState<Person[]>(initial.emergencyContacts);
  const [saved, setSaved] = useState(false);
  const { submit, pending, fieldErrors, formError } = useSubmit(cardUpdateSchema, (input) =>
    apiFetch<CardDto>(`/pets/${card.petId}/emergency-card`, { method: 'PATCH', body: input }),
  );
  const base = `/api/v1/pets/${card.petId}/emergency-card/file`;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.1fr]">
      {card.canEdit ? (
        <Card>
          <CardHeader
            title="What’s on the card"
            description="Changes show on the card right away."
          />
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaved(false);
              const f = new FormData(e.currentTarget);
              const r = await submit({
                emergencyContacts: people
                  .map((p) => ({
                    ...p,
                    name: p.name.trim(),
                    phone: p.phone.trim(),
                    relation: p.relation?.trim() || null,
                  }))
                  .filter((p) => p.name || p.phone),
                showOwnerPhone: f.get('showOwnerPhone') === 'on',
                includeAllergies: f.get('includeAllergies') === 'on',
                includeMedications: f.get('includeMedications') === 'on',
                importantNotes: String(f.get('importantNotes') ?? ''),
              });
              if (r) {
                setCard(r);
                setPeople(r.emergencyContacts);
                setSaved(true);
              }
            }}
          >
            {formError && <Alert tone="danger">{formError.message}</Alert>}
            {saved && <Alert tone="success">Card saved.</Alert>}
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 text-[15px] font-semibold text-ink">
                Emergency contacts (up to 4)
              </legend>
              {people.map((p, i) => (
                <div
                  key={i}
                  className="grid gap-2 rounded-lg bg-surface-muted p-3 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <TextField
                    label="Name"
                    value={p.name}
                    onChange={(e) =>
                      setPeople(
                        people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    error={fieldErrors[`emergencyContacts.${i}.name`]}
                  />
                  <TextField
                    label="Phone"
                    type="tel"
                    value={p.phone}
                    onChange={(e) =>
                      setPeople(
                        people.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)),
                      )
                    }
                    error={fieldErrors[`emergencyContacts.${i}.phone`]}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="self-end"
                    onClick={() => setPeople(people.filter((_, j) => j !== i))}
                    icon={<Trash2 className="size-4" aria-hidden />}
                  >
                    <span className="sr-only">Remove {p.name || 'contact'}</span>
                  </Button>
                  <TextField
                    label="Relationship (optional)"
                    value={p.relation ?? ''}
                    onChange={(e) =>
                      setPeople(
                        people.map((x, j) => (j === i ? { ...x, relation: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              ))}
              {people.length < 4 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="self-start"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => setPeople([...people, { name: '', phone: '', relation: null }])}
                >
                  Add a contact
                </Button>
              )}
            </fieldset>
            <CheckboxField
              name="showOwnerPhone"
              defaultChecked={card.showOwnerPhone}
              label={
                card.ownerPhoneOnFile
                  ? 'Show the owner’s phone number'
                  : 'Show the owner’s phone number (add one in Settings → Profile first)'
              }
            />
            <CheckboxField
              name="includeAllergies"
              defaultChecked={card.includeAllergies}
              label="Show allergies and medical conditions"
            />
            <CheckboxField
              name="includeMedications"
              defaultChecked={card.includeMedications}
              label="Show current medications"
            />
            <TextAreaField
              label="Important notes (optional)"
              name="importantNotes"
              defaultValue={card.importantNotes ?? ''}
              maxLength={600}
              hint="For example: “Has seizures — keep calm and time them.”"
              error={fieldErrors.importantNotes}
            />
            <p className="text-sm text-muted">
              Allergies, conditions and medications come from {card.petName}’s profile and health
              records. Everyone who can see {card.petName} sees what you choose to show here,
              including sitters during their visit.
            </p>
            <div className="flex justify-end">
              <Button type="submit" loading={pending}>
                Save card
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        <Alert tone="info">
          You can view and download this card. Only people allowed to edit {card.petName}’s records
          can change it.
        </Alert>
      )}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <DownloadLink href={`${base}?format=pdf`}>
            <Download className="size-4" aria-hidden /> Download PDF
          </DownloadLink>
          <DownloadLink href={`${base}?format=png`}>
            <ImageDown className="size-4" aria-hidden /> Save as image
          </DownloadLink>
        </div>
        <Card className="border-2 border-danger/40">
          <ReportContentView content={card.content} />
        </Card>
        <p className="text-sm text-muted">
          Tip: save the image to your phone’s photos, or open the PawPilot app — it keeps the card
          on your phone so it opens without a connection.
        </p>
      </div>
    </div>
  );
}
