import {
  CAT_BREEDS,
  DOG_BREEDS,
  NEUTER_LABEL,
  NEUTER_STATUSES,
  SEX_LABEL,
  SEXES,
  petCreateSchema,
  petUpdateSchema,
  todayIn,
  type ContactDto,
  type PetDto,
  type Species,
} from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { petsApi } from '@/lib/pets';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/use-form';
import { radius, useColors } from '@/theme';
import { Alert } from './ui/alert';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { ChoiceChips } from './ui/choice-chips';
import { DateField } from './ui/date-field';
import { TagField } from './ui/tag-field';
import { Text } from './ui/text';
import { TextField } from './ui/text-field';

type AgeMode = 'birthday' | 'estimate' | 'unknown';
const str = (v: string) => (v.trim() === '' ? null : v.trim());

function VetPicker({
  label,
  contacts,
  value,
  onChange,
}: {
  label: string;
  contacts: ContactDto[];
  value: string;
  onChange: (id: string) => void;
}) {
  const c = useColors();
  const options = [
    { id: '', name: 'Not set' },
    ...contacts.filter((x) => x.kind === 'vet_clinic' || x.kind === 'emergency_vet'),
  ];
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodySm" weight="semibold">
        {label}
      </Text>
      <View
        style={{
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: radius.md,
          overflow: 'hidden',
        }}
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
      >
        {options.map((o, i) => (
          <Pressable
            key={o.id || 'none'}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === o.id }}
            onPress={() => onChange(o.id)}
            style={{
              minHeight: 48,
              paddingHorizontal: 14,
              justifyContent: 'center',
              backgroundColor: value === o.id ? c.surfaceMuted : c.surface,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: c.border,
            }}
          >
            <Text weight={value === o.id ? 'semibold' : 'regular'}>
              {o.name}
              {value === o.id ? '  ✓' : ''}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function PetForm({ pet, contacts }: { pet?: PetDto; contacts: ContactDto[] }) {
  const { me } = useAuth();
  const editing = Boolean(pet);
  const today = todayIn(me?.timezone ?? 'America/New_York');
  const [ageTouched, setAgeTouched] = useState(!pet);
  const [ageMode, setAgeMode] = useState<AgeMode>(
    pet?.dateOfBirth ? 'birthday' : pet?.ageIsEstimated ? 'estimate' : pet ? 'unknown' : 'birthday',
  );
  const est = (() => {
    if (!pet?.estimatedBirthMonth) return { years: '', months: '0' };
    const [ty, tm] = today.split('-').map(Number) as [number, number];
    const [by, bm] = pet.estimatedBirthMonth.split('-').map(Number) as [number, number];
    const total = Math.max(0, (ty - by) * 12 + (tm - bm));
    return { years: String(Math.floor(total / 12)), months: String(total % 12) };
  })();
  const f = useForm({
    name: pet?.name ?? '',
    species: (pet?.species ?? 'dog') as Species,
    breed: pet?.breed ?? '',
    sex: pet?.sex ?? 'unknown',
    neuterStatus: pet?.neuterStatus ?? 'unknown',
    dateOfBirth: pet?.dateOfBirth ?? (null as string | null),
    ageYears: est.years,
    ageMonths: est.months,
    adoptionDate: pet?.adoptionDate ?? (null as string | null),
    weight: '',
    color: pet?.color ?? '',
    identifyingFeatures: pet?.identifyingFeatures ?? '',
    microchipNumber: pet?.microchipNumber ?? '',
    allergies: pet?.allergies ?? ([] as string[]),
    sensitivities: pet?.sensitivities ?? ([] as string[]),
    medicalConditions: pet?.medicalConditions ?? ([] as string[]),
    specialCareNotes: pet?.specialCareNotes ?? '',
    primaryVetId: pet?.primaryVet?.id ?? '',
    emergencyVetId: pet?.emergencyVet?.id ?? '',
    insuranceProvider: pet?.insuranceProvider ?? '',
    insurancePolicySummary: pet?.insurancePolicySummary ?? '',
    customNotes: pet?.customNotes ?? '',
  });
  const v = f.values;
  const canHealth = !pet || pet.permissions.viewHealth;
  const canInsurance = !pet || pet.permissions.viewInsurance;
  const breeds = v.species === 'cat' ? CAT_BREEDS : DOG_BREEDS;
  const suggestions =
    v.breed.length >= 2
      ? breeds
          .filter((b) => b.toLowerCase().includes(v.breed.toLowerCase()) && b !== v.breed)
          .slice(0, 4)
      : [];

  const save = async () => {
    const body: Record<string, unknown> = {
      name: v.name,
      species: v.species,
      breed: str(v.breed),
      sex: v.sex,
      neuterStatus: v.neuterStatus,
      adoptionDate: v.adoptionDate,
      color: str(v.color),
      identifyingFeatures: str(v.identifyingFeatures),
      microchipNumber: str(v.microchipNumber),
      primaryVetId: v.primaryVetId || null,
      emergencyVetId: v.emergencyVetId || null,
      customNotes: str(v.customNotes),
    };
    if (ageTouched) {
      body.dateOfBirth = ageMode === 'birthday' ? v.dateOfBirth : null;
      body.estimatedAge =
        ageMode === 'estimate'
          ? { years: Number(v.ageYears || 0), months: Number(v.ageMonths || 0) }
          : null;
    }
    if (canHealth)
      Object.assign(body, {
        allergies: v.allergies,
        sensitivities: v.sensitivities,
        medicalConditions: v.medicalConditions,
        specialCareNotes: str(v.specialCareNotes),
      });
    if (canInsurance)
      Object.assign(body, {
        insuranceProvider: str(v.insuranceProvider),
        insurancePolicySummary: str(v.insurancePolicySummary),
      });
    if (!editing && v.weight.trim())
      body.initialWeight = { weight: Number(v.weight), unit: me?.weightUnit ?? 'lb' };
    const schema = editing ? petUpdateSchema : petCreateSchema;
    const parsed = schema.safeParse(body);
    const saved = await f.submit(null, async () => {
      if (!parsed.success) throw parsed.error;
      return editing ? petsApi.update(pet!.id, parsed.data) : petsApi.create(parsed.data);
    });
    if (saved) router.replace({ pathname: '/pet/[id]', params: { id: saved.id } });
  };

  return (
    <View style={{ gap: 16 }}>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      <Card>
        <Text variant="h3">The basics</Text>
        <TextField
          label="Name"
          value={v.name}
          onChangeText={(t) => f.set('name', t)}
          error={f.errors.name}
          maxLength={60}
        />
        <ChoiceChips
          label="Species"
          value={v.species}
          onChange={(s) => f.set('species', s)}
          options={[
            { value: 'dog', label: 'Dog' },
            { value: 'cat', label: 'Cat' },
          ]}
        />
        <TextField
          label="Breed (optional)"
          value={v.breed}
          onChangeText={(t) => f.set('breed', t)}
          error={f.errors.breed}
        />
        {suggestions.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -6 }}>
            {suggestions.map((b) => (
              <Button
                key={b}
                title={b}
                variant="secondary"
                onPress={() => f.set('breed', b)}
                style={{ minHeight: 36, paddingHorizontal: 12 }}
              />
            ))}
          </View>
        )}
        <ChoiceChips
          label="Sex"
          value={v.sex}
          onChange={(s) => f.set('sex', s)}
          options={SEXES.map((s) => ({ value: s, label: SEX_LABEL[s] }))}
        />
        <ChoiceChips
          label="Spayed or neutered"
          value={v.neuterStatus}
          onChange={(s) => f.set('neuterStatus', s)}
          options={NEUTER_STATUSES.map((s) => ({ value: s, label: NEUTER_LABEL[s] }))}
        />
      </Card>

      <Card>
        <Text variant="h3">Age and history</Text>
        <ChoiceChips
          value={ageMode}
          onChange={(m) => {
            setAgeMode(m);
            setAgeTouched(true);
          }}
          options={[
            { value: 'birthday', label: 'I know the birth date' },
            { value: 'estimate', label: 'Estimate the age' },
            { value: 'unknown', label: 'Not sure' },
          ]}
        />
        {ageMode === 'birthday' && (
          <DateField
            label="Date of birth"
            value={v.dateOfBirth}
            max={today}
            onChange={(d) => {
              f.set('dateOfBirth', d);
              setAgeTouched(true);
            }}
            error={f.errors.dateOfBirth}
          />
        )}
        {ageMode === 'estimate' && (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Years"
                value={v.ageYears}
                keyboardType="number-pad"
                onChangeText={(t) => {
                  f.set('ageYears', t);
                  setAgeTouched(true);
                }}
                error={f.errors['estimatedAge.years']}
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Months"
                value={v.ageMonths}
                keyboardType="number-pad"
                onChangeText={(t) => {
                  f.set('ageMonths', t);
                  setAgeTouched(true);
                }}
                error={f.errors['estimatedAge.months']}
              />
            </View>
          </View>
        )}
        <DateField
          label="Adoption date (optional)"
          value={v.adoptionDate}
          max={today}
          optional
          onChange={(d) => f.set('adoptionDate', d)}
          error={f.errors.adoptionDate}
        />
        {!editing && (
          <TextField
            label={`Current weight in ${me?.weightUnit ?? 'lb'} (optional)`}
            value={v.weight}
            keyboardType="decimal-pad"
            onChangeText={(t) => f.set('weight', t)}
            error={f.errors['initialWeight.weight']}
          />
        )}
      </Card>

      <Card>
        <Text variant="h3">How to recognize them</Text>
        <TextField
          label="Color or markings (optional)"
          value={v.color}
          onChangeText={(t) => f.set('color', t)}
          error={f.errors.color}
        />
        <TextField
          label="Identifying features (optional)"
          value={v.identifyingFeatures}
          onChangeText={(t) => f.set('identifyingFeatures', t)}
          multiline
          style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
        />
        <TextField
          label="Microchip number (optional)"
          value={v.microchipNumber}
          onChangeText={(t) => f.set('microchipNumber', t)}
          error={f.errors.microchipNumber}
          autoCapitalize="characters"
        />
      </Card>

      {canHealth && (
        <Card>
          <Text variant="h3">Health notes</Text>
          <Text variant="bodySm" tone="muted">
            What you know and want caregivers to know. PawPilot doesn’t interpret this information.
          </Text>
          <TagField
            label="Allergies"
            value={v.allergies}
            onChange={(x) => f.set('allergies', x)}
            placeholder="For example: chicken"
          />
          <TagField
            label="Sensitivities"
            value={v.sensitivities}
            onChange={(x) => f.set('sensitivities', x)}
          />
          <TagField
            label="Medical conditions"
            value={v.medicalConditions}
            onChange={(x) => f.set('medicalConditions', x)}
          />
          <TextField
            label="Special care notes"
            value={v.specialCareNotes}
            onChangeText={(t) => f.set('specialCareNotes', t)}
            multiline
            style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
          />
        </Card>
      )}

      <Card>
        <Text variant="h3">Vets</Text>
        <VetPicker
          label="Primary vet"
          contacts={contacts}
          value={v.primaryVetId}
          onChange={(id) => f.set('primaryVetId', id)}
        />
        <VetPicker
          label="Emergency vet"
          contacts={contacts}
          value={v.emergencyVetId}
          onChange={(id) => f.set('emergencyVetId', id)}
        />
        <Button title="Add a new vet" variant="ghost" onPress={() => router.push('/contact')} />
      </Card>

      {canInsurance && (
        <Card>
          <Text variant="h3">Insurance (optional)</Text>
          <TextField
            label="Insurance provider"
            value={v.insuranceProvider}
            onChangeText={(t) => f.set('insuranceProvider', t)}
          />
          <TextField
            label="Policy details"
            value={v.insurancePolicySummary}
            onChangeText={(t) => f.set('insurancePolicySummary', t)}
            multiline
            style={{ minHeight: 70, textAlignVertical: 'top', paddingTop: 12 }}
          />
        </Card>
      )}

      <Card>
        <TextField
          label="Notes (optional)"
          value={v.customNotes}
          onChangeText={(t) => f.set('customNotes', t)}
          multiline
          style={{ minHeight: 80, textAlignVertical: 'top', paddingTop: 12 }}
        />
      </Card>

      {Object.keys(f.errors).length > 0 ? (
        <Alert tone="danger" message="Please check the highlighted fields." />
      ) : null}
      <Button title={editing ? 'Save changes' : 'Add pet'} loading={f.pending} onPress={save} />
    </View>
  );
}
