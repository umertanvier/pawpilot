import { PLANS, formatDateUS, type AppointmentDto, type PrepDto } from '@pawpilot/shared';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { LinkCard } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { reportsApi } from '@/lib/reports';

/** Vet Visit Prep: the pet's summaries and starting a new one. */
export default function VetVisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const [preps, setPreps] = useState<PrepDto[] | null>(null);
  const [appts, setAppts] = useState<AppointmentDto[]>([]);
  const [appt, setAppt] = useState('');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const household = me?.households[0];
  const onPlan = household ? PLANS[household.plan].features.vetVisitPrep : false;
  const load = useCallback(async () => {
    try {
      setPreps(await reportsApi.preps(id));
      const a = await api<{ data: AppointmentDto[] }>(
        `/appointments?petId=${id}&upcoming=true`,
      ).then((r) => r.data.filter((x) => x.kind === 'vet'));
      setAppts(a);
      setAppt((cur) => cur || a[0]?.id || 'none');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Vet Visit Prep' }} />
      <Text tone="muted">
        A one-page summary of history, medications, what you’ve noticed and your questions — to read
        from, print or send to the clinic.
      </Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      {!onPlan ? (
        <Card>
          <Text weight="semibold">Vet Visit Prep is part of the Plus and Family plans.</Text>
          {household?.role === 'owner' ? (
            <Button title="See plans" variant="secondary" onPress={() => router.push('/plan')} />
          ) : null}
        </Card>
      ) : (
        <Card>
          <Text variant="h3">Start a new summary</Text>
          <ChoiceChips
            label="For which visit?"
            options={[
              ...appts.map((a) => ({
                value: a.id,
                label: `${a.title} · ${formatDateUS(a.localDate)}`,
              })),
              { value: 'none', label: 'Not a scheduled appointment' },
            ]}
            value={appt || 'none'}
            onChange={setAppt}
          />
          <TextField
            label="Title (optional)"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
          />
          <Button
            title="Start"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              setError(null);
              try {
                const r = await reportsApi.createPrep({
                  petId: id,
                  appointmentId: appt && appt !== 'none' ? appt : null,
                  title: title.trim() || null,
                });
                router.push({ pathname: '/prep/[id]', params: { id: r.id } });
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          />
        </Card>
      )}
      <Text variant="h3">Summaries</Text>
      {preps && preps.length === 0 ? <Text tone="muted">No summaries yet.</Text> : null}
      {(preps ?? []).map((p) => (
        <LinkCard
          key={p.id}
          title={p.title}
          sub={`${p.appointmentLabel ?? 'Not linked to an appointment'} · updated ${formatDateUS(p.updatedAt.slice(0, 10))}`}
          onPress={() => router.push({ pathname: '/prep/[id]', params: { id: p.id } })}
        />
      ))}
    </Screen>
  );
}
