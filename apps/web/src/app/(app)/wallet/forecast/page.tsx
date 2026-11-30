import type { Metadata } from 'next';
import { PlanGate } from '@/components/money/bits';
import { ForecastPanel } from '@/components/money/forecast-panel';
import { EmptyState } from '@/components/ui/empty-state';
import { moneyContext } from '@/server/money-page';
import { listCategories } from '@/server/services/expenses';
import { listForecasts } from '@/server/services/forecast';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Cost forecast' };

export default async function ForecastPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.canSeeMoney)
    return (
      <EmptyState title="Expenses aren’t shared with you">
        The household owner decides who can see what each pet costs.
      </EmptyState>
    );
  if (!m.features.expenses)
    return (
      <PlanGate title="The cost forecast is part of the Plus and Family plans">
        See what the next months are likely to cost, built from your insurance, repeating expenses
        and the costs you expect.
      </PlanGate>
    );
  const [forecasts, categories] = await Promise.all([
    listForecasts(auth, m.household.id),
    listCategories(auth, m.household.id),
  ]);
  return (
    <ForecastPanel
      forecasts={forecasts}
      categories={categories}
      pets={m.walletPets}
      canEdit={m.canManageAny}
    />
  );
}
