import {
  DEDUCTIBLE_TYPES,
  DEDUCTIBLE_TYPE_LABEL,
  PREMIUM_INTERVALS,
  PREMIUM_INTERVAL_LABEL,
  centsToInput,
  parseMoneyToCents,
  type PolicyDto,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert } from 'react-native';
import { MoneyField, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { moneyAccess, moneyApi } from '@/lib/money';
import { petsApi } from '@/lib/pets';

const money = (s: string) => (s.trim() ? parseMoneyToCents(s) : null);

/** Add or edit an insurance policy. */
export default function PolicyForm() {
  const p = useLocalSearchParams<{
    id?: string;
    fromDoc?: string;
    petId?: string;
    insurer?: string;
    policyNumber?: string;
  }>();
  const { me } = useAuth();
  const [pets, setPets] = useState<{ id: string; name: string }[]>([]);
  const [existing, setExisting] = useState<PolicyDto | null>(null);
  const [f, setF] = useState({
    petId: p.petId ?? '',
    insurerName: p.insurer ?? '',
    planName: '',
    policyNumber: p.policyNumber ?? '',
    startDate: null as string | null,
    renewalDate: null as string | null,
    premium: '',
    premiumInterval: 'monthly' as (typeof PREMIUM_INTERVALS)[number],
    deductible: '',
    deductibleType: 'annual' as (typeof DEDUCTIBLE_TYPES)[number],
    rate: '',
    limit: '',
    coverageDetails: '',
    reimbursementInfo: '',
    notes: '',
    remindRenewal: true,
    renewalLeadDays: '14',
    status: 'active' as 'active' | 'ended',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    void (async () => {
      try {
        const all = await petsApi.list();
        const a = moneyAccess(me!, all);
        const manage = a.insurancePets.filter((x) => x.canManage);
        setPets(manage);
        if (p.id) {
          const e = (await moneyApi.policies()).find((x) => x.id === p.id) ?? null;
          setExisting(e);
          if (e)
            setF({
              petId: e.petId,
              insurerName: e.insurerName,
              planName: e.planName ?? '',
              policyNumber: e.policyNumber ?? '',
              startDate: e.startDate,
              renewalDate: e.renewalDate,
              premium: centsToInput(e.premiumCents),
              premiumInterval: e.premiumInterval ?? 'monthly',
              deductible: centsToInput(e.deductibleCents),
              deductibleType: e.deductibleType ?? 'annual',
              rate: e.reimbursementRatePct?.toString() ?? '',
              limit: centsToInput(e.annualLimitCents),
              coverageDetails: e.coverageDetails ?? '',
              reimbursementInfo: e.reimbursementInfo ?? '',
              notes: e.notes ?? '',
              remindRenewal: e.remindRenewal,
              renewalLeadDays: String(e.renewalLeadDays),
              status: e.status,
            });
        } else setF((x) => ({ ...x, petId: x.petId || manage[0]?.id || '' }));
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [p.id, me]);

  async function save() {
    const errs: Record<string, string> = {};
    const premium = money(f.premium);
    const deductible = money(f.deductible);
    const limit = money(f.limit);
    if (f.premium.trim() && premium === null) errs.premiumCents = 'Enter an amount like 45.99.';
    if (f.deductible.trim() && deductible === null)
      errs.deductibleCents = 'Enter an amount like 250.';
    if (f.limit.trim() && limit === null) errs.annualLimitCents = 'Enter an amount like 10000.';
    const rate = f.rate.trim() ? Number(f.rate) : null;
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100))
      errs.reimbursementRatePct = 'Enter a percentage from 0 to 100.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError(null);
    try {
      await moneyApi.savePolicy(
        {
          ...(existing
            ? {}
            : { petId: f.petId, ...(p.fromDoc ? { fromReadyDocumentId: p.fromDoc } : {}) }),
          insurerName: f.insurerName,
          planName: f.planName || null,
          policyNumber: f.policyNumber || null,
          startDate: f.startDate,
          renewalDate: f.renewalDate,
          premiumCents: premium,
          premiumInterval: premium != null ? f.premiumInterval : null,
          deductibleCents: deductible,
          deductibleType: deductible != null ? f.deductibleType : null,
          reimbursementRatePct: rate,
          annualLimitCents: limit,
          coverageDetails: f.coverageDetails || null,
          reimbursementInfo: f.reimbursementInfo || null,
          notes: f.notes || null,
          remindRenewal: f.remindRenewal,
          renewalLeadDays: Number(f.renewalLeadDays),
          status: f.status,
        },
        existing?.id,
      );
      router.back();
    } catch (e) {
      if (e instanceof ApiError) setErrors(e.fields);
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: existing ? 'Edit policy' : 'Add a policy' }} />
      {error ? <Alert tone="danger" message={error} /> : null}
      {p.fromDoc ? (
        <Alert
          tone="info"
          message="Filled in from a document you confirmed. Check each field before you save."
        />
      ) : null}
      {!existing ? (
        <OptionChips
          label="Pet"
          value={f.petId}
          onChange={(v) => set('petId', v)}
          options={pets.map((x) => ({ value: x.id, label: x.name }))}
        />
      ) : null}
      <TextField
        label="Insurance company"
        value={f.insurerName}
        onChangeText={(v) => set('insurerName', v)}
        error={errors.insurerName}
        maxLength={120}
      />
      <TextField
        label="Plan name (optional)"
        value={f.planName}
        onChangeText={(v) => set('planName', v)}
        maxLength={120}
      />
      <TextField
        label="Policy number (optional)"
        value={f.policyNumber}
        onChangeText={(v) => set('policyNumber', v)}
        maxLength={80}
      />
      <DateField
        label="Start date (optional)"
        value={f.startDate}
        onChange={(v) => set('startDate', v)}
        optional
      />
      <DateField
        label="Renewal date (optional)"
        value={f.renewalDate}
        onChange={(v) => set('renewalDate', v)}
        optional
        error={errors.renewalDate}
      />
      <MoneyField
        label="Premium (optional)"
        value={f.premium}
        onChange={(v) => set('premium', v)}
        error={errors.premiumCents}
      />
      <OptionChips
        label="Paid"
        value={f.premiumInterval}
        onChange={(v) => set('premiumInterval', v)}
        options={PREMIUM_INTERVALS.map((i) => ({ value: i, label: PREMIUM_INTERVAL_LABEL[i] }))}
      />
      <MoneyField
        label="Deductible (optional)"
        value={f.deductible}
        onChange={(v) => set('deductible', v)}
        error={errors.deductibleCents}
      />
      <OptionChips
        label="Deductible applies"
        value={f.deductibleType}
        onChange={(v) => set('deductibleType', v)}
        options={DEDUCTIBLE_TYPES.map((t) => ({ value: t, label: DEDUCTIBLE_TYPE_LABEL[t] }))}
      />
      <TextField
        label="Reimbursement rate % (optional)"
        keyboardType="number-pad"
        value={f.rate}
        onChangeText={(v) => set('rate', v)}
        error={errors.reimbursementRatePct}
      />
      <MoneyField
        label="Annual limit (optional)"
        value={f.limit}
        onChange={(v) => set('limit', v)}
        error={errors.annualLimitCents}
      />
      <TextField
        label="Coverage details (optional)"
        hint="Copy what your policy says. PawPilot doesn’t interpret coverage."
        value={f.coverageDetails}
        onChangeText={(v) => set('coverageDetails', v)}
        multiline
        maxLength={4000}
      />
      <TextField
        label="How to get reimbursed (optional)"
        value={f.reimbursementInfo}
        onChangeText={(v) => set('reimbursementInfo', v)}
        multiline
        maxLength={2000}
      />
      <TextField
        label="Notes (optional)"
        value={f.notes}
        onChangeText={(v) => set('notes', v)}
        multiline
        maxLength={2000}
      />
      <Checkbox
        label="Remind me before it renews"
        checked={f.remindRenewal}
        onChange={(v) => set('remindRenewal', v)}
      />
      {f.remindRenewal ? (
        <OptionChips
          label="How early"
          value={f.renewalLeadDays}
          onChange={(v) => set('renewalLeadDays', v)}
          options={['3', '7', '14', '30', '60'].map((d) => ({ value: d, label: `${d} days` }))}
        />
      ) : null}
      {existing ? (
        <OptionChips
          label="Status"
          value={f.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: 'active', label: 'Active' },
            { value: 'ended', label: 'Ended' },
          ]}
        />
      ) : null}
      <Button title={existing ? 'Save changes' : 'Add policy'} loading={busy} onPress={save} />
      {existing ? (
        <Button
          title="Delete policy"
          variant="ghost"
          onPress={() =>
            RNAlert.alert(
              'Delete this policy?',
              'Its renewal reminder is removed too. Claims stay, without the policy link.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await moneyApi.deletePolicy(existing.id);
                      router.back();
                    } catch (e) {
                      setError(errorMessage(e));
                    }
                  },
                },
              ],
            )
          }
        />
      ) : null}
    </Screen>
  );
}
