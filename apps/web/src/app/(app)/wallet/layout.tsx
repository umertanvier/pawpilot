import { redirect } from 'next/navigation';
import { SectionTabs } from '@/components/money/bits';
import { PageHeader } from '@/components/ui/card';
import { requirePageUser } from '@/server/session';

const TABS = [
  { href: '/wallet', label: 'Overview' },
  { href: '/wallet/expenses', label: 'Expenses' },
  { href: '/wallet/insurance', label: 'Insurance & claims' },
  { href: '/wallet/forecast', label: 'Forecast' },
];

export default async function WalletLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requirePageUser();
  const household = me.households[0];
  if (!household) redirect('/welcome');
  if (household.role === 'sitter') redirect('/sitter');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Pet Wallet"
        description="What your pets cost — vet visits, food, insurance and everything else — in one place."
      />
      <SectionTabs label="Pet Wallet sections" tabs={TABS} exact={['/wallet']} />
      {children}
    </div>
  );
}
