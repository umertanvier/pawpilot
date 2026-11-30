import { formatDateUS, formatMoney, type ExpenseCategoryDto } from '@pawpilot/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { LinkCard, OptionChips, Pill } from '@/components/money-ui';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/lib/api';
import { shareExport } from '@/lib/health';
import { moneyApi, type ExpenseList } from '@/lib/money';
import { useMoneyScreen } from '@/lib/money-hooks';

/** All expenses, with search, filters, sorting, categories and exports. */
export default function ExpensesScreen() {
  const [q, setQ] = useState('');
  const [petId, setPetId] = useState('');
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('date_desc');
  const [limit, setLimit] = useState(50);
  const [newCat, setNewCat] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const s = useMoneyScreen<{ list: ExpenseList; cats: ExpenseCategoryDto[] }>(async () => {
    const [list, cats] = await Promise.all([
      moneyApi.expenses({
        q: q.trim() || undefined,
        petId: petId || undefined,
        kind: kind || undefined,
        sort,
        limit,
      }),
      moneyApi.categories(),
    ]);
    return { list, cats };
  }, [q, petId, kind, sort, limit]);
  const a = s.access;
  const d = s.data;
  async function exportAs(format: 'csv' | 'pdf') {
    try {
      const qs = new URLSearchParams({ format });
      if (petId) qs.set('petId', petId);
      if (kind) qs.set('kind', kind);
      await shareExport(`/expenses/export?${qs}`, `pawpilot-expenses.${format}`, 'Pet expenses');
    } catch (e) {
      s.setError(errorMessage(e));
    }
  }
  return (
    <Screen edges="none">
      {s.error ? <Alert tone="danger" message={s.error} /> : null}
      {msg ? <Alert tone="success" message={msg} /> : null}
      {a?.canManageAny ? (
        <Button title="Add expense" onPress={() => router.push('/expense-form')} />
      ) : null}
      <TextField
        label="Search"
        value={q}
        onChangeText={setQ}
        placeholder="Clinic, store or note"
        returnKeyType="search"
      />
      <OptionChips
        label="Pet"
        value={petId}
        onChange={setPetId}
        options={[
          { value: '', label: 'All' },
          ...(a?.walletPets ?? []).map((p) => ({ value: p.id, label: p.name })),
          { value: 'shared', label: 'Shared' },
        ]}
      />
      <OptionChips
        label="Paid or estimated"
        value={kind}
        onChange={setKind}
        options={[
          { value: '', label: 'Both' },
          { value: 'actual', label: 'Paid' },
          { value: 'estimated', label: 'Estimated' },
        ]}
      />
      <OptionChips
        label="Sort by"
        value={sort}
        onChange={setSort}
        options={[
          { value: 'date_desc', label: 'Newest' },
          { value: 'date_asc', label: 'Oldest' },
          { value: 'amount_desc', label: 'Largest' },
          { value: 'amount_asc', label: 'Smallest' },
        ]}
      />
      {d ? (
        <Text tone="muted" accessibilityLiveRegion="polite">
          {d.list.total} {d.list.total === 1 ? 'expense' : 'expenses'} ·{' '}
          {formatMoney(d.list.actualCents)} paid
          {d.list.estimatedCents ? ` · ${formatMoney(d.list.estimatedCents)} estimated` : ''}
        </Text>
      ) : (
        <Text tone="muted">Loading…</Text>
      )}
      <View style={{ gap: 10 }}>
        {d?.list.data.map((e) => (
          <LinkCard
            key={e.id}
            title={e.description || e.provider || e.categoryName}
            sub={`${formatDateUS(e.spentOn)} · ${e.categoryName} · ${e.petName ?? 'Shared'}`}
            label={`${e.description || e.categoryName}, ${formatMoney(e.amountCents, e.currency)}`}
            onPress={() => router.push({ pathname: '/expense-form', params: { id: e.id } })}
            right={
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text weight="bold">{formatMoney(e.amountCents, e.currency)}</Text>
                {e.kind === 'estimated' ? <Pill label="Estimated" tone="warning" /> : null}
              </View>
            }
          />
        ))}
      </View>
      {d && d.list.data.length < d.list.total ? (
        <Button
          title="Show more"
          variant="secondary"
          onPress={() => setLimit((l) => Math.min(200, l + 50))}
        />
      ) : null}
      {d && d.list.total === 0 ? (
        <Card>
          <Text tone="muted">{q || petId || kind ? 'No expenses match.' : 'No expenses yet.'}</Text>
        </Card>
      ) : null}
      <Card>
        <Text variant="h3">Export</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="CSV" variant="secondary" onPress={() => exportAs('csv')} />
          <Button title="PDF report" variant="secondary" onPress={() => exportAs('pdf')} />
        </View>
      </Card>
      {a && (a.owner || a.canShared) && d ? (
        <Card>
          <Text variant="h3">Categories</Text>
          <Text variant="bodySm" tone="muted">
            {d.cats
              .filter((c) => !c.archived)
              .map((c) => c.name)
              .join(', ')}
          </Text>
          <TextField label="New category" value={newCat} onChangeText={setNewCat} maxLength={60} />
          <Button
            title="Add category"
            variant="secondary"
            onPress={async () => {
              if (!newCat.trim()) return;
              try {
                await moneyApi.addCategory(newCat.trim());
                setMsg(`Added “${newCat.trim()}”.`);
                setNewCat('');
                void s.reload();
              } catch (e) {
                s.setError(errorMessage(e));
              }
            }}
          />
        </Card>
      ) : null}
    </Screen>
  );
}
