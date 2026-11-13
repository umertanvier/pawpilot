import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AppError, addDays, calendarQuerySchema, todayIn, zonedTimeToUtc } from '@pawpilot/shared';
import { MedicationDetail } from '@/components/health/medication-detail';
import { Alert } from '@/components/ui/alert';
import { getCalendar, householdTimezone } from '@/server/services/calendar';
import { getMedication, listRefills } from '@/server/services/medications';
import { requirePagePet } from '@/server/session';

export const metadata: Metadata = { title: 'Medication' };

export default async function MedicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; medId: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id, medId } = await params;
  const sp = await searchParams;
  const { auth, pet } = await requirePagePet(id);
  if (!/^[0-9a-f-]{36}$/i.test(medId)) notFound();
  const med = await getMedication(auth, medId).catch((e) => {
    if (e instanceof AppError && e.code === 'NOT_FOUND') notFound();
    throw e;
  });
  if (med.petId !== pet.id) notFound();
  const hh = await householdTimezone(auth, pet.householdId);
  const today = todayIn(hh.timezone);
  const [items, refills] = await Promise.all([
    med.schedule
      ? getCalendar(
          auth,
          calendarQuerySchema.parse({
            from: zonedTimeToUtc(addDays(today, -1), '00:00', hh.timezone).toISOString(),
            to: zonedTimeToUtc(addDays(today, 2), '00:00', hh.timezone).toISOString(),
            petId: pet.id,
            kinds: 'medication',
            status: 'all',
          }),
        )
      : Promise.resolve([]),
    listRefills(auth, med.id),
  ]);
  const doses = items.filter((i) => i.id === med.id).sort((a, b) => a.start.localeCompare(b.start));
  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/pets/${pet.id}/health?tab=medications`}
        className="text-[15px] font-semibold text-primary-strong"
      >
        ← {pet.name}’s medications
      </Link>
      {sp.saved && <Alert tone="success">Saved.</Alert>}
      <MedicationDetail
        med={med}
        doses={doses}
        refills={refills}
        timezone={hh.timezone}
        today={today}
      />
    </div>
  );
}
