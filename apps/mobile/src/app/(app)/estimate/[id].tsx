import {
  BILL_COPY,
  DOC_KIND_LABEL,
  ITEM_CATEGORY_LABEL,
  formatDateUS,
  formatMoney,
  type BillAnalysisDto,
  type EstimateDto,
} from '@pawpilot/shared';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, View } from 'react-native';
import { Row } from '@/components/money-ui';
import { VetQuestions } from '@/components/vet-questions';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { shareExport } from '@/lib/health';
import { moneyApi } from '@/lib/money';
import { useColors } from '@/theme';

const amt = (i: {
  amountCents: number | null;
  amountLowCents: number | null;
  amountHighCents: number | null;
}) =>
  i.amountCents != null
    ? formatMoney(i.amountCents)
    : i.amountLowCents != null || i.amountHighCents != null
      ? `${formatMoney(i.amountLowCents)}–${formatMoney(i.amountHighCents)}`
      : '—';

/** One estimate or bill: each charge explained, the totals check, differences from the estimate, questions. */
export default function EstimateScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const [e, setE] = useState<EstimateDto | null>(null);
  const [a, setA] = useState<BillAnalysisDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [est, an] = await Promise.all([moneyApi.estimate(id), moneyApi.analysis(id)]);
      setE(est);
      setA(an);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  if (!e)
    return (
      <Screen edges="none">
        <Text tone="muted">{error ?? 'Loading…'}</Text>
      </Screen>
    );

  async function explain(useAi: boolean) {
    setBusy(useAi ? 'ai' : 'explain');
    setError(null);
    try {
      const r = await moneyApi.analyze(id, useAi);
      setA(r);
      if (r.safety.replaced)
        setNotice(
          `${r.safety.replaced} AI explanation${r.safety.replaced === 1 ? ' was' : 's were'} removed because ${r.safety.replaced === 1 ? 'it' : 'they'} didn’t meet PawPilot’s wording rules. Ask your clinic about ${r.safety.replaced === 1 ? 'that line' : 'those lines'}.`,
        );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }
  const unknown = a?.explanations.filter((x) => x.source === 'none').length ?? 0;
  const consent = me?.privacy.aiProcessingConsent ?? false;

  return (
    <Screen edges="none">
      <Stack.Screen options={{ title: DOC_KIND_LABEL[e.docKind] }} />
      {e.urgent ? <Alert tone="danger" message={BILL_COPY.urgent} /> : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      {notice ? <Alert tone="success" message={notice} /> : null}
      <Card>
        <Text variant="h2">{e.label}</Text>
        <Text tone="muted">
          {e.petName} · {e.clinicName ?? 'Clinic not entered'}
          {e.documentDate ? ` · ${formatDateUS(e.documentDate)}` : ''}
        </Text>
        <Row
          label="Total shown"
          value={
            e.totalCents != null
              ? formatMoney(e.totalCents)
              : e.totalHighCents != null
                ? `${formatMoney(e.totalLowCents)}–${formatMoney(e.totalHighCents)}`
                : 'Not shown'
          }
          strong
        />
        <Row label="Lines add up to" value={formatMoney(e.totalsCheck.itemsTotalCents)} />
        {e.totalsCheck.note ? <Alert tone="warning" message={e.totalsCheck.note} /> : null}
        {e.exclusions ? <Text variant="bodySm">Not included: {e.exclusions}</Text> : null}
        <Button
          title="Share summary PDF"
          variant="secondary"
          loading={busy === 'pdf'}
          onPress={async () => {
            setBusy('pdf');
            try {
              await shareExport(
                `/vet-estimates/${e.id}/summary`,
                'bill-summary.pdf',
                'Bill summary',
              );
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(null);
            }
          }}
        />
        {e.docKind !== 'estimate' ? (
          <Button
            title="Add to Pet Wallet"
            variant="ghost"
            onPress={() =>
              router.push({
                pathname: '/expense-form',
                params: {
                  petId: e.petId,
                  amount: e.totalCents != null ? String(e.totalCents) : '',
                  date: e.documentDate ?? '',
                  provider: e.clinicName ?? '',
                  description: e.title ?? '',
                  estimateId: e.id,
                },
              })
            }
          />
        ) : null}
      </Card>
      <Card>
        <Text variant="h3">What each charge is</Text>
        <Text variant="bodySm" tone="muted">
          {BILL_COPY.disclaimer}
        </Text>
        {e.items.length ? (
          <Button
            title={a ? 'Explain again' : 'Explain the charges'}
            variant={a ? 'secondary' : 'primary'}
            loading={busy === 'explain'}
            onPress={() => explain(false)}
          />
        ) : (
          <Text tone="muted">No lines yet.</Text>
        )}
        {e.items.map((i) => {
          const x = a?.explanations.find((y) => y.itemId === i.id || y.lineNo === i.lineNo);
          return (
            <View
              key={i.id}
              style={{ gap: 4, paddingVertical: 6, borderTopWidth: 1, borderColor: c.border }}
            >
              <Row label={i.description} value={amt(i)} sub={ITEM_CATEGORY_LABEL[i.category]} />
              {x?.plainEnglish ? <Text>{x.plainEnglish}</Text> : null}
              {x ? (
                <Text variant="caption" tone="muted">
                  {x.source === 'glossary'
                    ? BILL_COPY.explanationSource.glossary
                    : x.source === 'ai'
                      ? BILL_COPY.explanationSource.ai
                      : 'PawPilot doesn’t recognize this wording.'}
                </Text>
              ) : null}
              {x?.unclear ? (
                <Alert
                  tone="warning"
                  title="Worth asking about"
                  message={`${x.unclearReasons.join(' ')}${x.question ? ` Ask: “${x.question}”` : ''}`}
                />
              ) : null}
            </View>
          );
        })}
        {a && unknown > 0 && e.canEdit ? (
          consent ? (
            <View style={{ gap: 6 }}>
              <Text variant="bodySm" tone="muted">
                AI can suggest what the wording usually means. Only the wording of those lines is
                sent — no names or amounts — and every answer is checked before you see it. Uses one
                AI message from your plan.
              </Text>
              <Button
                title="Explain the rest with AI"
                variant="secondary"
                loading={busy === 'ai'}
                onPress={() => explain(true)}
              />
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <Text variant="bodySm" tone="muted">
                Turn on AI processing in Privacy settings if you’d like AI to suggest what
                unfamiliar lines mean.
              </Text>
              <Button
                title="Privacy settings"
                variant="ghost"
                onPress={() => router.push('/privacy')}
              />
            </View>
          )
        ) : null}
      </Card>
      {a?.diff ? (
        <Card>
          <Text variant="h3">Compared with the estimate</Text>
          <Text tone="muted">{a.diff.summary}</Text>
          {a.diff.rows
            .filter((r) => r.status !== 'same')
            .map((r, i) => (
              <Row
                key={i}
                label={r.invoiceLine?.description ?? r.estimateLine?.description ?? ''}
                sub={
                  r.status === 'invoice_only'
                    ? 'Only on the bill'
                    : r.status === 'estimate_only'
                      ? 'Only on the estimate'
                      : 'Different amount'
                }
                value={
                  r.differenceCents == null
                    ? '—'
                    : `${r.differenceCents > 0 ? '+' : ''}${formatMoney(r.differenceCents)}`
                }
              />
            ))}
        </Card>
      ) : null}
      <VetQuestions source={{ type: 'estimate', id: e.id }} />
      {e.canEdit ? (
        <Button
          title="Edit lines and totals"
          variant="secondary"
          onPress={() => router.push({ pathname: '/estimate/new', params: { id: e.id } })}
        />
      ) : null}
      {e.canEdit ? (
        <Button
          title="Delete"
          variant="ghost"
          onPress={() =>
            RNAlert.alert(
              'Delete this estimate?',
              'Its explanations and questions are removed too. The original document stays in your Care Inbox.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await moneyApi.deleteEstimate(e.id);
                      router.back();
                    } catch (err) {
                      setError(errorMessage(err));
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
