import {
  centsToInput,
  parseMoneyToCents,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ExpenseKind,
} from '@pawpilot/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { MoneyField, OptionChips } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { moneyAccess, moneyApi, todayIso } from '@/lib/money';
import { petsApi } from '@/lib/pets';

/** Add or edit an expense (also "Review and add" from a confirmed document). */
export default function ExpenseForm() {
  const p = useLocalSearchParams<{
    id?: string;
    fromDoc?: string;
    docTitle?: string;
    petId?: string;
    amount?: string;
    date?: string;
    provider?: string;
    estimateId?: string;
    description?: string;
  }>();
  const { me } = useAuth();
  const [cats, setCats] = useState<ExpenseCategoryDto[]>([]);
  const [pets, setPets] = useState<{ id: string; name: string; canManage: boolean }[]>([]);
  const [canShared, setCanShared] = useState(false);
  const [existing, setExisting] = useState<ExpenseDto | null>(null);
  const [f, setF] = useState({
    petId: p.petId ?? '',
    kind: 'actual' as ExpenseKind,
    amount: p.amount ? centsToInput(Number(p.amount)) : '',
    spentOn: p.date || todayIso(),
    categoryId: '',
    provider: p.provider ?? '',
    description: p.description ?? '',
    paymentNotes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    void (async () => {
      try {
        const [c, allPets, e] = await Promise.all([
          moneyApi.categories(),
          petsApi.list(),
          p.id ? moneyApi.expense(p.id) : Promise.resolve(null),
        ]);
        const a = moneyAccess(me!, allPets);
        setCats(c);
        setPets(a.managePets);
        setCanShared(a.canShared);
        if (e) {
          setExisting(e);
          setF({
            petId: e.petId ?? 'shared',
            kind: e.kind,
            amount: centsToInput(e.amountCents),
            spentOn: e.spentOn,
            categoryId: e.categoryId,
            provider: e.provider ?? '',
            description: e.description ?? '',
            paymentNotes: e.paymentNotes ?? '',
          });
        } else {
          setF((x) => ({
            ...x,
            petId: x.petId || a.managePets[0]?.id || 'shared',
            categoryId: c.find((k) => k.slug === 'vet_visits')?.id ?? c[0]?.id ?? '',
          }));
        }
      } catch (err) {
        setError(errorMessage(err));
      }
    })();
  }, [p.id, me]);

  async function save() {
    const cents = parseMoneyToCents(f.amount);
    if (cents === null) {
      setErrors({ amountCents: 'Enter an amount like 84.50.' });
      return;
    }
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      await moneyApi.saveExpense(
        {
          petId: f.petId === 'shared' ? null : f.petId,
          kind: f.kind,
          amountCents: cents,
          spentOn: f.spentOn,
          categoryId: f.categoryId,
          provider: f.provider.trim() || null,
          description: f.description.trim() || null,
          paymentNotes: f.paymentNotes.trim() || null,
          ...(!existing && p.fromDoc ? { fromReadyDocumentId: p.fromDoc } : {}),
          ...(!existing && p.estimateId ? { vetEstimateId: p.estimateId } : {}),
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

  const active = cats.filter((c) => !c.archived || c.id === f.categoryId);
  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: existing ? 'Edit expense' : 'Add expense' }} />
      {p.docTitle ? (
        <Alert
          tone="info"
          message={`Filled in from “${p.docTitle}”. Check each field before you save.`}
        />
      ) : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      {existing && !existing.canEdit ? (
        <Alert tone="info" message="You can see this expense but not change it." />
      ) : null}
      <OptionChips
        label="Is this paid or expected?"
        value={f.kind}
        onChange={(v) => set('kind', v)}
        options={[
          { value: 'actual', label: 'Paid' },
          { value: 'estimated', label: 'Estimated' },
        ]}
      />
      {f.kind === 'estimated' ? (
        <Text variant="bodySm" tone="muted">
          Estimated costs never count toward what you’ve spent.
        </Text>
      ) : null}
      <MoneyField
        label="Amount (USD)"
        value={f.amount}
        onChange={(v) => set('amount', v)}
        error={errors.amountCents}
      />
      <DateField
        label={f.kind === 'actual' ? 'Date paid' : 'Expected date'}
        value={f.spentOn}
        onChange={(v) => set('spentOn', v ?? todayIso())}
        max={f.kind === 'actual' ? todayIso() : undefined}
        error={errors.spentOn}
      />
      <OptionChips
        label="Pet"
        value={f.petId}
        onChange={(v) => set('petId', v)}
        options={[
          ...pets.map((x) => ({ value: x.id, label: x.name })),
          ...(canShared || existing?.petId === null ? [{ value: 'shared', label: 'Shared' }] : []),
        ]}
      />
      <OptionChips
        label="Category"
        value={f.categoryId}
        onChange={(v) => set('categoryId', v)}
        options={active.map((c) => ({ value: c.id, label: c.name }))}
      />
      {errors.categoryId ? (
        <Text tone="danger" variant="bodySm">
          {errors.categoryId}
        </Text>
      ) : null}
      <TextField
        label="Paid to (optional)"
        value={f.provider}
        onChangeText={(v) => set('provider', v)}
        maxLength={160}
      />
      <TextField
        label="What it was for (optional)"
        value={f.description}
        onChangeText={(v) => set('description', v)}
        maxLength={1000}
      />
      <TextField
        label="Payment notes (optional)"
        value={f.paymentNotes}
        onChangeText={(v) => set('paymentNotes', v)}
        multiline
        maxLength={1000}
      />
      {!existing || existing.canEdit ? (
        <Button title={existing ? 'Save changes' : 'Add expense'} loading={busy} onPress={save} />
      ) : null}
      {existing?.canEdit ? (
        <View>
          <Button
            title="Delete expense"
            variant="ghost"
            onPress={() =>
              RNAlert.alert(
                'Delete this expense?',
                existing.receiptDocumentId
                  ? 'The receipt stays in your Care Inbox and will be offered again under “Ready to add”.'
                  : 'It will be removed from your totals.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await moneyApi.deleteExpense(existing.id);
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
        </View>
      ) : null}
    </Screen>
  );
}
