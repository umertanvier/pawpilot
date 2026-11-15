import { redirect } from 'next/navigation';
import { FamilyTabs } from '@/components/family/tabs';
import { PageHeader } from '@/components/ui/card';
import { requirePageUser } from '@/server/session';

export default async function FamilyLayout({ children }: { children: React.ReactNode }) {
  const { me } = await requirePageUser();
  const household = me.households[0]!;
  if (household.role === 'sitter') redirect('/sitter');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Family & Caregivers"
        description="Who helps care for your pets, what each person does, and everything a sitter needs while you’re away."
      />
      <FamilyTabs />
      {children}
    </div>
  );
}
