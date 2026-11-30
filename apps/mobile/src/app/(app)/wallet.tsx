import {
  formatDateUS,
  formatMoney,
  type ExpenseDto,
  type MoneyReadyItemDto,
  type WalletSummaryDto,
} from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkCard, MonthBars, PlanGate, ShareBars } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { errorMessage } from '@/lib/api';
import { moneyApi } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

/** Pet Wallet home: what's been spent, by category and pet, documents ready to add, recent costs. */
export default function WalletScreen() {
  const [notice, setNotice] = useState<string | null>(null);
  const s = useMoneyScreen<{
    summary: WalletSummaryDto;
    ready: MoneyReadyItemDto[];
    recent: ExpenseDto[];
  } | null>(async () => {
    try {
      const [summary, ready, recent] = await Promise.all([
        moneyApi.summary(),
        moneyApi.ready(),
        moneyApi.expenses({ limit: 5 }),
      ]);
      return { summary, ready, recent: recent.data };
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
  if (!a.canSeeMoney)
    return (
      <Screen edges="none">
        <Card>
          <Text variant="h3">Expenses aren’t shared with you</Text>
          <Text tone="muted">The household owner decides who can see what each pet costs.</Text>
        </Card>
      </Screen>
    );
  if (!a.features.expenses)
    return (
      <Screen edges="none">
        <PlanGate
          title="Pet Wallet is part of the Plus and Family plans"
          body="Track every pet expense, see totals by month, category and pet, keep receipts with each cost and plan ahead with a forecast. The Assistance Finder stays free."
        />
        <Button
          title="Find financial help (free)"
          variant="secondary"
          onPress={() => router.push('/assistance')}
        />
      </Screen>
    );
  const d = s.data;
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {notice ? <Alert tone="success" message={notice} /> : null}
      <Card>
        <Text variant="bodySm" tone="muted" weight="semibold">
          Spent in the last 12 months
        </Text>
        <Text variant="display">{formatMoney(d?.summary.actualCents ?? 0)}</Text>
        {d && d.summary.upcomingEstimatedCents > 0 ? (
          <Text tone="muted">
            Coming up: {formatMoney(d.summary.upcomingEstimatedCents)} in estimated costs, not
            counted as spent.
          </Text>
        ) : null}
        {d && d.summary.count > 0 ? (
          <MonthBars
            months={d.summary.byMonth.map((m) => m.key)}
            paid={d.summary.byMonth.map((m) => m.actualCents)}
          />
        ) : (
          <Text tone="muted">
            Nothing recorded yet. Add an expense, or confirm a vet invoice in the Care Inbox.
          </Text>
        )}
        {a.canManageAny ? (
          <Button title="Add expense" onPress={() => router.push('/expense-form')} />
        ) : null}
      </Card>
      <View style={{ gap: 10 }}>
        <LinkCard
          title="Expenses"
          sub="Search, filter, edit and export"
          onPress={() => router.push('/expenses')}
        />
        <LinkCard
          title="Insurance & claims"
          sub="Policies, renewal reminders, Claim Pack"
          onPress={() => router.push('/insurance')}
        />
        <LinkCard
          title="Forecast"
          sub="What the coming months may cost"
          onPress={() => router.push('/forecast')}
        />
      </View>
      {d && d.ready.length > 0 ? (
        <Card>
          <Text variant="h3">Ready to add</Text>
          <Text variant="bodySm" tone="muted">
            From documents you confirmed. Nothing is added until you check it and save.
          </Text>
          {d.ready.map((r) => (
            <View key={`${r.documentId}${r.kind}`} style={{ gap: 6, paddingVertical: 6 }}>
              <Text weight="semibold">{r.documentTitle}</Text>
              <Text variant="bodySm" tone="muted">
                {r.petName}
                {r.documentDate ? ` · ${formatDateUS(r.documentDate)}` : ''}
                {r.kind === 'expense' && r.suggestion.amountCents != null
                  ? ` · ${formatMoney(r.suggestion.amountCents)}`
                  : ''}
                {r.kind === 'estimate'
                  ? ' · an estimate'
                  : r.kind === 'insurance'
                    ? ' · insurance details'
                    : ''}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {r.kind === 'expense' ? (
                  <Button
                    title="Review and add"
                    onPress={() =>
                      router.push({
                        pathname: '/expense-form',
                        params: {
                          fromDoc: r.documentId,
                          docTitle: r.documentTitle,
                          petId: r.petId,
                          amount: String(r.suggestion.paidCents ?? r.suggestion.amountCents ?? ''),
                          date: r.suggestion.spentOn ?? r.documentDate ?? '',
                          provider: r.suggestion.provider ?? '',
                        },
                      })
                    }
                  />
                ) : r.kind === 'estimate' ? (
                  <Button
                    title="Open in Vet Bill Rescue"
                    onPress={() => router.push('/estimate/new')}
                  />
                ) : (
                  <Button
                    title="Review policy details"
                    onPress={() =>
                      router.push({
                        pathname: '/policy-form',
                        params: {
                          fromDoc: r.documentId,
                          petId: r.petId,
                          insurer: r.suggestion.insurerName ?? '',
                          policyNumber: r.suggestion.policyNumber ?? '',
                        },
                      })
                    }
                  />
                )}
                <Button
                  title="Don’t add"
                  variant="ghost"
                  onPress={async () => {
                    try {
                      await moneyApi.dismissReady(r.documentId, r.kind);
                      setNotice(`“${r.documentTitle}” won’t be suggested again.`);
                      void s.reload();
                    } catch (e) {
                      s.setError(errorMessage(e));
                    }
                  }}
                />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {d && d.summary.byCategory.some((r) => r.actualCents > 0) ? (
        <Card>
          <Text variant="h3">By category</Text>
          <ShareBars
            rows={d.summary.byCategory
              .filter((r) => r.actualCents > 0)
              .map((r) => ({ key: r.key, label: r.label, cents: r.actualCents }))}
          />
        </Card>
      ) : null}
      {d && d.summary.byPet.some((r) => r.actualCents > 0) ? (
        <Card>
          <Text variant="h3">By pet</Text>
          <ShareBars
            rows={d.summary.byPet
              .filter((r) => r.actualCents > 0)
              .map((r) => ({ key: r.key, label: r.label, cents: r.actualCents }))}
          />
        </Card>
      ) : null}
      {d && d.recent.length > 0 ? (
        <Card>
          <Text variant="h3">Recent expenses</Text>
          {d.recent.map((e) => (
            <View
              key={e.id}
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}
            >
              <View style={{ flex: 1 }}>
                <Text weight="semibold" numberOfLines={1}>
                  {e.description || e.provider || e.categoryName}
                </Text>
                <Text variant="bodySm" tone="muted">
                  {formatDateUS(e.spentOn)} · {e.petName ?? 'Shared'}
                  {e.kind === 'estimated' ? ' · estimated' : ''}
                </Text>
              </View>
              <Text weight="semibold">{formatMoney(e.amountCents, e.currency)}</Text>
            </View>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
