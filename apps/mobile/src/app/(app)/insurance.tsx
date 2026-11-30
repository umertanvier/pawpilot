import {
  CLAIM_PACK_NOTICE,
  CLAIM_STATUS_LABEL,
  DEDUCTIBLE_TYPE_LABEL,
  INSURANCE_NOTICE,
  PREMIUM_INTERVAL_LABEL,
  formatDateUS,
  formatMoney,
  type ClaimDto,
  type PolicyDto,
} from '@pawpilot/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { LinkCard, Pill, PlanGate, Row } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';
import { useColors } from '@/theme';

/** Insurance policies (with renewal reminders) and claims. */
export default function InsuranceScreen() {
  const c = useColors();
  const { policy: highlight } = useLocalSearchParams<{ policy?: string }>();
  const s = useMoneyScreen<{ policies: PolicyDto[]; claims: ClaimDto[] } | null>(async (pets) => {
    void pets;
    try {
      const [policies, claims] = await Promise.all([moneyApi.policies(), moneyApi.claims()]);
      return { policies, claims };
    } catch {
      return null;
    }
  });
  const a = s.access;
  if (!a)
    return (
      <Screen edges="none">
        <Text tone="muted">{s.error ?? 'Loading…'}</Text>
      </Screen>
    );
  if (!a.features.insurance)
    return (
      <Screen edges="none">
        <PlanGate
          title="Insurance and Claim Pack are part of the Family plan"
          body="Keep each pet’s policy details, get a reminder before it renews, track claims and build a claim pack PDF from your documents."
        />
      </Screen>
    );
  if (!a.owner && a.insurancePets.length === 0)
    return (
      <Screen edges="none">
        <Card>
          <Text variant="h3">Insurance details aren’t shared with you</Text>
          <Text tone="muted">The household owner decides who can see insurance for each pet.</Text>
        </Card>
      </Screen>
    );
  const canManage = a.insurancePets.some((p) => p.canManage);
  const d = s.data;
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      <Text tone="muted" variant="bodySm">
        {INSURANCE_NOTICE}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="h2">Policies</Text>
        {canManage ? (
          <Button
            title="Add policy"
            variant="secondary"
            onPress={() => router.push('/policy-form')}
          />
        ) : null}
      </View>
      {d?.policies.length === 0 ? (
        <Card>
          <Text tone="muted">
            No policies yet. Add one to keep the details handy and get a reminder before it renews.
          </Text>
        </Card>
      ) : null}
      {d?.policies.map((p) => (
        <Card
          key={p.id}
          style={highlight === p.id ? { borderWidth: 2, borderColor: c.primary } : undefined}
        >
          <Text variant="h3">
            {p.insurerName}
            {p.planName ? ` · ${p.planName}` : ''}
          </Text>
          <Text variant="bodySm" tone="muted">
            {p.petName}
            {p.policyNumber ? ` · Policy ${p.policyNumber}` : ''}
            {p.status === 'ended' ? ' · Ended' : ''}
          </Text>
          <Row
            label="Premium"
            value={
              p.premiumCents != null
                ? `${formatMoney(p.premiumCents)} ${p.premiumInterval ? PREMIUM_INTERVAL_LABEL[p.premiumInterval] : ''}`
                : 'Not entered'
            }
          />
          <Row
            label="Deductible"
            value={
              p.deductibleCents != null
                ? `${formatMoney(p.deductibleCents)}${p.deductibleType ? ` · ${DEDUCTIBLE_TYPE_LABEL[p.deductibleType]}` : ''}`
                : 'Not entered'
            }
          />
          <Row
            label="Reimbursement rate"
            value={p.reimbursementRatePct != null ? `${p.reimbursementRatePct}%` : 'Not entered'}
          />
          <Row
            label="Renews"
            value={p.renewalDate ? formatDateUS(p.renewalDate) : 'Not entered'}
            sub={
              p.renewalDate
                ? p.remindRenewal
                  ? `Reminder ${p.renewalLeadDays} days before`
                  : 'No reminder'
                : undefined
            }
          />
          {p.coverageDetails ? (
            <Text variant="bodySm">Coverage (as you entered it): {p.coverageDetails}</Text>
          ) : null}
          {p.canEdit ? (
            <Button
              title="Edit"
              variant="ghost"
              onPress={() => router.push({ pathname: '/policy-form', params: { id: p.id } })}
            />
          ) : null}
        </Card>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="h2">Claims</Text>
        {canManage && a.features.claimPack ? (
          <Button
            title="Start a claim"
            variant="secondary"
            onPress={() => router.push('/claim-form')}
          />
        ) : null}
      </View>
      <Text variant="bodySm" tone="muted">
        {CLAIM_PACK_NOTICE}
      </Text>
      {d?.claims.length === 0 ? (
        <Card>
          <Text tone="muted">No claims yet.</Text>
        </Card>
      ) : null}
      {d?.claims.map((cl) => (
        <LinkCard
          key={cl.id}
          title={cl.title}
          sub={`${cl.petName}${cl.insurerName ? ` · ${cl.insurerName}` : ''} · ${cl.documents.length} document${cl.documents.length === 1 ? '' : 's'}`}
          onPress={() => router.push({ pathname: '/claim/[id]', params: { id: cl.id } })}
          right={<Pill label={CLAIM_STATUS_LABEL[cl.status]} />}
        />
      ))}
    </Screen>
  );
}
