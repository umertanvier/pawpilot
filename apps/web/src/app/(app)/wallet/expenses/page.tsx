import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PlanGate } from '@/components/money/bits';
import { ExpensesPanel } from '@/components/money/expenses-panel';
import { EmptyState } from '@/components/ui/empty-state';
import { moneyContext } from '@/server/money-page';
import { listCategories, listExpenses } from '@/server/services/expenses';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Expenses' };

export default async function ExpensesPage() {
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
      <PlanGate title="Pet Wallet is part of the Plus and Family plans">
        Upgrade to record expenses, attach receipts and export reports.
      </PlanGate>
    );
  const [initial, categories] = await Promise.all([
    listExpenses(auth, { householdId: m.household.id, sort: 'date_desc', limit: 50, offset: 0 }),
    listCategories(auth, m.household.id),
  ]);
  return (
    <Suspense>
      <ExpensesPanel
        initial={initial}
        categories={categories}
        pets={m.walletPets}
        canShared={m.canShared}
        canAdd={m.canManageAny}
        isOwner={m.owner}
      />
    </Suspense>
  );
}
