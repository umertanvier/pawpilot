/**
 * Phase 4 integration tests: medications (T-MED-01…08), calendar & scheduling (T-CAL-01…09),
 * reminders → notifications (dedupe, quiet hours, missed-dose follow-up), push receipts, email,
 * the private calendar link, the health timeline and "ready to add" — against a real local
 * Postgres with RLS. Push (Expo) and email (Resend) are stand-ins on fake URLs; nothing leaves
 * this machine.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as medications from '@/app/api/v1/medications/route';
import * as medication from '@/app/api/v1/medications/[id]/route';
import * as medStatus from '@/app/api/v1/medications/[id]/status/route';
import * as medLogs from '@/app/api/v1/medications/[id]/logs/route';
import * as medLog from '@/app/api/v1/medication-logs/[id]/route';
import * as refills from '@/app/api/v1/medications/[id]/refills/route';
import * as adherenceRoute from '@/app/api/v1/medications/[id]/adherence/route';
import * as vaccinations from '@/app/api/v1/vaccinations/route';
import * as vaccination from '@/app/api/v1/vaccinations/[id]/route';
import * as preventive from '@/app/api/v1/preventive-care/route';
import * as appointments from '@/app/api/v1/appointments/route';
import * as calendar from '@/app/api/v1/calendar/route';
import * as events from '@/app/api/v1/calendar/events/route';
import * as event from '@/app/api/v1/calendar/events/[id]/route';
import * as eventCancel from '@/app/api/v1/calendar/events/[id]/cancel/route';
import * as feeds from '@/app/api/v1/calendar/feeds/route';
import * as feedRevoke from '@/app/api/v1/calendar/feeds/[id]/route';
import * as feed from '@/app/api/v1/calendar/feed/[token]/route';
import * as act from '@/app/api/v1/occurrences/act/route';
import * as notifications from '@/app/api/v1/notifications/route';
import * as notifMark from '@/app/api/v1/notifications/mark/route';
import * as notifUnread from '@/app/api/v1/notifications/unread/route';
import * as prefs from '@/app/api/v1/notifications/preferences/route';
import * as pushTokens from '@/app/api/v1/push-tokens/route';
import * as records from '@/app/api/v1/health-records/route';
import * as recordOne from '@/app/api/v1/health-records/[id]/route';
import * as revisions from '@/app/api/v1/health-records/[id]/revisions/route';
import * as timelineRoute from '@/app/api/v1/timeline/route';
import * as ready from '@/app/api/v1/ready-to-add/route';
import * as readyOne from '@/app/api/v1/ready-to-add/[id]/route';
import * as cron from '@/app/api/internal/jobs/route';
import { setClockForTests } from '@/server/clock';
import { env } from '@/server/env';
import { runNotificationCycle } from '@/server/notify/engine';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

// ── stand-ins for Expo push and Resend ─────────────────────────────────────
type PushCall = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  categoryId?: string;
};
const pushSent: PushCall[] = [];
const emailsSent: { to: string[]; subject: string; text: string }[] = [];
let pushBehavior: (
  m: PushCall,
) =>
  | { status: 'ok'; id: string }
  | { status: 'error'; message: string; details: { error: string } } = () => ({
  status: 'ok',
  id: `ticket-${crypto.randomUUID()}`,
});
let receiptBehavior: (id: string) => unknown = () => ({ status: 'ok' });
const realFetch = globalThis.fetch;
const mutableEnv = env as unknown as Record<string, string>;
const savedEnv = { ...mutableEnv };

beforeAll(() => {
  db();
  Object.assign(mutableEnv, {
    expoPushUrl: 'http://push.test/--/api/v2/push',
    resendBaseUrl: 'http://email.test',
    resendApiKey: 're_test_only',
    emailFrom: 'PawPilot <reminders@example.com>',
    cronSecret: 'test-cron-secret',
    appBaseUrl: 'http://localhost:3000',
  });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith('http://push.test/')) {
      const body = JSON.parse(String(init?.body ?? 'null'));
      if (url.endsWith('/send')) {
        const msgs = body as PushCall[];
        pushSent.push(...msgs);
        return Response.json({ data: msgs.map((m) => pushBehavior(m)) });
      }
      const ids = (body as { ids: string[] }).ids;
      return Response.json({
        data: Object.fromEntries(ids.map((id) => [id, receiptBehavior(id)]).filter(([, v]) => v)),
      });
    }
    if (url.startsWith('http://email.test/')) {
      const body = JSON.parse(String(init?.body ?? 'null'));
      emailsSent.push({ to: body.to, subject: body.subject, text: body.text });
      return Response.json({ id: `email-${emailsSent.length}` });
    }
    return realFetch(input, init);
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  Object.assign(mutableEnv, savedEnv);
  setClockForTests(null);
});
beforeEach(() => {
  installFakeAuth();
  pushSent.length = 0;
  emailsSent.length = 0;
  pushBehavior = () => ({ status: 'ok', id: `ticket-${crypto.randomUUID()}` });
  receiptBehavior = () => ({ status: 'ok' });
});
afterEach(() => setClockForTests(null));

// ── helpers ─────────────────────────────────────────────────────────────────
const at = (iso: string) => setClockForTests(new Date(iso));

async function household(timezone = 'America/New_York') {
  const id = await createUser(uniqueEmail('owner'));
  const r = await call(households.POST, { user: id, body: { name: 'Home', timezone } });
  expect(r.status).toBe(201);
  const p = await call(pets.POST, { user: id, body: { name: 'Biscuit', species: 'dog' } });
  expect(p.status).toBe(201);
  return { owner: id, householdId: r.json.id as string, petId: p.json.id as string };
}

async function addMember(
  householdId: string,
  petId: string,
  role: 'family' | 'caregiver',
  perms: {
    view?: boolean;
    view_health?: boolean;
    complete_tasks?: boolean;
    edit_records?: boolean;
  },
) {
  const user = await createUser(uniqueEmail(role));
  // Extra members need the Family plan (Phase 5 enforces the member limit in the database).
  await db()`update public.subscriptions set plan_code = 'family' where household_id = ${householdId}`;
  const [m] = await db()<{ id: string }[]>`
    insert into public.household_members (household_id, user_id, role) values (${householdId}, ${user}, ${role}) returning id`;
  await db()`insert into public.pet_permissions (household_id, pet_id, member_id, can_view, can_view_health, can_complete_tasks, can_edit_records)
             values (${householdId}, ${petId}, ${m!.id}, ${perms.view ?? true}, ${perms.view_health ?? false},
                     ${perms.complete_tasks ?? false}, ${perms.edit_records ?? false})`;
  return user;
}

async function addPhone(user: string, suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 20)) {
  const r = await call(pushTokens.POST, {
    user,
    body: { token: `ExponentPushToken[${suffix}]`, platform: 'ios', deviceName: 'Test iPhone' },
  });
  expect(r.status).toBe(201);
  return { id: r.json.id as string, token: `ExponentPushToken[${suffix}]` };
}

async function createMed(user: string, petId: string, extra: Record<string, unknown> = {}) {
  const r = await call(medications.POST, {
    user,
    body: {
      petId,
      name: 'Apoquel 16 mg',
      dosageText: '½ tablet (8 mg) — crush into food',
      frequencyText: 'Every 12 hours, with food',
      startDate: '2026-03-07',
      schedule: {
        times: ['08:00', '20:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-03-07',
        leadMinutes: [0],
      },
      ...extra,
    },
  });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json;
}

async function calendarItems(
  user: string,
  from: string,
  to: string,
  extra: Record<string, string> = {},
) {
  const qs = new URLSearchParams({ from, to, status: 'all', ...extra });
  const handler = (req: Request, ctx?: { params?: Promise<Record<string, string>> }) =>
    calendar.GET(new Request(`http://localhost:3000/api/v1/calendar?${qs}`, req), ctx);
  const r = await call(handler, { user });
  expect(r.status, JSON.stringify(r.json)).toBe(200);
  return r.json.data as Array<{
    kind: string;
    id: string;
    start: string;
    localDate: string;
    localTime: string | null;
    status: string;
    title: string;
    reminderId: string | null;
    petId: string | null;
  }>;
}

async function get(
  handler: typeof timelineRoute.GET,
  user: string,
  path: string,
  params: Record<string, string> = {},
) {
  const wrapped = (req: Request, ctx?: { params?: Promise<Record<string, string>> }) =>
    handler(new Request(`http://localhost:3000${path}`, req), ctx);
  return call(wrapped, { user, params });
}

async function rawGet(
  handler: typeof timelineRoute.GET,
  user: string | null,
  path: string,
  params: Record<string, string> = {},
) {
  const headers: Record<string, string> = { 'x-forwarded-for': '10.0.0.9' };
  if (user) headers['x-test-user'] = user;
  return handler(new Request(`http://localhost:3000${path}`, { headers }), {
    params: Promise.resolve(params),
  });
}

const myNotifications = async (user: string) =>
  db()<
    {
      id: string;
      title: string;
      body: string;
      category: string;
      dedupe_key: string;
      occurrence_id: string | null;
      deep_link: string | null;
    }[]
  >`
    select id, title, body, category, dedupe_key, occurrence_id, deep_link from public.notifications where user_id = ${user} order by created_at`;

// ════════════════════════════ Medications ════════════════════════════
describe('Medications', () => {
  it('T-MED-01: dosage and frequency are stored exactly as written; required; nothing is converted', async () => {
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    expect(med.dosageText).toBe('½ tablet (8 mg) — crush into food');
    expect(med.frequencyText).toBe('Every 12 hours, with food');
    expect(med.provenance).toBe('owner_entered');
    const missing = await call(medications.POST, {
      user: h.owner,
      body: { petId: h.petId, name: 'X', dosageText: '', frequencyText: 'daily' },
    });
    expect(missing.status).toBe(422);
    expect(JSON.stringify(missing.json)).toMatch(/exactly as written/);
    const got = await get(medication.GET, h.owner, `/api/v1/medications/${med.id}`, { id: med.id });
    expect(got.json.dosageText).toBe(med.dosageText);
  });

  it('T-MED-02: several daily times create one reminder moment each, at local time', async () => {
    at('2026-03-07T05:00:00Z'); // 00:00 in New York
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    expect(med.schedule.times).toEqual(['08:00', '20:00']);
    const items = (
      await calendarItems(h.owner, '2026-03-07T05:00:00Z', '2026-03-09T05:00:00Z')
    ).filter((i) => i.kind === 'medication');
    expect(items.map((i) => `${i.localDate} ${i.localTime}`)).toEqual([
      '2026-03-07 08:00',
      '2026-03-07 20:00',
      '2026-03-08 08:00',
      '2026-03-08 20:00',
    ]);
    // 08:00 EST = 13:00 UTC before the change; 08:00 EDT = 12:00 UTC after it (Mar 8).
    expect(items[0]!.start).toBe('2026-03-07T13:00:00.000Z');
    expect(items[2]!.start).toBe('2026-03-08T12:00:00.000Z');
    const [{ count }] = await db()<{ count: number }[]>`
      select count(*)::int as count from public.reminder_occurrences o join public.medication_schedules s on s.reminder_id = o.reminder_id
       where s.medication_id = ${med.id}`;
    expect(count).toBeGreaterThanOrEqual(6); // materialized at least 3 days ahead
  });

  it('T-MED-03: logging a dose writes the dose log; logging it twice is refused; undo works', async () => {
    at('2026-03-07T13:05:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    const body = {
      reminderId: med.schedule.reminderId,
      scheduledFor: '2026-03-07T13:00:00.000Z',
      action: 'complete',
      note: 'Ate it all',
    };
    const r1 = await call(act.POST, { user: h.owner, body });
    expect(r1.status, JSON.stringify(r1.json)).toBe(200);
    expect(r1.json.status).toBe('completed');
    const r2 = await call(act.POST, { user: h.owner, body });
    expect(r2.status).toBe(409);
    const logs = await get(medLogs.GET, h.owner, `/api/v1/medications/${med.id}/logs`, {
      id: med.id,
    });
    expect(logs.json.data).toHaveLength(1);
    expect(logs.json.data[0]).toMatchObject({
      status: 'given',
      note: 'Ate it all',
      scheduledFor: '2026-03-07T13:00:00.000Z',
    });
    // A time that isn't in the schedule is rejected.
    const wrong = await call(act.POST, {
      user: h.owner,
      body: { ...body, scheduledFor: '2026-03-07T14:00:00.000Z' },
    });
    expect(wrong.status).toBe(404);
    // Undo.
    const undo = await call(act.POST, { user: h.owner, body: { ...body, action: 'reopen' } });
    expect(undo.json.status).toBe('notified');
    expect(
      (await get(medLogs.GET, h.owner, `/api/v1/medications/${med.id}/logs`, { id: med.id })).json
        .data,
    ).toHaveLength(0);
    // Manual log of an unscheduled dose, and deleting it.
    const manual = await call(medLogs.POST, {
      user: h.owner,
      params: { id: med.id },
      body: { status: 'given', administeredAt: '2026-03-07T10:00:00Z' },
    });
    expect(manual.status).toBe(201);
    const future = await call(medLogs.POST, {
      user: h.owner,
      params: { id: med.id },
      body: { status: 'given', administeredAt: '2026-03-09T10:00:00Z' },
    });
    expect(future.status).toBe(422);
    expect(
      (
        await call(medLog.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: manual.json.id },
        })
      ).status,
    ).toBe(200);
  });

  it('T-MED-04: the reminder status is separate from the dose log — unlogged doses are "Not logged", with one follow-up', async () => {
    at('2026-03-07T05:00:00Z');
    const h = await household();
    const fam = await addMember(h.householdId, h.petId, 'family', {
      view_health: true,
      complete_tasks: true,
    });
    await addPhone(h.owner);
    const med = await createMed(h.owner, h.petId);
    at('2026-03-07T13:00:30Z'); // 08:00:30 local
    await runNotificationCycle();
    const n1 = await myNotifications(h.owner);
    expect(n1).toHaveLength(1);
    expect(n1[0]!.title).toBe('Time for Apoquel 16 mg for Biscuit');
    expect(n1[0]!.deep_link).toBe(`/pets/${h.petId}/health/medications/${med.id}`);
    expect(await myNotifications(fam)).toHaveLength(1);
    expect(pushSent).toHaveLength(1);
    expect(pushSent[0]).toMatchObject({
      categoryId: 'dose',
      data: { reminderId: med.schedule.reminderId, scheduledFor: '2026-03-07T13:00:00.000Z' },
    });
    // The push was sent, but nobody logged the dose.
    at('2026-03-07T14:01:00Z');
    await runNotificationCycle();
    const [occ] = await db()<{ status: string }[]>`
      select status from public.reminder_occurrences where reminder_id = ${med.schedule.reminderId} and scheduled_for = '2026-03-07T13:00:00Z'`;
    expect(occ!.status).toBe('unanswered');
    const followups = (await myNotifications(h.owner)).filter((n) =>
      n.dedupe_key.endsWith(':unanswered'),
    );
    expect(followups).toHaveLength(1);
    expect(followups[0]!.title).toBe('Nobody has logged this dose yet');
    expect(followups[0]!.body).not.toMatch(/not given|missed/i);
    // No second follow-up.
    at('2026-03-07T14:30:00Z');
    await runNotificationCycle();
    expect(
      (await myNotifications(h.owner)).filter((n) => n.dedupe_key.endsWith(':unanswered')),
    ).toHaveLength(1);
    // Adherence shows "Not logged" (log null) with the push delivery status kept separately.
    const adh = await get(
      adherenceRoute.GET,
      h.owner,
      `/api/v1/medications/${med.id}/adherence?from=2026-03-07&to=2026-03-07`,
      { id: med.id },
    );
    expect(adh.status, JSON.stringify(adh.json)).toBe(200);
    const row = adh.json.data.find((r: { at: string }) => r.at === '2026-03-07T13:00:00.000Z');
    expect(row).toMatchObject({
      scheduled: true,
      reminder: 'unanswered',
      log: null,
      delivery: 'delivered',
    });
    // Logging later still works and replaces "Not logged".
    const late = await call(act.POST, {
      user: fam,
      body: {
        reminderId: med.schedule.reminderId,
        scheduledFor: '2026-03-07T13:00:00.000Z',
        action: 'complete',
      },
    });
    expect(late.json.status).toBe('completed');
  });

  it('T-MED-05: stopping a medication stops its reminders and keeps its history; restarting resumes', async () => {
    at('2026-03-07T12:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    await call(act.POST, {
      user: h.owner,
      body: {
        reminderId: med.schedule.reminderId,
        scheduledFor: '2026-03-07T13:00:00.000Z',
        action: 'complete',
      },
    }).catch(() => null);
    const stop = await call(medStatus.POST, {
      user: h.owner,
      params: { id: med.id },
      body: { status: 'discontinued', reason: 'Vet said to stop' },
    });
    expect(stop.status, JSON.stringify(stop.json)).toBe(200);
    expect(stop.json).toMatchObject({
      status: 'discontinued',
      discontinuedReason: 'Vet said to stop',
    });
    const [r] = await db()<
      { active: boolean }[]
    >`select active from public.reminders where id = ${med.schedule.reminderId}`;
    expect(r!.active).toBe(false);
    at('2026-03-08T12:00:30Z');
    await runNotificationCycle();
    expect(await myNotifications(h.owner)).toHaveLength(0);
    expect(
      (await calendarItems(h.owner, '2026-03-08T05:00:00Z', '2026-03-09T05:00:00Z')).filter(
        (i) => i.kind === 'medication',
      ),
    ).toHaveLength(0);
    expect(
      (await get(medLogs.GET, h.owner, `/api/v1/medications/${med.id}/logs`, { id: med.id })).json
        .data,
    ).toHaveLength(1);
    const list = await get(
      medications.GET,
      h.owner,
      `/api/v1/medications?petId=${h.petId}&status=discontinued`,
    );
    expect(list.json.data.map((m: { id: string }) => m.id)).toContain(med.id);
    const resume = await call(medStatus.POST, {
      user: h.owner,
      params: { id: med.id },
      body: { status: 'active' },
    });
    expect(resume.json.status).toBe('active');
    const [r2] = await db()<
      { active: boolean }[]
    >`select active from public.reminders where id = ${med.schedule.reminderId}`;
    expect(r2!.active).toBe(true);
  });

  it('T-MED-06: refills decrement what is left and schedule a "time to refill" reminder', async () => {
    at('2026-03-07T12:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId, {
      refillsRemaining: 2,
      refillQuantity: '30 tablets',
      refillDueOn: '2026-03-20',
      refillReminderDaysBefore: 3,
    });
    const [rem] = await db()<
      { start_date: string; title: string }[]
    >`select start_date::text, title from public.reminders where source_type = 'refill' and source_id = ${med.id}`;
    expect(rem).toMatchObject({
      start_date: '2026-03-17',
      title: 'Refill Apoquel 16 mg for Biscuit',
    });
    const r = await call(refills.POST, {
      user: h.owner,
      params: { id: med.id },
      body: { refilledOn: '2026-03-07', quantity: '30 tablets', nextRefillDueOn: '2026-04-06' },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ refillsRemaining: 1, refillDueOn: '2026-04-06' });
    const list = await get(refills.GET, h.owner, `/api/v1/medications/${med.id}/refills`, {
      id: med.id,
    });
    expect(list.json.data).toHaveLength(1);
    const [rem2] = await db()<
      { start_date: string }[]
    >`select start_date::text from public.reminders where source_type = 'refill' and source_id = ${med.id}`;
    expect(rem2!.start_date).toBe('2026-04-03');
  });

  it('T-MED-07: permissions — caregivers can log doses only with permission; without health access they see nothing', async () => {
    at('2026-03-07T13:05:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    const helper = await addMember(h.householdId, h.petId, 'caregiver', {
      view_health: true,
      complete_tasks: true,
    });
    const viewer = await addMember(h.householdId, h.petId, 'caregiver', { view_health: true });
    const outsider = await addMember(h.householdId, h.petId, 'caregiver', { view_health: false });
    const dose = {
      reminderId: med.schedule.reminderId,
      scheduledFor: '2026-03-07T13:00:00.000Z',
      action: 'complete',
    };
    expect((await call(act.POST, { user: viewer, body: dose })).status).toBe(403);
    expect((await call(act.POST, { user: helper, body: dose })).status).toBe(200);
    expect(
      (
        await call(medication.PATCH, {
          user: helper,
          method: 'PATCH',
          params: { id: med.id },
          body: { dosageText: '1 tablet' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await get(medication.GET, outsider, `/api/v1/medications/${med.id}`, { id: med.id })).status,
    ).toBe(404);
    expect(
      (await get(medications.GET, outsider, `/api/v1/medications?petId=${h.petId}`)).json.data,
    ).toHaveLength(0);
    expect((await call(act.POST, { user: outsider, body: dose })).status).toBe(404);
    const stranger = (await household()).owner;
    expect(
      (await get(medication.GET, stranger, `/api/v1/medications/${med.id}`, { id: med.id })).status,
    ).toBe(404);
    // Outsiders aren't sent this pet's health reminders.
    at('2026-03-07T05:00:00Z');
    const h2 = await household();
    const noHealth = await addMember(h2.householdId, h2.petId, 'caregiver', { view_health: false });
    await createMed(h2.owner, h2.petId);
    at('2026-03-07T13:00:30Z');
    await runNotificationCycle();
    expect(await myNotifications(h2.owner)).toHaveLength(1);
    expect(await myNotifications(noHealth)).toHaveLength(0);
  });

  it('T-MED-08: dose history exports as CSV in local time, says "Not logged", and neutralizes formulas', async () => {
    at('2026-03-07T05:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    at('2026-03-08T02:00:00Z'); // Mar 7, 21:00 local
    await call(act.POST, {
      user: h.owner,
      body: {
        reminderId: med.schedule.reminderId,
        scheduledFor: '2026-03-07T13:00:00.000Z',
        action: 'complete',
        note: '=HYPERLINK("x")',
      },
    });
    const res = await rawGet(
      adherenceRoute.GET,
      h.owner,
      `/api/v1/medications/${med.id}/adherence?from=2026-03-07&to=2026-03-07&format=csv`,
      { id: med.id },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/csv/);
    expect(res.headers.get('content-disposition')).toMatch(
      /apoquel-16-mg-dose-history-2026-03-07-to-2026-03-07\.csv/,
    );
    const text = await res.text();
    expect(text).toContain('"2026-03-07 08:00"');
    expect(text).toContain('"2026-03-07 20:00"');
    expect(text).toContain('"Given"');
    expect(text).toContain('"Not logged"');
    expect(text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(text).not.toMatch(/not given/i);
    const bad = await get(
      adherenceRoute.GET,
      h.owner,
      `/api/v1/medications/${med.id}/adherence?from=2026-03-08&to=2026-03-01`,
      { id: med.id },
    );
    expect(bad.status).toBe(422);
  });
});

// ════════════════════════════ Calendar & scheduling ════════════════════════════
describe('Calendar', () => {
  it('T-CAL-01: one calendar shows appointments, doses, preventive care and vaccination due dates', async () => {
    at('2026-11-02T14:00:00Z');
    const h = await household();
    await createMed(h.owner, h.petId, {
      startDate: '2026-11-01',
      schedule: {
        times: ['08:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-11-01',
        leadMinutes: [0],
      },
    });
    const appt = await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'vet',
        title: 'Annual exam',
        date: '2026-11-05',
        startTime: '14:30',
      },
    });
    expect(appt.status, JSON.stringify(appt.json)).toBe(201);
    const prev = await call(preventive.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        careType: 'heartworm',
        title: 'Heartworm chew',
        recurrence: { freq: 'monthly', interval: 1 },
        nextDueOn: '2026-11-04',
      },
    });
    expect(prev.status, JSON.stringify(prev.json)).toBe(201);
    const vac = await call(vaccinations.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        vaccineName: 'Rabies',
        administeredOn: '2025-11-06',
        nextDueOn: '2026-11-06',
      },
    });
    expect(vac.status, JSON.stringify(vac.json)).toBe(201);
    expect(vac.json.nextDueProvenance).toBe('owner_entered');
    const items = await calendarItems(h.owner, '2026-11-02T05:00:00Z', '2026-11-09T05:00:00Z');
    const kinds = new Set(items.map((i) => i.kind));
    expect([...kinds].sort()).toEqual(['appointment', 'medication', 'preventive', 'vaccination']);
    const a = items.find((i) => i.kind === 'appointment')!;
    expect(a).toMatchObject({
      localDate: '2026-11-05',
      localTime: '14:30',
      start: '2026-11-05T19:30:00.000Z',
    });
    // Filters: kind and status.
    const onlyAppt = await calendarItems(h.owner, '2026-11-02T05:00:00Z', '2026-11-09T05:00:00Z', {
      kinds: 'appointment',
    });
    expect(onlyAppt.every((i) => i.kind === 'appointment')).toBe(true);
    const done = await calendarItems(h.owner, '2026-11-02T05:00:00Z', '2026-11-09T05:00:00Z', {
      status: 'done',
    });
    expect(done).toHaveLength(0);
  });

  it('T-CAL-02: spring forward (America/New_York, Mar 8 2026) — 8:00 stays 8:00; 2:30 (does not exist) moves to 3:30', async () => {
    at('2026-03-06T05:00:00Z');
    const h = await household();
    const e = await call(events.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        title: 'Night walk',
        date: '2026-03-07',
        time: '02:30',
        recurrence: { freq: 'daily', interval: 1 },
      },
    });
    expect(e.status, JSON.stringify(e.json)).toBe(201);
    const items = (
      await calendarItems(h.owner, '2026-03-07T05:00:00Z', '2026-03-10T04:00:00Z')
    ).filter((i) => i.kind === 'event');
    expect(items.map((i) => i.start)).toEqual([
      '2026-03-07T07:30:00.000Z', // 02:30 EST
      '2026-03-08T07:30:00.000Z', // 02:30 doesn't exist → 03:30 EDT
      '2026-03-09T06:30:00.000Z', // 02:30 EDT
    ]);
    expect(new Set(items.map((i) => i.start)).size).toBe(3);
  });

  it('T-CAL-03: fall back (America/New_York, Nov 1 2026) — 1:30 happens once, 8:00 stays 8:00', async () => {
    at('2026-10-30T05:00:00Z');
    const h = await household();
    await call(events.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        title: 'Late meds check',
        date: '2026-10-31',
        time: '01:30',
        recurrence: { freq: 'daily', interval: 1 },
      },
    });
    await createMed(h.owner, h.petId, {
      startDate: '2026-10-31',
      schedule: {
        times: ['08:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-10-31',
        leadMinutes: [0],
      },
    });
    const items = await calendarItems(h.owner, '2026-10-31T04:00:00Z', '2026-11-03T05:00:00Z');
    const ev = items.filter((i) => i.kind === 'event').map((i) => i.start);
    expect(ev).toEqual([
      '2026-10-31T05:30:00.000Z',
      '2026-11-01T05:30:00.000Z',
      '2026-11-02T06:30:00.000Z',
    ]);
    const med = items
      .filter((i) => i.kind === 'medication')
      .map((i) => `${i.localDate} ${i.localTime} ${i.start}`);
    expect(med).toEqual([
      '2026-10-31 08:00 2026-10-31T12:00:00.000Z',
      '2026-11-01 08:00 2026-11-01T13:00:00.000Z',
      '2026-11-02 08:00 2026-11-02T13:00:00.000Z',
    ]);
    // The reminder engine fires exactly once for the ambiguous 1:30.
    at('2026-11-01T05:30:30Z');
    await runNotificationCycle();
    at('2026-11-01T06:30:30Z');
    await runNotificationCycle();
    const n = (await myNotifications(h.owner)).filter((x) => x.title.startsWith('Late meds check'));
    expect(n).toHaveLength(1);
  });

  async function weekly(h: { owner: string; petId: string }) {
    const r = await call(events.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        eventType: 'grooming',
        title: 'Brush teeth',
        date: '2026-11-02',
        time: '19:00',
        recurrence: { freq: 'weekly', interval: 1, byWeekday: [1] },
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json as { id: string };
  }
  const nov = (h: { owner: string }) =>
    calendarItems(h.owner, '2026-11-01T04:00:00Z', '2026-12-01T05:00:00Z');

  it('T-CAL-04: edit "this occurrence" changes only that one', async () => {
    at('2026-11-01T12:00:00Z');
    const h = await household();
    const ev = await weekly(h);
    const r = await call(event.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: ev.id },
      body: {
        scope: 'this',
        occurrence: '2026-11-10T00:00:00.000Z',
        time: '20:30',
        title: 'Brush teeth (late)',
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const items = (await nov(h)).filter((i) => i.kind === 'event');
    expect(items.map((i) => `${i.localDate} ${i.localTime} ${i.title}`)).toEqual([
      '2026-11-02 19:00 Brush teeth',
      '2026-11-09 20:30 Brush teeth (late)',
      '2026-11-16 19:00 Brush teeth',
      '2026-11-23 19:00 Brush teeth',
      '2026-11-30 19:00 Brush teeth',
    ]);
  });

  it('T-CAL-05: edit "this and following" splits the series', async () => {
    at('2026-11-01T12:00:00Z');
    const h = await household();
    const ev = await weekly(h);
    const r = await call(event.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: ev.id },
      body: { scope: 'following', occurrence: '2026-11-17T00:00:00.000Z', time: '07:15' },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const items = (await nov(h)).filter((i) => i.kind === 'event');
    expect(items.map((i) => `${i.localDate} ${i.localTime}`)).toEqual([
      '2026-11-02 19:00',
      '2026-11-09 19:00',
      '2026-11-16 07:15',
      '2026-11-23 07:15',
      '2026-11-30 07:15',
    ]);
  });

  it('T-CAL-06: edit "all" changes every occurrence; a wrong occurrence is rejected', async () => {
    at('2026-11-01T12:00:00Z');
    const h = await household();
    const ev = await weekly(h);
    const r = await call(event.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: ev.id },
      body: { scope: 'all', time: '18:00' },
    });
    expect(r.status).toBe(200);
    const items = (await nov(h)).filter((i) => i.kind === 'event');
    expect(items).toHaveLength(5);
    expect(items.every((i) => i.localTime === '18:00')).toBe(true);
    const bad = await call(event.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: ev.id },
      body: { scope: 'this', occurrence: '2026-11-11T00:00:00.000Z', title: 'x' },
    });
    expect(bad.status).toBe(422);
  });

  it('T-CAL-07: cancel one occurrence, then the rest of the series', async () => {
    at('2026-11-01T12:00:00Z');
    const h = await household();
    const ev = await weekly(h);
    await call(eventCancel.POST, {
      user: h.owner,
      params: { id: ev.id },
      body: { scope: 'this', occurrence: '2026-11-10T00:00:00.000Z' },
    });
    let items = (await nov(h)).filter((i) => i.kind === 'event');
    expect(items.map((i) => i.localDate)).toEqual([
      '2026-11-02',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);
    await call(eventCancel.POST, {
      user: h.owner,
      params: { id: ev.id },
      body: { scope: 'following', occurrence: '2026-11-24T00:00:00.000Z' },
    });
    items = (await nov(h)).filter((i) => i.kind === 'event');
    expect(items.map((i) => i.localDate)).toEqual(['2026-11-02', '2026-11-16']);
    expect(
      (await call(event.DELETE, { user: h.owner, method: 'DELETE', params: { id: ev.id } })).status,
    ).toBe(200);
    expect((await nov(h)).filter((i) => i.kind === 'event')).toHaveLength(0);
  });

  it('T-CAL-08: changing the household time zone keeps reminders at the same local time', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId, {
      startDate: '2026-11-01',
      schedule: {
        times: ['08:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-11-01',
        leadMinutes: [0],
      },
    });
    let items = (
      await calendarItems(h.owner, '2026-11-03T00:00:00Z', '2026-11-04T00:00:00Z')
    ).filter((i) => i.kind === 'medication');
    expect(items[0]!.start).toBe('2026-11-03T13:00:00.000Z');
    await db()`update public.households set timezone = 'America/Los_Angeles' where id = ${h.householdId}`;
    items = (await calendarItems(h.owner, '2026-11-03T00:00:00Z', '2026-11-04T08:00:00Z')).filter(
      (i) => i.kind === 'medication',
    );
    expect(items.map((i) => `${i.localTime} ${i.start}`)).toContain(
      '08:00 2026-11-03T16:00:00.000Z',
    );
    const [r] = await db()<
      { timezone: string }[]
    >`select timezone from public.reminders where id = ${med.schedule.reminderId}`;
    expect(r!.timezone).toBe('America/Los_Angeles');
    // Future occurrences were rebuilt for the new zone.
    await runNotificationCycle();
    const occ = await db()<{ scheduled_for: Date }[]>`
      select scheduled_for from public.reminder_occurrences where reminder_id = ${med.schedule.reminderId} and scheduled_for > '2026-11-03T00:00:00Z' order by 1 limit 1`;
    expect(new Date(occ[0]!.scheduled_for).toISOString()).toBe('2026-11-03T16:00:00.000Z');
  });

  it('T-CAL-09: range limits, pet filter, permissions and validation', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const other = await call(pets.POST, { user: h.owner, body: { name: 'Mochi', species: 'cat' } });
    await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'grooming',
        title: 'Bath',
        date: '2026-11-04',
        startTime: '10:00',
      },
    });
    await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: other.json.id,
        kind: 'vet',
        title: 'Shots',
        date: '2026-11-04',
        startTime: '11:00',
      },
    });
    const one = await calendarItems(h.owner, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z', {
      petId: h.petId,
    });
    expect(one.map((i) => i.title)).toEqual(['Bath']);
    const tooLong = await get(
      calendar.GET,
      h.owner,
      '/api/v1/calendar?from=2026-01-01T00:00:00Z&to=2026-06-01T00:00:00Z',
    );
    expect(tooLong.status).toBe(422);
    const helper = await addMember(h.householdId, h.petId, 'caregiver', { view: true });
    const seen = await calendarItems(helper, '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z');
    expect(seen.map((i) => i.title)).toEqual(['Bath']); // not Mochi's
    const badTime = await call(events.POST, {
      user: h.owner,
      body: { title: 'x', date: '2026-11-05', time: '25:00' },
    });
    expect(badTime.status).toBe(422);
    const helperEvent = await call(events.POST, {
      user: helper,
      body: { title: 'Household thing', date: '2026-11-05' },
    });
    expect(helperEvent.status).toBe(403);
  });
});

// ════════════════════════════ Notifications ════════════════════════════
describe('Notifications', () => {
  it('lead-time stages fire once each; re-running the scheduler never duplicates', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const phone = await addPhone(h.owner);
    const appt = await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'vet',
        title: 'Dental cleaning',
        date: '2026-11-04',
        startTime: '14:00',
        leadMinutes: [1440, 120],
      },
    });
    expect(appt.status).toBe(201);
    at('2026-11-03T19:00:30Z'); // 1 day before (14:00 EST = 19:00Z)
    await runNotificationCycle();
    await runNotificationCycle();
    let n = await myNotifications(h.owner);
    expect(n).toHaveLength(1);
    expect(n[0]!.title).toBe('Dental cleaning — Biscuit');
    expect(n[0]!.body).toMatch(/^Tomorrow at 2:00 PM/);
    at('2026-11-04T17:00:30Z'); // 2 hours before
    await runNotificationCycle();
    n = await myNotifications(h.owner);
    expect(n).toHaveLength(2);
    expect(n[1]!.body).toMatch(/^Today at 2:00 PM/);
    expect(new Set(n.map((x) => x.dedupe_key)).size).toBe(2);
    expect(pushSent.filter((m) => m.to === phone.token)).toHaveLength(2);
    // Cron route requires the secret.
    expect((await call(cron.POST, { body: {} })).status).toBe(404);
    const ok = await cron.POST(
      new Request('http://localhost:3000/api/internal/jobs', {
        method: 'POST',
        headers: { authorization: 'Bearer test-cron-secret' },
      }),
    );
    expect(ok.status).toBe(200);
    expect((await myNotifications(h.owner)).length).toBe(2);
  });

  it('quiet hours hold non-urgent push until morning; medication reminders still come through by default', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const phone = await addPhone(h.owner);
    const mine = () => pushSent.filter((m) => m.to === phone.token).map((m) => m.title);
    const p = await call(prefs.PATCH, {
      user: h.owner,
      method: 'PATCH',
      body: { quietHoursStart: '22:00', quietHoursEnd: '07:00' },
    });
    expect(p.status, JSON.stringify(p.json)).toBe(200);
    expect(p.json).toMatchObject({
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      quietHoursBypass: ['medication'],
    });
    await call(events.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Pack the vet bag', date: '2026-11-03', time: '23:00' },
    });
    await createMed(h.owner, h.petId, {
      startDate: '2026-11-02',
      schedule: {
        times: ['23:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-11-02',
        leadMinutes: [0],
      },
    });
    at('2026-11-04T04:00:30Z'); // 23:00:30 EST on Nov 3
    await runNotificationCycle();
    expect(mine()).toEqual(['Time for Apoquel 16 mg for Biscuit']);
    const [held] = await db()<{ status: string; send_after: Date }[]>`
      select d.status, d.send_after from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
       where n.user_id = ${h.owner} and n.title like 'Pack the vet bag%'`;
    expect(held!.status).toBe('queued');
    expect(new Date(held!.send_after).toISOString()).toBe('2026-11-04T12:00:00.000Z'); // 07:00 EST
    // In-app notification is there immediately.
    expect(
      (await myNotifications(h.owner)).some((n) => n.title.startsWith('Pack the vet bag')),
    ).toBe(true);
    at('2026-11-04T12:00:30Z');
    await runNotificationCycle();
    expect(mine()).toContain('Pack the vet bag — Biscuit');
  });

  it('a reminder handled during quiet hours is not pushed later', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    await addPhone(h.owner);
    await call(prefs.PATCH, {
      user: h.owner,
      method: 'PATCH',
      body: { quietHoursStart: '21:00', quietHoursEnd: '07:00', quietHoursBypass: [] },
    });
    const med = await createMed(h.owner, h.petId, {
      startDate: '2026-11-02',
      schedule: {
        times: ['22:00'],
        recurrence: { freq: 'daily', interval: 1 },
        startsOn: '2026-11-02',
        leadMinutes: [0],
      },
    });
    at('2026-11-03T03:00:30Z'); // 22:00 EST Nov 2
    await runNotificationCycle();
    expect(pushSent).toHaveLength(0);
    await call(act.POST, {
      user: h.owner,
      body: {
        reminderId: med.schedule.reminderId,
        scheduledFor: '2026-11-03T03:00:00.000Z',
        action: 'complete',
      },
    });
    at('2026-11-03T12:00:30Z');
    await runNotificationCycle();
    expect(pushSent).toHaveLength(0);
    const [d] = await db()<{ status: string }[]>`
      select d.status from public.notification_deliveries d join public.notifications n on n.id = d.notification_id where n.user_id = ${h.owner}`;
    expect(d!.status).toBe('suppressed_quiet_hours');
  });

  it('push receipts: delivered is recorded; an uninstalled app switches its token off', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const good = await addPhone(h.owner, 'goodphone0123456789');
    const gone = await addPhone(h.owner, 'oldphone01234567890');
    await call(events.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Nail trim', date: '2026-11-02', time: '09:00' },
    });
    receiptBehavior = () => null;
    at('2026-11-02T14:00:30Z');
    await runNotificationCycle();
    expect(pushSent).toHaveLength(2);
    const tickets = await db()<{ provider_message_id: string; push_token_id: string }[]>`
      select d.provider_message_id, d.push_token_id from public.notification_deliveries d join public.notifications n on n.id = d.notification_id where n.user_id = ${h.owner}`;
    const goneTicket = tickets.find((t) => t.push_token_id === gone.id)!.provider_message_id;
    receiptBehavior = (id) =>
      id === goneTicket
        ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok' };
    at('2026-11-02T14:20:00Z');
    await runNotificationCycle();
    const rows = await db()<{ status: string; push_token_id: string }[]>`
      select d.status, d.push_token_id from public.notification_deliveries d join public.notifications n on n.id = d.notification_id where n.user_id = ${h.owner}`;
    expect(rows.find((r) => r.push_token_id === good.id)!.status).toBe('delivered');
    expect(rows.find((r) => r.push_token_id === gone.id)!.status).toBe('failed');
    const devices = await get(pushTokens.GET, h.owner, '/api/v1/push-tokens');
    expect(devices.json.data.find((d: { id: string }) => d.id === gone.id).active).toBe(false);
    // A send-time error also switches the token off.
    pushBehavior = () => ({
      status: 'error',
      message: 'gone',
      details: { error: 'DeviceNotRegistered' },
    });
    await call(events.POST, {
      user: h.owner,
      body: { petId: h.petId, title: 'Ear drops', date: '2026-11-02', time: '10:00' },
    });
    at('2026-11-02T15:00:30Z');
    await runNotificationCycle();
    const [tok] = await db()<
      { invalidated_at: Date | null }[]
    >`select invalidated_at from public.push_tokens where id = ${good.id}`;
    expect(tok!.invalidated_at).not.toBeNull();
  });

  it('email goes through Resend only when switched on; preferences turn channels off', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    await addPhone(h.owner);
    const p = await call(prefs.PATCH, {
      user: h.owner,
      method: 'PATCH',
      body: { channels: { appointment: { push: false, email: true } } },
    });
    expect(p.json.channels.appointment).toEqual({ push: false, email: true });
    expect(p.json.emailConfigured).toBe(true);
    await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'vet',
        title: 'Recheck',
        date: '2026-11-02',
        startTime: '11:00',
        leadMinutes: [0],
      },
    });
    at('2026-11-02T16:00:30Z');
    await runNotificationCycle();
    expect(pushSent).toHaveLength(0);
    expect(emailsSent).toHaveLength(1);
    expect(emailsSent[0]!.subject).toBe('Recheck — Biscuit');
    expect(emailsSent[0]!.text).toContain('http://localhost:3000/calendar?date=2026-11-02');
    const statuses = await db()<{ channel: string; status: string }[]>`
      select d.channel::text, d.status::text from public.notification_deliveries d join public.notifications n on n.id = d.notification_id where n.user_id = ${h.owner} order by 1`;
    expect(statuses).toEqual([
      { channel: 'email', status: 'sent' },
      { channel: 'push', status: 'suppressed_pref' },
    ]);
    // "Important account alerts" can't be fully switched off.
    const acct = await call(prefs.PATCH, {
      user: h.owner,
      method: 'PATCH',
      body: { channels: { account: { push: false, email: false } } },
    });
    expect(acct.json.channels.account.push).toBe(true);
    const badQuiet = await call(prefs.PATCH, {
      user: h.owner,
      method: 'PATCH',
      body: { quietHoursStart: '22:00' },
    });
    expect(badQuiet.status).toBe(422);
  });

  it('notification center: list, unread count, act from a notification, mark read, archive', async () => {
    at('2026-03-07T05:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    at('2026-03-07T13:00:30Z');
    await runNotificationCycle();
    const list = await get(notifications.GET, h.owner, '/api/v1/notifications');
    expect(list.status).toBe(200);
    expect(list.json.unread).toBe(1);
    const item = list.json.items[0];
    expect(item.occurrence).toMatchObject({
      reminderId: med.schedule.reminderId,
      scheduledFor: '2026-03-07T13:00:00.000Z',
      canComplete: true,
      sourceType: 'medication_schedule',
    });
    // Acting on the reminder clears its alert.
    await call(act.POST, {
      user: h.owner,
      body: {
        reminderId: item.occurrence.reminderId,
        scheduledFor: item.occurrence.scheduledFor,
        action: 'skip',
      },
    });
    expect((await get(notifUnread.GET, h.owner, '/api/v1/notifications/unread')).json.unread).toBe(
      0,
    );
    const unread = await call(notifMark.POST, {
      user: h.owner,
      body: { ids: [item.id], action: 'unread' },
    });
    expect(unread.json.updated).toBe(1);
    expect(
      (await call(notifMark.POST, { user: h.owner, body: { all: true, action: 'read' } })).json
        .updated,
    ).toBe(1);
    await call(notifMark.POST, { user: h.owner, body: { ids: [item.id], action: 'archive' } });
    expect(
      (await get(notifications.GET, h.owner, '/api/v1/notifications')).json.items,
    ).toHaveLength(0);
    expect(
      (await get(notifications.GET, h.owner, '/api/v1/notifications?filter=archived')).json.items,
    ).toHaveLength(1);
    // Someone else can't touch it.
    const other = (await household()).owner;
    expect(
      (await call(notifMark.POST, { user: other, body: { ids: [item.id], action: 'unarchive' } }))
        .json.updated,
    ).toBe(0);
    // Skipping is logged as "skipped" (a person's choice), never "missed".
    const logs = await get(medLogs.GET, h.owner, `/api/v1/medications/${med.id}/logs`, {
      id: med.id,
    });
    expect(logs.json.data[0].status).toBe('skipped');
  });

  it('snooze brings the reminder back later, once', async () => {
    at('2026-03-07T05:00:00Z');
    const h = await household();
    const med = await createMed(h.owner, h.petId);
    at('2026-03-07T13:00:30Z');
    await runNotificationCycle();
    await call(act.POST, {
      user: h.owner,
      body: {
        reminderId: med.schedule.reminderId,
        scheduledFor: '2026-03-07T13:00:00.000Z',
        action: 'snooze',
        snoozeMinutes: 15,
      },
    });
    at('2026-03-07T13:10:00Z');
    await runNotificationCycle();
    expect(await myNotifications(h.owner)).toHaveLength(1);
    at('2026-03-07T13:16:00Z');
    await runNotificationCycle();
    await runNotificationCycle();
    const n = await myNotifications(h.owner);
    expect(n).toHaveLength(2);
    expect(n[1]!.title).toBe('Reminder: Apoquel 16 mg for Biscuit');
    // While snoozed it isn't flagged as "Not logged" early.
    const [o] = await db()<
      { status: string }[]
    >`select status from public.reminder_occurrences where reminder_id = ${med.schedule.reminderId} and scheduled_for = '2026-03-07T13:00:00Z'`;
    expect(o!.status).toBe('notified');
  });

  it('no alerts for moments that had already passed when the schedule was created', async () => {
    at('2026-03-07T18:00:00Z'); // 13:00 local, after the 08:00 dose
    const h = await household();
    await createMed(h.owner, h.petId);
    await runNotificationCycle();
    expect(await myNotifications(h.owner)).toHaveLength(0);
    at('2026-03-08T01:00:30Z'); // 20:00:30 local
    await runNotificationCycle();
    expect((await myNotifications(h.owner)).map((n) => n.title)).toEqual([
      'Time for Apoquel 16 mg for Biscuit',
    ]);
  });

  it('push tokens: a phone moves to whoever signs in on it; bad tokens are refused', async () => {
    const a = await household();
    const b = await household();
    await addPhone(a.owner, 'sharedphone12345678');
    await addPhone(b.owner, 'sharedphone12345678');
    expect((await get(pushTokens.GET, a.owner, '/api/v1/push-tokens')).json.data).toHaveLength(0);
    expect((await get(pushTokens.GET, b.owner, '/api/v1/push-tokens')).json.data).toHaveLength(1);
    const bad = await call(pushTokens.POST, {
      user: a.owner,
      body: { token: 'not-a-token', platform: 'ios' },
    });
    expect(bad.status).toBe(422);
    const del = await call(pushTokens.DELETE, {
      user: b.owner,
      method: 'DELETE',
      body: { token: 'ExponentPushToken[sharedphone12345678]' },
    });
    expect(del.status).toBe(200);
    expect((await get(pushTokens.GET, b.owner, '/api/v1/push-tokens')).json.data).toHaveLength(0);
  });

  it('private calendar link: works with the secret, can be turned off, shows only what the person may see', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    await call(appointments.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        kind: 'vet',
        title: 'Booster, shot; "quick"',
        date: '2026-11-05',
        startTime: '09:15',
      },
    });
    const created = await call(feeds.POST, { user: h.owner, body: { householdId: h.householdId } });
    expect(created.status).toBe(201);
    const token = String(created.json.url).split('/').pop()!;
    expect(token.length).toBeGreaterThanOrEqual(40);
    const [stored] = await db()<
      { token_hash: string }[]
    >`select token_hash from public.calendar_feeds where id = ${created.json.id}`;
    expect(stored!.token_hash).not.toContain(token);
    const res = await rawGet(feed.GET, null, `/api/v1/calendar/feed/${token}`, { token });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/calendar/);
    const ics = await res.text();
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(ics).toContain('SUMMARY:Booster\\, shot\\; "quick" — Biscuit');
    expect(ics).toContain('DTSTART:20261105T141500Z');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect((await get(feeds.GET, h.owner, '/api/v1/calendar/feeds')).json.data).toHaveLength(1);
    expect(
      (
        await rawGet(feed.GET, null, `/api/v1/calendar/feed/${token.slice(0, -2)}xx`, {
          token: `${token.slice(0, -2)}xx`,
        })
      ).status,
    ).toBe(404);
    await call(feedRevoke.DELETE, {
      user: h.owner,
      method: 'DELETE',
      params: { id: created.json.id },
    });
    expect((await rawGet(feed.GET, null, `/api/v1/calendar/feed/${token}`, { token })).status).toBe(
      404,
    );
  });
});

// ════════════════════════════ Health records & timeline ════════════════════════════
describe('Health timeline', () => {
  it('records keep an edit history; the timeline filters, searches and exports', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household();
    const rec = await call(records.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        recordType: 'observation',
        occurredOn: '2026-10-30',
        title: 'Limping on left hind leg',
        description: 'After the park',
      },
    });
    expect(rec.status, JSON.stringify(rec.json)).toBe(201);
    expect(rec.json.provenance).toBe('owner_entered');
    const upd = await call(recordOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: rec.json.id },
      body: { title: 'Limping on left hind leg (better today)' },
    });
    expect(upd.status).toBe(200);
    const rev = await get(
      revisions.GET,
      h.owner,
      `/api/v1/health-records/${rec.json.id}/revisions`,
      { id: rec.json.id },
    );
    expect(rev.json.data.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(rev.json.data)).toContain('Limping on left hind leg');
    await call(vaccinations.POST, {
      user: h.owner,
      body: { petId: h.petId, vaccineName: 'Bordetella', administeredOn: '2026-10-01' },
    });
    await createMed(h.owner, h.petId, { startDate: '2026-09-01', schedule: null });
    const all = await get(timelineRoute.GET, h.owner, `/api/v1/timeline?petId=${h.petId}`);
    expect(all.status).toBe(200);
    const types = all.json.data.map((e: { recordType: string }) => e.recordType);
    expect(types).toEqual(expect.arrayContaining(['observation', 'vaccination', 'medication']));
    const search = await get(
      timelineRoute.GET,
      h.owner,
      `/api/v1/timeline?petId=${h.petId}&q=limping`,
    );
    expect(search.json.data).toHaveLength(1);
    const filtered = await get(
      timelineRoute.GET,
      h.owner,
      `/api/v1/timeline?petId=${h.petId}&types=vaccination`,
    );
    expect(filtered.json.data.map((e: { title: string }) => e.title)).toEqual(['Bordetella']);
    const csv = await rawGet(
      timelineRoute.GET,
      h.owner,
      `/api/v1/timeline?petId=${h.petId}&format=csv`,
    );
    expect(csv.headers.get('content-disposition')).toMatch(
      /biscuit-health-timeline-2026-11-02\.csv/,
    );
    expect(await csv.text()).toContain('"Entered by your household"');
    const pdf = await rawGet(
      timelineRoute.GET,
      h.owner,
      `/api/v1/timeline?petId=${h.petId}&format=pdf`,
    );
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(
      Buffer.from(await pdf.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    // Health access is required.
    const noHealth = await addMember(h.householdId, h.petId, 'caregiver', { view_health: false });
    expect(
      (await get(timelineRoute.GET, noHealth, `/api/v1/timeline?petId=${h.petId}`)).json.data,
    ).toHaveLength(0);
    expect(
      (
        await call(recordOne.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: rec.json.id },
        })
      ).status,
    ).toBe(200);
  });

  it('vaccination next due date: only from the owner or a confirmed document', async () => {
    const h = await household();
    const v = await call(vaccinations.POST, {
      user: h.owner,
      body: { petId: h.petId, vaccineName: 'Rabies', administeredOn: '2025-05-01' },
    });
    expect(v.json.nextDueOn).toBeNull(); // never computed for you
    const later = await call(vaccination.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: v.json.id },
      body: { nextDueOn: '2028-05-01' },
    });
    expect(later.json).toMatchObject({
      nextDueOn: '2028-05-01',
      nextDueProvenance: 'owner_entered',
    });
    const bad = await call(vaccinations.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        vaccineName: 'DHPP',
        administeredOn: '2025-05-01',
        nextDueOn: '2025-04-01',
      },
    });
    expect(bad.status).toBe(422);
  });

  it('"Ready to add": details confirmed from a document become medications, vaccinations and records', async () => {
    const h = await household();
    const [doc] = await db()<{ id: string }[]>`
      insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256, status, document_date, created_by)
      values (${h.householdId}, ${h.petId}, 'Visit summary', 'visit.pdf', 'application/pdf', 1000, ${`${h.householdId}/x.pdf`}, ${'a'.repeat(64)}, 'confirmed', '2026-10-20', ${h.owner})
      returning id`;
    const mk = (kind: string, data: Record<string, unknown>) =>
      db()<
        { id: string }[]
      >`insert into public.confirmed_items (household_id, pet_id, document_id, kind, status, data, created_by)
                             values (${h.householdId}, ${h.petId}, ${doc!.id}, ${kind}, 'awaiting_feature', ${db().json(data as never)}, ${h.owner}) returning id`;
    const [medItem] = await mk('medication', {
      name: { value: 'Carprofen' },
      strength: { value: '75 mg' },
      dosage: { value: '1 tablet' },
      frequency: { value: 'every 12 hours' },
      refills: { value: '2' },
    });
    const [vacItem] = await mk('vaccination', {
      name: { value: 'Rabies (3 yr)' },
      date_given: { value: '10/20/2026', normalized: '2026-10-20' },
      next_due_date: { value: '10/20/2029', normalized: '2029-10-20' },
    });
    const [labItem] = await mk('lab_result', {
      test: { value: 'ALT' },
      result: { value: '45 U/L' },
      reference_range: { value: '10-100' },
    });
    const list = await get(ready.GET, h.owner, `/api/v1/ready-to-add?petId=${h.petId}`);
    expect(list.status, JSON.stringify(list.json)).toBe(200);
    expect(list.json.data).toHaveLength(3);
    const medSuggestion = list.json.data.find(
      (i: { id: string }) => i.id === medItem!.id,
    ).suggestion;
    expect(medSuggestion).toMatchObject({
      name: 'Carprofen 75 mg',
      dosageText: '1 tablet',
      frequencyText: 'every 12 hours',
      refillsRemaining: 2,
    });

    const m = await call(readyOne.POST, {
      user: h.owner,
      params: { id: medItem!.id },
      body: { fields: {} },
    });
    expect(m.status, JSON.stringify(m.json)).toBe(201);
    const med = await get(medication.GET, h.owner, `/api/v1/medications/${m.json.id}`, {
      id: m.json.id,
    });
    expect(med.json).toMatchObject({
      provenance: 'document_confirmed',
      dosageText: '1 tablet',
      sourceDocumentId: doc!.id,
    });

    const v = await call(readyOne.POST, {
      user: h.owner,
      params: { id: vacItem!.id },
      body: { fields: {} },
    });
    const vac = await get(vaccination.GET, h.owner, `/api/v1/vaccinations/${v.json.id}`, {
      id: v.json.id,
    });
    expect(vac.json).toMatchObject({
      nextDueOn: '2029-10-20',
      nextDueProvenance: 'document_confirmed',
      provenance: 'document_confirmed',
    });

    expect(
      (
        await call(readyOne.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: labItem!.id },
        })
      ).status,
    ).toBe(200);
    expect(
      (await get(ready.GET, h.owner, `/api/v1/ready-to-add?petId=${h.petId}`)).json.data,
    ).toHaveLength(0);
    expect(
      (
        await call(readyOne.POST, {
          user: h.owner,
          params: { id: medItem!.id },
          body: { fields: {} },
        })
      ).status,
    ).toBe(404);
  });
});
