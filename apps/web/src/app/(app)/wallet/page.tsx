import type { Metadata } from 'next';
import { EmptyState } from '@/components/ui/empty-state';
import { PlanGate } from '@/components/money/bits';
import { WalletOverview } from '@/components/money/wallet-overview';
import { moneyContext } from '@/server/money-page';
import {
  listCategories,
  listExpenses,
  moneyReady,
  walletSummary,
} from '@/server/services/expenses';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Pet Wallet' };

export default async function WalletPage() {
  const { auth, me } = await requirePageUser();
  const m = await moneyContext(auth, me);
  if (!m.canSeeMoney)
    return (
      <EmptyState title="Expenses aren’t shared with you">
        The household owner decides who can see what each pet costs. Ask them if you need access.
      </EmptyState>
    );
  if (!m.features.expenses)
    return (
      <PlanGate title="Pet Wallet is part of the Plus and Family plans">
        Track every pet expense, see totals by month, category and pet, keep receipts with each
        cost, export reports and plan ahead with a cost forecast. The Assistance Finder in Vet Bill
        Rescue stays free on every plan.
      </PlanGate>
    );
  const [summary, ready, recent, categories] = await Promise.all([
    walletSummary(auth, { householdId: m.household.id }),
    moneyReady(auth, m.household.id),
    listExpenses(auth, { householdId: m.household.id, sort: 'date_desc', limit: 6, offset: 0 }),
    listCategories(auth, m.household.id),
  ]);
  return (
    <WalletOverview
      initialSummary={summary}
      ready={ready}
      recent={recent.data}
      categories={categories}
      pets={m.walletPets}
      canShared={m.canShared}
      canAdd={m.canManageAny}
    />
  );
}
