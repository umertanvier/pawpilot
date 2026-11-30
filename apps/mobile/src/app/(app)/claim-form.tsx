import {
  CLAIM_PACK_NOTICE,
  parseMoneyToCents,
  type ClaimDto,
  type PolicyDto,
} from '@pawpilot/shared';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { MoneyField, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { moneyAccess, moneyApi } from '@/lib/money';
import { petsApi } from '@/lib/pets';

/** Start a claim; documents and status are added on the claim's own screen. */
export default function ClaimForm() {
  const { me } = useAuth();
  const [pets, setPets] = useState<{ id: string; name: string }[]>([]);
  const [policies, setPolicies] = useState<PolicyDto[]>([]);
  const [petId, setPetId] = useState('');
  const [policyId, setPolicyId] = useState('');
  const [title, setTitle] = useState('');
  const [incidentDate, setIncidentDate] = useState<string | null>(null);
  const [claimed, setClaimed] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const [all, pol] = await Promise.all([petsApi.list(), moneyApi.policies()]);
        const manage = moneyAccess(me!, all).insurancePets.filter((x) => x.canManage);
        setPets(manage);
        setPolicies(pol);
        const first = manage[0]?.id ?? '';
        setPetId(first);
        setPolicyId(pol.find((x) => x.petId === first)?.id ?? '');
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [me]);
  async function save() {
    const cents = claimed.trim() ? parseMoneyToCents(claimed) : null;
    if (claimed.trim() && cents === null)
      return setErrors({ claimedAmountCents: 'Enter an amount like 184.50.' });
    setBusy(true);
    setError(null);
    try {
      const c: ClaimDto = await moneyApi.saveClaim({
        petId,
        policyId: policyId || null,
        title,
        incidentDate,
        claimedAmountCents: cents,
      });
      router.replace({ pathname: '/claim/[id]', params: { id: c.id } });
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const forPet = policies.filter((x) => x.petId === petId);
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: 'Start a claim' }} />
      <Text variant="bodySm" tone="muted">
        {CLAIM_PACK_NOTICE}
      </Text>
      {error ? <Alert tone="danger" message={error} /> : null}
      <OptionChips
        label="Pet"
        value={petId}
        onChange={(v) => {
          setPetId(v);
          setPolicyId(policies.find((x) => x.petId === v)?.id ?? '');
        }}
        options={pets.map((x) => ({ value: x.id, label: x.name }))}
      />
      <TextField
        label="Short name"
        placeholder="Ear infection, March"
        value={title}
        onChangeText={setTitle}
        error={errors.title}
        maxLength={120}
      />
      <OptionChips
        label="Policy"
        value={policyId}
        onChange={setPolicyId}
        options={[
          { value: '', label: 'None' },
          ...forPet.map((x) => ({ value: x.id, label: x.insurerName })),
        ]}
      />
      <DateField
        label="Date of the visit or incident (optional)"
        value={incidentDate}
        onChange={setIncidentDate}
        optional
      />
      <MoneyField
        label="Amount claimed (optional)"
        value={claimed}
        onChange={setClaimed}
        error={errors.claimedAmountCents}
      />
      <Button title="Start claim" loading={busy} onPress={save} />
    </Screen>
  );
}
