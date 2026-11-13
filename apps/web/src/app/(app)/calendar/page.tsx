import type { Metadata } from 'next';
import { Suspense } from 'react';
import { todayIn } from '@pawpilot/shared';
import { CalendarView } from '@/components/calendar/calendar-view';
import { EmptyState } from '@/components/ui/empty-state';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { householdTimezone } from '@/server/services/calendar';
import { listContacts } from '@/server/services/contacts';
import { listPets } from '@/server/services/pets';
import { requirePageUser } from '@/server/session';

export const metadata: Metadata = { title: 'Calendar' };

export default async function CalendarPage() {
  const { auth, me } = await requirePageUser();
  const household = me.households[0]!;
  const [hh, pets, contacts] = await Promise.all([
    householdTimezone(auth, household.id),
    listPets(auth),
    listContacts(auth),
  ]);
  const today = todayIn(hh.timezone);
  const canHousehold = household.role === 'owner' || household.role === 'family';
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Calendar"
        description={`Appointments, doses, preventive care and reminders for everyone. Times are in your household’s time zone (${hh.timezone.replace(/_/g, ' ')}).`}
      />
      {pets.length === 0 ? (
        <EmptyState
          title="Add a pet first"
          action={<ButtonLink href="/pets/new">Add a pet</ButtonLink>}
        >
          Once a pet is added you can put appointments, medications and reminders on the calendar.
        </EmptyState>
      ) : (
        <Suspense>
          <CalendarView
            pets={pets.map((p) => ({ id: p.id, name: p.name, canEdit: p.permissions.editRecords }))}
            contacts={contacts}
            timezone={hh.timezone}
            today={today}
            canHousehold={canHousehold}
          />
        </Suspense>
      )}
    </div>
  );
}
