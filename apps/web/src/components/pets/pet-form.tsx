'use client';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  CAT_BREEDS,
  DOG_BREEDS,
  NEUTER_LABEL,
  NEUTER_STATUSES,
  SEX_LABEL,
  SEXES,
  petCreateSchema,
  petUpdateSchema,
  type ContactDto,
  type PetDto,
  type Species,
} from '@pawpilot/shared';
import { apiFetch } from '@/lib/api-client';
import { useSubmit } from '@/lib/use-submit';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { SelectField, TextField } from '../ui/field';
import { TagInput } from '../ui/tag-input';
import { TextAreaField } from '../ui/textarea';
import { ContactDialog } from './contact-dialog';

type AgeMode = 'birthday' | 'estimate' | 'unknown';

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-5 rounded-xl bg-surface p-5 shadow-card sm:p-7">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden>
        <h2 className="text-lg font-bold tracking-tight text-ink">{title}</h2>
        {description && <p className="mt-1 text-[15px] text-muted">{description}</p>}
      </div>
      {children}
    </fieldset>
  );
}

export function PetForm({
  pet,
  contacts: initialContacts,
  weightUnit,
  maxDate,
}: {
  pet?: PetDto;
  contacts: ContactDto[];
  weightUnit: 'lb' | 'kg';
  maxDate: string;
}) {
  const router = useRouter();
  const editing = Boolean(pet);
  const [species, setSpecies] = useState<Species>(pet?.species ?? 'dog');
  const [ageMode, setAgeMode] = useState<AgeMode>(
    pet?.dateOfBirth ? 'birthday' : pet?.ageIsEstimated ? 'estimate' : pet ? 'unknown' : 'birthday',
  );
  const [allergies, setAllergies] = useState<string[]>(pet?.allergies ?? []);
  const [sensitivities, setSensitivities] = useState<string[]>(pet?.sensitivities ?? []);
  const [conditions, setConditions] = useState<string[]>(pet?.medicalConditions ?? []);
  const [contacts, setContacts] = useState(initialContacts);
  const [primaryVet, setPrimaryVet] = useState(pet?.primaryVet?.id ?? '');
  const [emergencyVet, setEmergencyVet] = useState(pet?.emergencyVet?.id ?? '');
  const [dialog, setDialog] = useState<null | 'primary' | 'emergency'>(null);
  const canHealth = !pet || pet.permissions.viewHealth;
  const canInsurance = !pet || pet.permissions.viewInsurance;

  // Age fields are only sent when changed, so an estimated age doesn't drift on unrelated edits.
  const [ageTouched, setAgeTouched] = useState(!pet);
  const est = (() => {
    if (!pet?.estimatedBirthMonth) return { years: '', months: '0' };
    const [ty, tm] = maxDate.split('-').map(Number) as [number, number];
    const [by, bm] = pet.estimatedBirthMonth.split('-').map(Number) as [number, number];
    const total = Math.max(0, (ty - by) * 12 + (tm - bm));
    return { years: String(Math.floor(total / 12)), months: String(total % 12) };
  })();
  const { submit, pending, fieldErrors, formError } = useSubmit(
    editing ? petUpdateSchema : petCreateSchema,
    (input) =>
      editing
        ? apiFetch<PetDto>(`/pets/${pet!.id}`, { method: 'PATCH', body: input })
        : apiFetch<PetDto>('/pets', { body: input }),
  );

  const breeds = species === 'cat' ? CAT_BREEDS : DOG_BREEDS;
  const vetOptions = contacts.filter((c) => c.kind === 'vet_clinic' || c.kind === 'emergency_vet');

  return (
    <>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const s = (k: string) => {
            const v = String(f.get(k) ?? '').trim();
            return v === '' ? null : v;
          };
          const num = (k: string) => (s(k) === null ? null : Number(s(k)));
          const body: Record<string, unknown> = {
            name: s('name') ?? '',
            species,
            breed: s('breed'),
            sex: s('sex') ?? 'unknown',
            neuterStatus: s('neuterStatus') ?? 'unknown',
            adoptionDate: s('adoptionDate'),
            color: s('color'),
            identifyingFeatures: s('identifyingFeatures'),
            microchipNumber: s('microchipNumber'),
            primaryVetId: primaryVet || null,
            emergencyVetId: emergencyVet || null,
            customNotes: s('customNotes'),
          };
          if (ageTouched) {
            body.dateOfBirth = ageMode === 'birthday' ? s('dateOfBirth') : null;
            body.estimatedAge =
              ageMode === 'estimate'
                ? { years: num('ageYears') ?? 0, months: num('ageMonths') ?? 0 }
                : null;
          }
          if (canHealth) {
            Object.assign(body, {
              allergies,
              sensitivities,
              medicalConditions: conditions,
              specialCareNotes: s('specialCareNotes'),
            });
          }
          if (canInsurance)
            Object.assign(body, {
              insuranceProvider: s('insuranceProvider'),
              insurancePolicySummary: s('insurancePolicySummary'),
            });
          if (!editing && num('weight') !== null)
            body.initialWeight = { weight: num('weight'), unit: s('weightUnit') ?? weightUnit };
          const saved = await submit(body);
          if (saved) {
            router.push(`/pets/${saved.id}${editing ? '?saved=1' : '?added=1'}`);
            router.refresh();
          }
        }}
      >
        {formError && <Alert tone="danger">{formError.message}</Alert>}
        {Object.keys(fieldErrors).length > 0 && !formError && (
          <Alert tone="danger">Please check the highlighted fields.</Alert>
        )}

        <Section title="The basics">
          <TextField
            label="Name"
            name="name"
            defaultValue={pet?.name}
            maxLength={60}
            required
            error={fieldErrors.name}
            autoComplete="off"
          />
          <div role="radiogroup" aria-label="Species" className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">Species</span>
            <div className="grid grid-cols-2 gap-3">
              {(['dog', 'cat'] as const).map((sp) => (
                <label
                  key={sp}
                  className={`flex min-h-12 cursor-pointer items-center justify-center rounded-md border text-[15px] font-semibold ${species === sp ? 'border-primary bg-peach text-ink' : 'border-line bg-surface text-ink'}`}
                >
                  <input
                    type="radio"
                    name="species"
                    value={sp}
                    checked={species === sp}
                    onChange={() => setSpecies(sp)}
                    className="sr-only"
                  />
                  {sp === 'dog' ? 'Dog' : 'Cat'}
                </label>
              ))}
            </div>
          </div>
          <TextField
            label="Breed (optional)"
            name="breed"
            list="breed-options"
            defaultValue={pet?.breed ?? ''}
            error={fieldErrors.breed}
            hint="Start typing to see suggestions, or enter your own."
            autoComplete="off"
          />
          <datalist id="breed-options">
            {breeds.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField label="Sex" name="sex" defaultValue={pet?.sex ?? 'unknown'}>
              {SEXES.map((s) => (
                <option key={s} value={s}>
                  {SEX_LABEL[s]}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Spayed or neutered"
              name="neuterStatus"
              defaultValue={pet?.neuterStatus ?? 'unknown'}
            >
              {NEUTER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {NEUTER_LABEL[s]}
                </option>
              ))}
            </SelectField>
          </div>
        </Section>

        <Section title="Age and history">
          <div
            role="radiogroup"
            aria-label="Age"
            className="flex flex-wrap gap-2"
            onChange={() => setAgeTouched(true)}
          >
            {(
              [
                ['birthday', 'I know the birth date'],
                ['estimate', 'Estimate the age'],
                ['unknown', 'Not sure'],
              ] as const
            ).map(([m, l]) => (
              <label
                key={m}
                className={`flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] font-medium ${ageMode === m ? 'border-primary bg-peach' : 'border-line bg-surface'}`}
              >
                <input
                  type="radio"
                  name="ageMode"
                  className="sr-only"
                  checked={ageMode === m}
                  onChange={() => setAgeMode(m)}
                />
                {l}
              </label>
            ))}
          </div>
          {ageMode === 'birthday' && (
            <TextField
              label="Date of birth"
              name="dateOfBirth"
              type="date"
              max={maxDate}
              defaultValue={pet?.dateOfBirth ?? ''}
              error={fieldErrors.dateOfBirth}
              onChange={() => setAgeTouched(true)}
            />
          )}
          {ageMode === 'estimate' && (
            <div className="grid grid-cols-2 gap-5">
              <TextField
                label="Years"
                name="ageYears"
                type="number"
                min={0}
                max={35}
                inputMode="numeric"
                defaultValue={est.years}
                onChange={() => setAgeTouched(true)}
                error={fieldErrors['estimatedAge.years'] ?? fieldErrors.estimatedAge}
              />
              <TextField
                label="Months"
                name="ageMonths"
                type="number"
                min={0}
                max={11}
                inputMode="numeric"
                defaultValue={est.months}
                onChange={() => setAgeTouched(true)}
                error={fieldErrors['estimatedAge.months']}
              />
            </div>
          )}
          <TextField
            label="Adoption or gotcha date (optional)"
            name="adoptionDate"
            type="date"
            max={maxDate}
            defaultValue={pet?.adoptionDate ?? ''}
            error={fieldErrors.adoptionDate}
          />
          {!editing && (
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <TextField
                label="Current weight (optional)"
                name="weight"
                type="number"
                step="0.1"
                min={0}
                inputMode="decimal"
                error={fieldErrors['initialWeight.weight'] ?? fieldErrors.initialWeight}
              />
              <SelectField label="Unit" name="weightUnit" defaultValue={weightUnit}>
                <option value="lb">lb</option>
                <option value="kg">kg</option>
              </SelectField>
            </div>
          )}
        </Section>

        <Section
          title="How to recognize them"
          description="Helpful for sitters and for a lost-pet flyer later."
        >
          <TextField
            label="Color or markings (optional)"
            name="color"
            defaultValue={pet?.color ?? ''}
            error={fieldErrors.color}
          />
          <TextAreaField
            label="Identifying features (optional)"
            name="identifyingFeatures"
            rows={2}
            defaultValue={pet?.identifyingFeatures ?? ''}
            error={fieldErrors.identifyingFeatures}
          />
          <TextField
            label="Microchip number (optional)"
            name="microchipNumber"
            inputMode="numeric"
            defaultValue={pet?.microchipNumber ?? ''}
            error={fieldErrors.microchipNumber}
          />
        </Section>

        {canHealth && (
          <Section
            title="Health notes"
            description="What you know and want caregivers to know. PawPilot doesn’t interpret this information."
          >
            <TagInput
              label="Allergies"
              value={allergies}
              onChange={setAllergies}
              placeholder="For example: chicken"
              error={fieldErrors.allergies}
            />
            <TagInput
              label="Sensitivities"
              value={sensitivities}
              onChange={setSensitivities}
              placeholder="For example: loud noises"
              error={fieldErrors.sensitivities}
            />
            <TagInput
              label="Medical conditions (as you’ve been told)"
              value={conditions}
              onChange={setConditions}
              error={fieldErrors.medicalConditions}
            />
            <TextAreaField
              label="Special care notes"
              name="specialCareNotes"
              defaultValue={pet?.specialCareNotes ?? ''}
              error={fieldErrors.specialCareNotes}
              hint="For example: needs a ramp to get into the car."
            />
          </Section>
        )}

        <Section title="Vets">
          {[
            ['primary', 'Primary vet', primaryVet, setPrimaryVet] as const,
            ['emergency', 'Emergency vet', emergencyVet, setEmergencyVet] as const,
          ].map(([key, label, value, set]) => (
            <div key={key} className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <SelectField
                label={label}
                value={value}
                onChange={(e) => set(e.target.value)}
                error={fieldErrors[key === 'primary' ? 'primaryVetId' : 'emergencyVetId']}
              >
                <option value="">Not set</option>
                {vetOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ''}
                  </option>
                ))}
              </SelectField>
              <Button
                type="button"
                variant="secondary"
                icon={<Plus className="size-4" aria-hidden />}
                onClick={() => setDialog(key)}
              >
                New
              </Button>
            </div>
          ))}
        </Section>

        {canInsurance && (
          <Section
            title="Insurance (optional)"
            description="Full policy and claim tracking arrives with Pet Wallet."
          >
            <TextField
              label="Insurance provider"
              name="insuranceProvider"
              defaultValue={pet?.insuranceProvider ?? ''}
              error={fieldErrors.insuranceProvider}
            />
            <TextAreaField
              label="Policy details"
              name="insurancePolicySummary"
              rows={2}
              defaultValue={pet?.insurancePolicySummary ?? ''}
              error={fieldErrors.insurancePolicySummary}
            />
          </Section>
        )}

        <Section title="Anything else">
          <TextAreaField
            label="Notes (optional)"
            name="customNotes"
            defaultValue={pet?.customNotes ?? ''}
            error={fieldErrors.customNotes}
          />
        </Section>

        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="lg" loading={pending}>
            {editing ? 'Save changes' : 'Add pet'}
          </Button>
          <Button type="button" size="lg" variant="secondary" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </form>
      <ContactDialog
        open={dialog !== null}
        defaultKind={dialog === 'emergency' ? 'emergency_vet' : 'vet_clinic'}
        onClose={() => setDialog(null)}
        onSaved={(c) => {
          setContacts((cs) => [...cs, c]);
          if (dialog === 'emergency') setEmergencyVet(c.id);
          else setPrimaryVet(c.id);
          setDialog(null);
        }}
      />
    </>
  );
}
