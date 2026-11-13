import {
  COMMON_VACCINES,
  PROVENANCE_LABEL,
  todayIn,
  vaccinationCreateSchema,
  type VaccinationDto,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert, Pressable, View } from 'react-native';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { healthApi } from '@/lib/health';
import { useForm } from '@/lib/use-form';
import { useColors } from '@/theme';

export default function VaccinationForm() {
  const c = useColors();
  const { me } = useAuth();
  const params = useLocalSearchParams<{ petId: string; id?: string; species?: 'dog' | 'cat' }>();
  const today = todayIn(me?.households[0]?.timezone ?? me?.timezone ?? 'America/New_York');
  const [vac, setVac] = useState<VaccinationDto | null>(null);
  const [loaded, setLoaded] = useState(!params.id);
  const [err, setErr] = useState<string | null>(null);
  const f = useForm({
    vaccineName: '',
    administeredOn: today as string | null,
    nextDueOn: null as string | null,
    lotNumber: '',
    notes: '',
    remind: true,
    remindDaysBefore: '14',
  });
  const { set } = f;
  useEffect(() => {
    if (!params.id) return;
    void healthApi.vaccination(params.id).then((v) => {
      setVac(v);
      set('vaccineName', v.vaccineName);
      set('administeredOn', v.administeredOn);
      set('nextDueOn', v.nextDueOn);
      set('lotNumber', v.lotNumber ?? '');
      set('notes', v.notes ?? '');
      set('remind', Boolean(v.reminderId));
      setLoaded(true);
    });
  }, [params.id, set]);
  if (!loaded) return null;
  const v = f.values;

  async function save() {
    const ok = await f.submit(null, async () => {
      const input = vaccinationCreateSchema.parse({
        petId: params.petId,
        vaccineName: v.vaccineName,
        administeredOn: v.administeredOn ?? '',
        nextDueOn: v.nextDueOn,
        lotNumber: v.lotNumber || null,
        notes: v.notes || null,
        remind: v.remind,
        remindDaysBefore: Number(v.remindDaysBefore),
      });
      if (vac) {
        const { petId: _p, ...patch } = input;
        void _p;
        return healthApi.saveVaccination(patch, vac.id);
      }
      return healthApi.saveVaccination(input);
    });
    if (ok) router.back();
  }

  return (
    <Screen edges="none">
      <Text variant="h2">{vac ? 'Edit vaccination' : 'Add a vaccination'}</Text>
      {vac?.provenance === 'document_confirmed' ? (
        <Alert
          tone="info"
          message={`${PROVENANCE_LABEL.document_confirmed}. Your changes are saved as yours.`}
        />
      ) : null}
      {f.formError || err ? <Alert tone="danger" message={f.formError ?? err ?? ''} /> : null}
      <TextField
        label="Vaccine"
        value={v.vaccineName}
        onChangeText={(t) => set('vaccineName', t)}
        placeholder="e.g. Rabies"
        error={f.errors.vaccineName}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {COMMON_VACCINES[params.species === 'cat' ? 'cat' : 'dog'].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            onPress={() => set('vaccineName', n)}
            style={{
              paddingHorizontal: 12,
              minHeight: 36,
              justifyContent: 'center',
              borderRadius: 999,
              borderWidth: 1,
              borderColor: c.border,
            }}
          >
            <Text variant="bodySm">{n}</Text>
          </Pressable>
        ))}
      </View>
      <DateField
        label="Date given"
        value={v.administeredOn}
        onChange={(d) => set('administeredOn', d)}
        max={today}
        error={f.errors.administeredOn}
      />
      <DateField
        label="Next due (optional)"
        value={v.nextDueOn}
        onChange={(d) => set('nextDueOn', d)}
        optional
        error={f.errors.nextDueOn}
      />
      <Text variant="bodySm" tone="muted">
        Only a date from your vet or the certificate. PawPilot never estimates it.
      </Text>
      <TextField
        label="Lot number (optional)"
        value={v.lotNumber}
        onChangeText={(t) => set('lotNumber', t)}
      />
      <TextField
        label="Notes (optional)"
        value={v.notes}
        onChangeText={(t) => set('notes', t)}
        multiline
        style={{ minHeight: 70, paddingTop: 12 }}
      />
      <Checkbox
        label="Remind me before the next due date"
        checked={v.remind}
        onChange={(x) => set('remind', x)}
      />
      {v.remind ? (
        <ChoiceChips
          label="How early"
          value={v.remindDaysBefore}
          onChange={(x) => set('remindDaysBefore', x)}
          options={[
            { value: '0', label: 'On the day' },
            { value: '7', label: '1 week' },
            { value: '14', label: '2 weeks' },
            { value: '30', label: '1 month' },
          ]}
        />
      ) : null}
      <Button title={vac ? 'Save changes' : 'Add vaccination'} loading={f.pending} onPress={save} />
      {vac?.canEdit ? (
        <Button
          title="Delete"
          variant="ghost"
          onPress={() =>
            RNAlert.alert(`Delete ${vac.vaccineName}?`, 'Its due-date reminder is removed too.', [
              { text: 'Keep', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await healthApi.deleteVaccination(vac.id);
                    router.back();
                  } catch (e) {
                    setErr(errorMessage(e));
                  }
                },
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
