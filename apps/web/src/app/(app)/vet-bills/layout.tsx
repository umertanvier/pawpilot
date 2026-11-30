import { redirect } from 'next/navigation';
import { BILL_COPY } from '@pawpilot/shared';
import { SectionTabs } from '@/components/money/bits';
import { PageHeader } from '@/components/ui/card';
import { requirePageUser } from '@/server/session';

const TABS = [
  { href: '/vet-bills', label: 'Overview' },
  { href: '/vet-bills/estimates', label: 'Estimates & bills' },
  { href: '/vet-bills/compare', label: 'Compare' },
  { href: '/vet-bills/assistance', label: 'Find financial help' },
  { href: '/vet-bills/applications', label: 'Applications' },
  { href: '/vet-bills/costs', label: 'What you’ll pay' },
];

export default async function VetBillsLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requirePageUser();
  const household = me.households[0];
  if (!household) redirect('/welcome');
  if (household.role === 'sitter') redirect('/sitter');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Vet Bill Rescue"
        description="Understand an estimate or bill, compare quotes, find financial help and plan what you’ll pay."
      />
      <p className="-mt-4 max-w-[75ch] text-sm text-muted print:hidden">{BILL_COPY.disclaimer}</p>
      <div className="print:hidden">
        <SectionTabs label="Vet Bill Rescue sections" tabs={TABS} exact={['/vet-bills']} />
      </div>
      {children}
    </div>
  );
}
