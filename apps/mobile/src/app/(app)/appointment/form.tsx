import {
  APPOINTMENT_KINDS,
  APPOINTMENT_KIND_LABEL,
  appointmentCreateSchema,
  todayIn,
  type AppointmentDto,
  type ContactDto,
  type PetDto,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { LeadChips, TimeField } from '@/components/health-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { petsApi } from '@/lib/pets';
import { useForm } from '@/lib/use-form';

const LENGTHS = [15, 30, 45, 60, 90, 120] as const;

export default function AppointmentForm() {
  const { me } = useAuth();
  const params = useLocalSearchParams<{ id?: string; date?: string; petId?: string }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [pets, setPets] = useState<PetDto[]>([]);
  const [contacts, setContacts] = useState<ContactDto[]>([]);
  const [appt, setAppt] = useState<AppointmentDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const f = useForm({
    petId: params.petId ?? '',
    kind: 'vet' as (typeof APPOINTMENT_KINDS)[number],
    title: '',
    date: params.date ?? today,
    startTime: '09:00',
    durationMinutes: 60,
    providerContactId: '' as string,
    location: '',
    reason: '',
    notes: '',
    leadMinutes: [1440, 120] as number[],
  });
  const { set } = f;

  useEffect(() => {
    void petsApi.list().then((p) => {
      const editable = p.filter((x) => x.permissions.editRecords);
      setPets(editable);
      if (!params.id && !params.petId && editable[0]) set('petId', editable[0].id);
    });
    void petsApi
      .contacts()
      .then(setContacts)
      .catch(() => {});
    if (params.id)
      void healthApi.appointment(params.id).then((a) => {
        setAppt(a);
        set('petId', a.petId);
        set('kind', a.kind);
        set('title', a.title);
        set('date', a.localDate);
        set('startTime', a.localTime);
        set(
          'durationMinutes',
          a.endsAt ? Math.round((Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 60000) : 60,
        );
        set('providerContactId', a.providerContactId ?? '');
        set('location', a.location ?? '');
        set('reason', a.reason ?? '');
        set('notes', a.notes ?? '');
        set('leadMinutes', a.leadMinutes);
        setLoaded(true);
      });
  }, [params.id, params.petId, set]);

  if (!loaded) return null;
  const v = f.values;
  const save = async () => {
    const ok = await f.submit(appointmentCreateSchema, (input) => {
      const body = {
        ...input,
        providerContactId: input.providerContactId || null,
        location: input.location || null,
        reason: input.reason || null,
        notes: input.notes || null,
      };
      if (appt) {
        const { petId: _p, ...patch } = body;
        void _p;
        return healthApi.saveAppointment(patch, appt.id);
      }
      return healthApi.saveAppointment(body);
    });
    if (ok) router.back();
  };

  return (
    <Screen edges="none">
      <Text variant="h2">{appt ? 'Edit appointment' : 'Add an appointment'}</Text>
      {f.formError ? <Alert tone="danger" message={f.formError} /> : null}
      {appt ? (
        <Text tone="muted">For {appt.petName}</Text>
      ) : (
        <ChoiceChips
          label="For"
          value={v.petId}
          onChange={(x) => set('petId', x)}
          options={pets.map((p) => ({ value: p.id, label: p.name }))}
        />
      )}
      <ChoiceChips
        label="Kind"
        value={v.kind}
        onChange={(x) => set('kind', x)}
        options={APPOINTMENT_KINDS.map((k) => ({ value: k, label: APPOINTMENT_KIND_LABEL[k] }))}
      />
      <TextField
        label="Title"
        value={v.title}
        onChangeText={(t) => set('title', t)}
        placeholder="e.g. Annual checkup"
        error={f.errors.title}
      />
      <DateField
        label="Date"
        value={v.date}
        onChange={(d) => d && set('date', d)}
        error={f.errors.date}
      />
      <TimeField
        label="Time"
        value={v.startTime}
        onChange={(t) => set('startTime', t)}
        error={f.errors.startTime}
      />
      <ChoiceChips
        label="Length"
        value={String(v.durationMinutes)}
        onChange={(x) => set('durationMinutes', Number(x))}
        options={LENGTHS.map((m) => ({
          value: String(m),
          label: m < 60 ? `${m} min` : `${m / 60} hr`,
        }))}
      />
      {contacts.length ? (
        <ChoiceChips
          label="Vet or provider"
          value={v.providerContactId}
          onChange={(x) => set('providerContactId', x)}
          options={[
            { value: '', label: 'Not chosen' },
            ...contacts.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />
      ) : null}
      <TextField
        label="Location (optional)"
        value={v.location}
        onChangeText={(t) => set('location', t)}
      />
      <TextField
        label="Reason (optional)"
        value={v.reason}
        onChangeText={(t) => set('reason', t)}
      />
      <TextField
        label="Notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 80, paddingTop: 12 }}
      />
      <LeadChips
        value={v.leadMinutes}
        onChange={(l) => set('leadMinutes', l)}
        choices={[60, 120, 1440, 2 * 1440, 7 * 1440]}
      />
      <Button
        title={appt ? 'Save changes' : 'Add appointment'}
        loading={f.pending}
        onPress={save}
      />
      {f.errors.petId ? <Text tone="danger">{f.errors.petId}</Text> : null}
    </Screen>
  );
}
