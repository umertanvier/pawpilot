import {
  formatMoney,
  parseMoneyToCents,
  type ApplicationDto,
  type ClaimDto,
  type CostCaseDto,
  type EstimateDto,
  type Figure,
} from '@pawpilot/shared';
import { useState } from 'react';
import { Alert as RNAlert } from 'react-native';
import { MoneyField, OptionChips, PlanGate, Row } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

const SRC: Record<string, string> = {
  linked_estimate: 'from the linked estimate',
  linked_invoice: 'from the linked bill',
  linked_claim: 'from the linked insurance claim',
  linked_application: 'from the linked application',
  you_entered: 'you entered it',
  none: '',
};
const fig = (f: Figure) => (f.cents == null ? '—' : formatMoney(f.cents));

/** What's left to pay: the bill (or estimate) minus insurance and assistance received. */
export default function CostsScreen() {
  const s = useMoneyScreen<{
    cases: CostCaseDto[];
    estimates: EstimateDto[];
    claims: ClaimDto[];
    apps: ApplicationDto[];
  }>(async () => {
    const [c, e, cl, ap] = await Promise.all([
      api<{ data: CostCaseDto[] }>('/cost-cases'),
      api<{ data: EstimateDto[] }>('/vet-estimates'),
      moneyApi.claims().catch(() => [] as ClaimDto[]),
      moneyApi.applications(),
    ]);
    return { cases: c.data, estimates: e.data, claims: cl, apps: ap };
  });
  const [claimId, setClaimId] = useState('');
  const [appId, setAppId] = useState('');
  const [adding, setAdding] = useState(false);
  const [petId, setPetId] = useState('');
  const [title, setTitle] = useState('');
  const [estimateId, setEstimateId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [insurance, setInsurance] = useState('');
  const [assistance, setAssistance] = useState('');
  const [busy, setBusy] = useState(false);
  const a = s.access;
  if (a && !a.features.vetBillRescue)
    return (
      <Screen edges="none">
        <PlanGate
          title="Working out what you’ll pay is part of Plus and Family"
          body="Link an estimate or bill, insurance and assistance to see what’s left."
        />
      </Screen>
    );
  const pet = petId || a?.managePets[0]?.id || '';
  const mine = (s.data?.estimates ?? []).filter((e) => e.petId === pet);
  async function save() {
    const ins = insurance.trim() ? parseMoneyToCents(insurance) : null;
    const asst = assistance.trim() ? parseMoneyToCents(assistance) : null;
    if (!title.trim()) return s.setError('Give it a short name.');
    if ((insurance.trim() && ins === null) || (assistance.trim() && asst === null))
      return s.setError('Enter amounts like 1,250.');
    setBusy(true);
    try {
      await moneyApi.saveCase({
        petId: pet,
        title: title.trim(),
        estimateId: estimateId || null,
        finalInvoiceId: invoiceId || null,
        insuranceClaimId: claimId || null,
        assistanceApplicationId: appId || null,
        insuranceReimbursedCents: ins,
        assistanceReceivedCents: asst,
      });
      setAdding(false);
      setTitle('');
      await s.reload();
    } catch (e) {
      s.setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {s.data?.cases.length === 0 && !adding ? (
        <Card>
          <Text tone="muted">
            Start with an estimate for an upcoming procedure, or a bill you’re paying off.
          </Text>
        </Card>
      ) : null}
      {s.data?.cases.map((c) => (
        <Card key={c.id}>
          <Text variant="h3">{c.title}</Text>
          <Text variant="bodySm" tone="muted">
            {c.petName}
          </Text>
          <Row
            label="Estimated cost"
            value={fig(c.outOfPocket.estimated)}
            sub={SRC[c.outOfPocket.estimated.source]}
          />
          <Row
            label="Final bill"
            value={fig(c.outOfPocket.billed)}
            sub={SRC[c.outOfPocket.billed.source]}
          />
          <Row
            label="Insurance received"
            value={fig(c.outOfPocket.insuranceReimbursed)}
            sub={SRC[c.outOfPocket.insuranceReimbursed.source]}
          />
          <Row
            label="Assistance received"
            value={fig(c.outOfPocket.assistanceReceived)}
            sub={SRC[c.outOfPocket.assistanceReceived.source]}
          />
          <Row
            label="Left for you to pay"
            value={
              c.outOfPocket.remainingCents == null ? '—' : formatMoney(c.outOfPocket.remainingCents)
            }
            strong
          />
          <Text variant="caption" tone="muted">
            {c.outOfPocket.note}
          </Text>
          {c.canEdit ? (
            <Button
              title="Remove"
              variant="ghost"
              onPress={() =>
                RNAlert.alert(
                  'Remove this?',
                  'Only this calculation is removed — the linked items stay.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          await moneyApi.deleteCase(c.id);
                          await s.reload();
                        } catch (e) {
                          s.setError(errorMessage(e));
                        }
                      },
                    },
                  ],
                )
              }
            />
          ) : null}
        </Card>
      ))}
      {adding ? (
        <Card>
          <Text variant="h3">Work out what you’ll pay</Text>
          <OptionChips
            label="Pet"
            value={pet}
            onChange={(v) => {
              setPetId(v);
              setEstimateId('');
              setInvoiceId('');
            }}
            options={(a?.managePets ?? []).map((p) => ({ value: p.id, label: p.name }))}
          />
          <TextField
            label="Short name"
            placeholder="Knee surgery"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
          />
          <OptionChips
            label="Estimate"
            value={estimateId}
            onChange={setEstimateId}
            options={[
              { value: '', label: 'None' },
              ...mine
                .filter((e) => e.docKind === 'estimate')
                .map((e) => ({ value: e.id, label: e.label })),
            ]}
          />
          <OptionChips
            label="Final bill"
            value={invoiceId}
            onChange={setInvoiceId}
            options={[
              { value: '', label: 'None' },
              ...mine
                .filter((e) => e.docKind !== 'estimate')
                .map((e) => ({ value: e.id, label: e.label })),
            ]}
          />
          {(s.data?.claims ?? []).some((x) => x.petId === pet) ? (
            <OptionChips
              label="Insurance claim"
              value={claimId}
              onChange={setClaimId}
              options={[
                { value: '', label: 'None' },
                ...(s.data?.claims ?? [])
                  .filter((x) => x.petId === pet)
                  .map((x) => ({ value: x.id, label: x.title })),
              ]}
            />
          ) : null}
          {(s.data?.apps ?? []).length ? (
            <OptionChips
              label="Assistance application"
              value={appId}
              onChange={setAppId}
              options={[
                { value: '', label: 'None' },
                ...(s.data?.apps ?? [])
                  .filter((x) => !x.petId || x.petId === pet)
                  .map((x) => ({ value: x.id, label: x.program.name })),
              ]}
            />
          ) : null}
          <Text variant="caption" tone="muted">
            Or enter amounts yourself — an amount you enter is used instead of the linked one.
          </Text>
          <MoneyField
            label="Insurance reimbursement received"
            value={insurance}
            onChange={setInsurance}
          />
          <MoneyField label="Assistance received" value={assistance} onChange={setAssistance} />
          <Button title="Save" loading={busy} onPress={save} />
          <Button title="Cancel" variant="ghost" onPress={() => setAdding(false)} />
        </Card>
      ) : a?.managePets.length ? (
        <Button title="Work one out" onPress={() => setAdding(true)} />
      ) : null}
    </Screen>
  );
}
