import type { Metadata } from 'next';
import { HouseholdForm } from '@/components/app/settings-forms';
import { SettingsPage } from '@/components/app/settings-page';
import { withUser } from '@/server/db';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Household' };

export default async function HouseholdPage() {
  const { auth, me } = await requirePageUser();
  const h = me.households[0]!;
  const [row] = await withUser(
    auth,
    (tx) => tx<{ timezone: string }[]>`select timezone from public.households where id = ${h.id}`,
  );
  return (
    <SettingsPage
      title="Household"
      description="Members, roles and pet access arrive with family sharing in a later update."
    >
      <HouseholdForm
        id={h.id}
        name={h.name}
        timezone={row?.timezone ?? me.timezone}
        isOwner={h.role === 'owner'}
      />
    </SettingsPage>
  );
}
