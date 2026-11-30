import {
  APPLICATION_STATUS_LABEL,
  BILL_COPY,
  formatDateUS,
  type ApplicationDto,
} from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { LinkCard, OptionChips, Pill } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

/** Applications for financial help, plus programs you found yourself. */
export default function ApplicationsScreen() {
  const s = useMoneyScreen<ApplicationDto[]>(() => moneyApi.applications());
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [org, setOrg] = useState('');
  const [site, setSite] = useState('');
  const [petId, setPetId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function add() {
    if (!name.trim()) return setErrors({ name: 'Enter the program’s name.' });
    const url = site.trim();
    setBusy(true);
    try {
      const a = await moneyApi.createApplication({
        petId: petId || null,
        customProgram: {
          name: name.trim(),
          organization: org.trim() || null,
          websiteUrl: url ? (/^https?:\/\//.test(url) ? url : `https://${url}`) : null,
        },
      });
      router.push({ pathname: '/application/[id]', params: { id: a.id } });
    } catch (e) {
      if (e instanceof ApiError)
        setErrors(
          Object.fromEntries(
            Object.entries(e.fields).map(([k, v]) => [k.replace('customProgram.', ''), v]),
          ),
        );
      s.setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen edges="none">
      <Text variant="bodySm" tone="muted">
        {BILL_COPY.neverSubmits}
      </Text>
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      <Button
        title="Find programs"
        variant="secondary"
        onPress={() => router.push('/assistance')}
      />
      {s.data?.length === 0 ? (
        <Card>
          <Text tone="muted">
            Nothing tracked yet. Save a program from the Assistance Finder, or add one you found
            yourself.
          </Text>
        </Card>
      ) : null}
      {s.data?.map((a) => (
        <LinkCard
          key={a.id}
          title={a.program.name}
          sub={`${a.checklist.filter((c) => c.done).length} of ${a.checklist.length} steps done${a.followUpOn ? ` · follow up ${formatDateUS(a.followUpOn)}` : ''}`}
          right={<Pill label={APPLICATION_STATUS_LABEL[a.status]} />}
          onPress={() => router.push({ pathname: '/application/[id]', params: { id: a.id } })}
        />
      ))}
      {adding ? (
        <Card>
          <Text variant="h3">Track a program that isn’t listed</Text>
          <TextField
            label="Program name"
            value={name}
            onChangeText={setName}
            error={errors.name}
            maxLength={160}
          />
          <TextField
            label="Organization (optional)"
            value={org}
            onChangeText={setOrg}
            maxLength={160}
          />
          <TextField
            label="Website (optional)"
            value={site}
            onChangeText={setSite}
            keyboardType="url"
            autoCapitalize="none"
            error={errors.websiteUrl}
          />
          <OptionChips
            label="Pet"
            value={petId}
            onChange={setPetId}
            options={[
              { value: '', label: 'Not one pet' },
              ...(s.access?.managePets ?? []).map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Button title="Start tracking" loading={busy} onPress={add} />
          <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button title="Track another program" onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}
