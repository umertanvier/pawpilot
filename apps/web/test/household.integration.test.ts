/**
 * Phase 5 integration tests: invitations (T-HH-01…03), roles & removal (T-HH-04/05), per-pet
 * permissions (T-HH-06), sitter window & Sitter Mode (T-HH-07), ownership transfer (T-HH-08),
 * care tasks with assignments, reminders → caregiver notifications and missed-task follow-ups,
 * photo proof, the responsibility matrix, handover reports with share links, the activity feed.
 * Email goes to a Resend stand-in; nothing leaves this machine.
 */
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as members from '@/app/api/v1/households/[id]/members/route';
import * as member from '@/app/api/v1/households/[id]/members/[mid]/route';
import * as memberPerms from '@/app/api/v1/households/[id]/members/[mid]/permissions/route';
import * as transfer from '@/app/api/v1/households/[id]/transfer-ownership/route';
import * as invitations from '@/app/api/v1/households/[id]/invitations/route';
import * as invitation from '@/app/api/v1/households/[id]/invitations/[iid]/route';
import * as preview from '@/app/api/v1/invitations/preview/route';
import * as accept from '@/app/api/v1/invitations/accept/route';
import * as decline from '@/app/api/v1/invitations/decline/route';
import * as mine from '@/app/api/v1/invitations/mine/route';
import * as matrix from '@/app/api/v1/households/[id]/matrix/route';
import * as activity from '@/app/api/v1/households/[id]/activity/route';
import * as sitterAccess from '@/app/api/v1/households/[id]/sitter-access/route';
import * as sitterOne from '@/app/api/v1/sitter-access/[id]/route';
import * as sitterInstr from '@/app/api/v1/sitter-access/[id]/instructions/route';
import * as sitterOverview from '@/app/api/v1/sitter/overview/route';
import * as tasks from '@/app/api/v1/care-tasks/route';
import * as task from '@/app/api/v1/care-tasks/[id]/route';
import * as completions from '@/app/api/v1/care-tasks/[id]/completions/route';
import * as completion from '@/app/api/v1/task-completions/[id]/route';
import * as completionPhoto from '@/app/api/v1/task-completions/[id]/photo/route';
import * as reports from '@/app/api/v1/handover-reports/route';
import * as report from '@/app/api/v1/handover-reports/[id]/route';
import * as reportContent from '@/app/api/v1/handover-reports/[id]/content/route';
import * as reportShare from '@/app/api/v1/handover-reports/[id]/share/route';
import * as shareLink from '@/app/api/v1/share-links/[id]/route';
import * as shareView from '@/app/api/v1/share/[token]/route';
import * as medications from '@/app/api/v1/medications/route';
import * as calendar from '@/app/api/v1/calendar/route';
import * as petOne from '@/app/api/v1/pets/[id]/route';
import * as cron from '@/app/api/internal/jobs/route';
import { setClockForTests } from '@/server/clock';
import { env } from '@/server/env';
import { runNotificationCycle } from '@/server/notify/engine';
import { markReauthenticated } from '@/server/services/account';
import { setFileStoreForTests, memoryFileStore } from '@/server/storage';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

const emailsSent: { to: string[]; subject: string; text: string }[] = [];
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
      const body = JSON.parse(String(init?.body ?? '[]'));
      if (url.endsWith('/send'))
        return Response.json({
          data: (body as unknown[]).map(() => ({ status: 'ok', id: crypto.randomUUID() })),
        });
      return Response.json({ data: {} });
    }
    if (url.startsWith('http://email.test/')) {
      const body = JSON.parse(String(init?.body ?? 'null'));
      emailsSent.push({ to: body.to, subject: body.subject, text: body.text });
      return Response.json({ id: `email-${emailsSent.length}` });
    }
    return realFetch(input, init);
  });
  setFileStoreForTests(memoryFileStore());
});
afterAll(() => {
  vi.unstubAllGlobals();
  Object.assign(mutableEnv, savedEnv);
  setClockForTests(null);
  setFileStoreForTests(null);
});
beforeEach(() => {
  installFakeAuth();
  emailsSent.length = 0;
});
afterEach(() => setClockForTests(null));

const at = (iso: string) => setClockForTests(new Date(iso));
const get = async (
  handler: (req: Request, ctx?: { params?: Promise<Record<string, string>> }) => Promise<Response>,
  user: string | null,
  path: string,
  params: Record<string, string> = {},
) => {
  const headers: Record<string, string> = { 'x-forwarded-for': '10.0.0.9' };
  if (user) headers['x-test-user'] = user;
  const res = await handler(new Request(`http://localhost:3000${path}`, { headers }), {
    params: Promise.resolve(params),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: json as any, headers: res.headers };
};

async function household(
  plan: 'free' | 'plus' | 'family' = 'family',
  timezone = 'America/New_York',
) {
  const owner = await createUser(uniqueEmail('owner'));
  const r = await call(households.POST, { user: owner, body: { name: 'Lakeside', timezone } });
  expect(r.status).toBe(201);
  const householdId = r.json.id as string;
  await db()`update public.subscriptions set plan_code = ${plan}, current_period_end = now() + interval '30 days' where household_id = ${householdId}`;
  const p = await call(pets.POST, { user: owner, body: { name: 'Biscuit', species: 'dog' } });
  const petId = p.json.id as string;
  return { owner, householdId, petId };
}

async function inviteAndAccept(
  h: { owner: string; householdId: string },
  role: 'family' | 'caregiver' | 'sitter',
  extra: Record<string, unknown> = {},
) {
  const email = uniqueEmail(role);
  const inv = await call(invitations.POST, {
    user: h.owner,
    params: { id: h.householdId },
    body: { email, role, ...extra },
  });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  const user = await createUser(email);
  const token = String(inv.json.link).split('/invite/')[1]!;
  const acc = await call(accept.POST, { user, body: { token } });
  expect(acc.status, JSON.stringify(acc.json)).toBe(200);
  const list = await get(members.GET, h.owner, '/x', { id: h.householdId });
  const m = list.json.data.find((x: { userId: string }) => x.userId === user);
  return { user, email, memberId: m.id as string, invitation: inv.json };
}

const myNotifications = (user: string) =>
  db()<
    { title: string; category: string; dedupe_key: string }[]
  >`select title, category, dedupe_key from public.notifications where user_id = ${user} order by created_at`;

// ════════════════════════════ Invitations ════════════════════════════
describe('Invitations', () => {
  it('T-HH-01: the owner invites by email — link returned, email sent, plan limit respected', async () => {
    const free = await household('free');
    const blocked = await call(invitations.POST, {
      user: free.owner,
      params: { id: free.householdId },
      body: { email: uniqueEmail('x'), role: 'family' },
    });
    expect(blocked.status).toBe(402);
    expect(blocked.json.error.message).toMatch(/plan allows 1 household member/);

    const h = await household('family');
    const email = uniqueEmail('fam');
    const r = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { email, role: 'family', message: 'Help with Biscuit while I travel' },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.link).toMatch(/^http:\/\/localhost:3000\/invite\/[A-Za-z0-9_-]{40,}$/);
    expect(r.json.emailSent).toBe(true);
    expect(emailsSent).toHaveLength(1);
    expect(emailsSent[0]!.to).toEqual([email]);
    expect(emailsSent[0]!.text).toContain(r.json.link);
    expect(emailsSent[0]!.subject).toMatch(/invited you to help care for pets in Lakeside/);
    // Stored hashed only.
    const [row] = await db()<
      { token_hash: string; status: string }[]
    >`select token_hash, status from public.household_invitations where id = ${r.json.id}`;
    expect(row!.token_hash).not.toContain(r.json.link.split('/invite/')[1]);
    expect(row!.status).toBe('pending');
    // Preview works signed out and shows nothing sensitive.
    const token = r.json.link.split('/invite/')[1];
    const pv = await get(preview.GET, null, `/api/v1/invitations/preview?token=${token}`);
    expect(pv.status).toBe(200);
    expect(pv.json).toMatchObject({
      householdName: 'Lakeside',
      role: 'family',
      petNames: ['Biscuit'],
      message: 'Help with Biscuit while I travel',
      emailMatches: null,
      status: 'pending',
    });
    expect(JSON.stringify(pv.json)).not.toContain(h.owner);
    // Duplicates and self-invites are refused.
    expect(
      (
        await call(invitations.POST, {
          user: h.owner,
          params: { id: h.householdId },
          body: { email, role: 'caregiver' },
        })
      ).status,
    ).toBe(409);
    const [me] = await db()<
      { email: string }[]
    >`select email from auth.users where id = ${h.owner}`;
    expect(
      (
        await call(invitations.POST, {
          user: h.owner,
          params: { id: h.householdId },
          body: { email: me!.email, role: 'caregiver' },
        })
      ).status,
    ).toBe(422);
    // Non-owners can't invite by default; strangers get nothing.
    const stranger = (await household('family')).owner;
    expect(
      (
        await call(invitations.POST, {
          user: stranger,
          params: { id: h.householdId },
          body: { email: uniqueEmail('z'), role: 'family' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await get(invitations.GET, stranger, '/x', { id: h.householdId })).json.data,
    ).toHaveLength(0);
    expect(
      (await get(invitations.GET, h.owner, '/x', { id: h.householdId })).json.data,
    ).toHaveLength(1);
  });

  it('T-HH-02: accepting needs the invited email; permissions follow the role; the owner is told', async () => {
    const h = await household('family');
    const email = uniqueEmail('care');
    const inv = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: {
        email,
        role: 'caregiver',
        petScope: [{ petId: h.petId, permissions: { view_health: true, complete_tasks: true } }],
      },
    });
    const token = String(inv.json.link).split('/invite/')[1]!;
    const wrongPerson = await createUser(uniqueEmail('wrong'));
    const bad = await call(accept.POST, { user: wrongPerson, body: { token } });
    expect(bad.status).toBe(403);
    expect(bad.json.error.message).toContain(email);
    const user = await createUser(email);
    expect(
      (await get(preview.GET, user, `/api/v1/invitations/preview?token=${token}`)).json
        .emailMatches,
    ).toBe(true);
    expect((await get(mine.GET, user, '/x')).json.data).toHaveLength(1);
    const ok = await call(accept.POST, { user, body: { token } });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json).toMatchObject({ householdId: h.householdId, role: 'caregiver' });
    expect((await call(accept.POST, { user, body: { token } })).status).toBe(422); // used
    const list = await get(members.GET, h.owner, '/x', { id: h.householdId });
    const m = list.json.data.find((x: { userId: string }) => x.userId === user);
    expect(m).toMatchObject({
      role: 'caregiver',
      email,
      pets: [
        {
          petId: h.petId,
          permissions: expect.objectContaining({
            view: true,
            view_health: true,
            complete_tasks: true,
            edit_records: false,
            view_documents: false,
          }),
        },
      ],
    });
    // The caregiver sees members' names but not emails.
    const asCare = await get(members.GET, user, '/x', { id: h.householdId });
    expect(asCare.json.data.find((x: { userId: string }) => x.userId === h.owner).email).toBeNull();
    expect(
      asCare.json.data.find((x: { userId: string }) => x.userId === h.owner).name,
    ).toBeTruthy();
    expect((await myNotifications(h.owner)).map((n) => n.category)).toContain(
      'household_invitation',
    );
    expect((await get(mine.GET, user, '/x')).json.data).toHaveLength(0);
  });

  it('T-HH-03: revoke, resend (old link dies), decline, expiry', async () => {
    const h = await household('family');
    const email = uniqueEmail('rev');
    const inv = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { email, role: 'family' },
    });
    const token1 = String(inv.json.link).split('/invite/')[1]!;
    const re = await call(invitation.POST, {
      user: h.owner,
      params: { id: h.householdId, iid: inv.json.id },
    });
    expect(re.status, JSON.stringify(re.json)).toBe(200);
    const token2 = String(re.json.link).split('/invite/')[1]!;
    expect(token2).not.toBe(token1);
    expect(
      (await get(preview.GET, null, `/api/v1/invitations/preview?token=${token1}`)).status,
    ).toBe(404);
    expect(
      (await get(preview.GET, null, `/api/v1/invitations/preview?token=${token2}`)).status,
    ).toBe(200);
    expect(emailsSent).toHaveLength(2);
    expect(
      (
        await call(invitation.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: h.householdId, iid: inv.json.id },
        })
      ).status,
    ).toBe(200);
    expect(
      (await get(preview.GET, null, `/api/v1/invitations/preview?token=${token2}`)).json.status,
    ).toBe('revoked');
    const user = await createUser(email);
    expect((await call(accept.POST, { user, body: { token: token2 } })).status).toBe(422);
    // Decline.
    const inv2 = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { email, role: 'family' },
    });
    expect(inv2.status).toBe(201);
    expect((await call(decline.POST, { user, body: { invitationId: inv2.json.id } })).status).toBe(
      200,
    );
    expect((await myNotifications(h.owner)).some((n) => n.title.includes('declined'))).toBe(true);
    // Expiry: 1-day invitation accepted 2 days later.
    at('2026-11-01T12:00:00Z');
    const inv3 = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { email, role: 'family', expiresInDays: 1 },
    });
    expect(inv3.status, JSON.stringify(inv3.json)).toBe(201);
    at('2026-11-03T12:00:00Z');
    const late = await call(accept.POST, {
      user,
      body: { token: String(inv3.json.link).split('/invite/')[1] },
    });
    expect(late.status).toBe(422);
    expect(late.json.error.message).toMatch(/expired/);
    expect(
      (await get(invitations.GET, h.owner, '/x', { id: h.householdId })).json.data[0].status,
    ).toBe('expired');
  });
});

// ════════════════════════════ Members & permissions ════════════════════════════
describe('Members', () => {
  it('T-HH-04: the owner changes a role; permissions reset to the role defaults', async () => {
    const h = await household('family');
    const fam = await inviteAndAccept(h, 'family');
    expect(
      (
        await call(member.PATCH, {
          user: fam.user,
          method: 'PATCH',
          params: { id: h.householdId, mid: fam.memberId },
          body: { role: 'caregiver' },
        })
      ).status,
    ).toBe(403);
    const r = await call(member.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: h.householdId, mid: fam.memberId },
      body: { role: 'caregiver' },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({
      role: 'caregiver',
      pets: [
        {
          permissions: expect.objectContaining({
            edit_records: false,
            view_documents: false,
            view_health: true,
          }),
        },
      ],
    });
    expect(
      (await get(petOne.GET, fam.user, '/x', { id: h.petId })).json.permissions.editRecords,
    ).toBe(false);
    const [a] = await db()<
      { count: number }[]
    >`select count(*)::int as count from public.audit_logs where action = 'member.role_changed' and household_id = ${h.householdId}`;
    expect(a!.count).toBe(1);
  });

  it('T-HH-05: removing a member ends their access at once; a member can leave', async () => {
    const h = await household('family');
    const care = await inviteAndAccept(h, 'caregiver');
    expect((await get(petOne.GET, care.user, '/x', { id: h.petId })).status).toBe(200);
    expect(
      (
        await call(member.DELETE, {
          user: care.user,
          method: 'DELETE',
          params: { id: h.householdId, mid: 'not-a-uuid' },
        })
      ).status,
    ).toBe(404);
    const stranger = (await household('family')).owner;
    expect(
      (
        await call(member.DELETE, {
          user: stranger,
          method: 'DELETE',
          params: { id: h.householdId, mid: care.memberId },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(member.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: h.householdId, mid: care.memberId },
        })
      ).status,
    ).toBe(200);
    expect((await get(petOne.GET, care.user, '/x', { id: h.petId })).status).toBe(404);
    expect((await myNotifications(care.user)).map((n) => n.title)).toContain(
      'Your access was removed',
    );
    // Leave.
    const fam = await inviteAndAccept(h, 'family');
    expect(
      (
        await call(member.DELETE, {
          user: fam.user,
          method: 'DELETE',
          params: { id: h.householdId, mid: fam.memberId },
        })
      ).status,
    ).toBe(200);
    expect((await get(members.GET, h.owner, '/x', { id: h.householdId })).json.data).toHaveLength(
      1,
    );
    // The owner cannot remove themselves.
    const ownerMember = (await get(members.GET, h.owner, '/x', { id: h.householdId })).json.data[0];
    expect(
      (
        await call(member.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: h.householdId, mid: ownerMember.id },
        })
      ).status,
    ).toBe(422);
  });

  it('T-HH-06: per-pet permissions — one pet visible, the other not; health hidden until allowed', async () => {
    const h = await household('family');
    const other = await call(pets.POST, { user: h.owner, body: { name: 'Mochi', species: 'cat' } });
    const care = await inviteAndAccept(h, 'caregiver', {
      petScope: [{ petId: h.petId, permissions: { view_health: false } }],
    });
    expect((await get(petOne.GET, care.user, '/x', { id: h.petId })).status).toBe(200);
    expect((await get(petOne.GET, care.user, '/x', { id: other.json.id })).status).toBe(404);
    await call(medications.POST, {
      user: h.owner,
      body: { petId: h.petId, name: 'Apoquel', dosageText: '1 tablet', frequencyText: 'daily' },
    });
    expect(
      (await get(medications.GET, care.user, `/api/v1/medications?petId=${h.petId}`)).json.data,
    ).toHaveLength(0);
    const put = await call(memberPerms.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: h.householdId, mid: care.memberId },
      body: {
        pets: [
          { petId: h.petId, permissions: { view: true, view_health: true, complete_tasks: true } },
          { petId: other.json.id, permissions: { view: true } },
        ],
      },
    });
    expect(put.status, JSON.stringify(put.json)).toBe(200);
    expect(
      (await get(medications.GET, care.user, `/api/v1/medications?petId=${h.petId}`)).json.data,
    ).toHaveLength(1);
    expect((await get(petOne.GET, care.user, '/x', { id: other.json.id })).status).toBe(200);
    // Caregivers can't change permissions (own or others').
    expect(
      (
        await call(memberPerms.PUT, {
          user: care.user,
          method: 'PUT',
          params: { id: h.householdId, mid: care.memberId },
          body: { pets: [{ petId: h.petId, permissions: { edit_records: true } }] },
        })
      ).status,
    ).toBe(403);
  });

  it('T-HH-08: ownership transfer needs a fresh password check; roles swap', async () => {
    const h = await household('family');
    const fam = await inviteAndAccept(h, 'family');
    const noReauth = await call(transfer.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { memberId: fam.memberId },
    });
    expect(noReauth.status).toBe(403);
    expect(noReauth.json.error.code).toBe('REAUTH_REQUIRED');
    const [u] = await db()<{ email: string }[]>`select email from auth.users where id = ${h.owner}`;
    await markReauthenticated({ userId: h.owner, email: u!.email, via: 'cookie' });
    const ok = await call(transfer.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { memberId: fam.memberId },
    });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    const list = (await get(members.GET, fam.user, '/x', { id: h.householdId })).json.data;
    expect(list.find((m: { userId: string }) => m.userId === fam.user).role).toBe('owner');
    expect(list.find((m: { userId: string }) => m.userId === h.owner).role).toBe('family');
    expect((await myNotifications(fam.user)).map((n) => n.title)).toContain(
      'You are now the household owner',
    );
    // The previous owner still sees the pet (full family access).
    expect(
      (await get(petOne.GET, h.owner, '/x', { id: h.petId })).json.permissions.editRecords,
    ).toBe(true);
  });
});

// ════════════════════════════ Sitter Mode ════════════════════════════
describe('Sitter Mode', () => {
  // The database checks sitter windows against its own clock, so these windows are set relative
  // to real time and moved by editing the rows — exactly what the passage of time would do.
  const hours = (n: number) => new Date(Date.now() + n * 3600_000).toISOString();
  const moveWindow = (id: string, startHours: number, endHours: number) =>
    db()`update public.sitter_access set starts_at = now() + ${startHours + ' hours'}::interval, expires_at = now() + ${endHours + ' hours'}::interval where id = ${id}`;
  const runJobs = () =>
    cron.POST(
      new Request('http://localhost:3000/api/internal/jobs', {
        method: 'POST',
        headers: { authorization: 'Bearer test-cron-secret' },
      }),
    );

  it('T-HH-07: access only inside the window; instructions and tasks; revoke ends it at once', async () => {
    const h = await household('family');
    const sit = await inviteAndAccept(h, 'sitter', {
      sitterStartsAt: hours(48),
      sitterExpiresAt: hours(120),
      visibleSections: { health: true, documents: false },
      message: 'Thanks for watching Biscuit!',
    });
    // Before: nothing.
    expect((await get(petOne.GET, sit.user, '/x', { id: h.petId })).status).toBe(404);
    expect((await get(sitterOverview.GET, sit.user, '/x')).json.data).toBeNull();
    // The owner writes instructions and a sitter task.
    const access = (await get(sitterAccess.GET, h.owner, '/x', { id: h.householdId })).json.data[0];
    expect(access).toMatchObject({
      state: 'upcoming',
      petIds: [h.petId],
      visibleSections: { health: true, documents: false },
    });
    const ins = await call(sitterInstr.PUT, {
      user: h.owner,
      method: 'PUT',
      params: { id: access.id },
      body: {
        feeding: 'One cup at 7am and 6pm',
        emergencyNotes: 'Call Dr. Lee at 555-0100',
        ownerContact: 'Text me: 555-0199',
      },
    });
    expect(ins.status, JSON.stringify(ins.json)).toBe(200);
    const today = new Date().toISOString().slice(0, 10);
    const t = await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'walking',
        title: 'Evening walk',
        startDate: today,
        time: '18:00',
        recurrence: { freq: 'daily', interval: 1 },
        assigneeMemberIds: [sit.memberId],
      },
    });
    expect(t.status, JSON.stringify(t.json)).toBe(201);
    // The owner also has a private family task the sitter must not see.
    await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: null,
        taskType: 'custom',
        title: 'Pay the pet insurance',
        startDate: today,
        time: null,
      },
    });
    // The window opens; the scheduler tells the owner.
    await moveWindow(access.id, -1, 71);
    await runJobs();
    expect(
      (await myNotifications(h.owner)).some((n) => n.dedupe_key === `sitter:${access.id}:started`),
    ).toBe(true);
    expect(
      (await get(sitterAccess.GET, h.owner, '/x', { id: h.householdId })).json.data[0].state,
    ).toBe('active');
    // During: the sitter sees the pet, the health details allowed, their task, the instructions.
    expect((await get(petOne.GET, sit.user, '/x', { id: h.petId })).status).toBe(200);
    const ov = await get(sitterOverview.GET, sit.user, '/x');
    expect(ov.status).toBe(200);
    expect(ov.json.data).toMatchObject({
      householdName: 'Lakeside',
      instructions: { feeding: 'One cup at 7am and 6pm' },
      owner: { contact: 'Text me: 555-0199' },
    });
    expect(ov.json.data.pets.map((p: { name: string }) => p.name)).toEqual(['Biscuit']);
    expect(ov.json.data.todayTasks.map((x: { title: string }) => x.title)).toEqual([
      'Evening walk',
    ]);
    const sitterTasks = (
      await get(tasks.GET, sit.user, `/api/v1/care-tasks?householdId=${h.householdId}`)
    ).json.data;
    expect(sitterTasks.map((x: { title: string }) => x.title)).toEqual(['Evening walk']);
    // The sitter marks the walk done; the owner sees who did it.
    const done = await call(completions.POST, {
      user: sit.user,
      params: { id: t.json.id },
      body: { note: 'Lovely walk' },
    });
    expect(done.status, JSON.stringify(done.json)).toBe(201);
    expect(
      (await get(task.GET, h.owner, '/x', { id: t.json.id })).json.recentCompletions[0],
    ).toMatchObject({ note: 'Lovely walk' });
    expect(
      (
        await call(sitterInstr.PUT, {
          user: sit.user,
          method: 'PUT',
          params: { id: access.id },
          body: { feeding: 'nope' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await get(members.GET, sit.user, '/x', { id: h.householdId })).json.data.find(
        (m: { isYou: boolean }) => !m.isYou,
      ).email,
    ).toBeNull();
    // Revoke: gone immediately.
    expect(
      (
        await call(sitterOne.DELETE, {
          user: sit.user,
          method: 'DELETE',
          params: { id: access.id },
        })
      ).status,
    ).toBe(403);
    expect(
      (await call(sitterOne.DELETE, { user: h.owner, method: 'DELETE', params: { id: access.id } }))
        .status,
    ).toBe(200);
    expect((await get(petOne.GET, sit.user, '/x', { id: h.petId })).status).toBe(404);
    expect((await get(sitterOverview.GET, sit.user, '/x')).json.data).toBeNull();
    expect(
      (await get(tasks.GET, sit.user, `/api/v1/care-tasks?householdId=${h.householdId}`)).json.data,
    ).toEqual([]);
    expect((await myNotifications(sit.user)).map((n) => n.title)).toContain(
      'Your sitter access has ended',
    );
    expect(
      (await get(sitterAccess.GET, h.owner, '/x', { id: h.householdId })).json.data[0].state,
    ).toBe('revoked');
    // A second window: open, then expired — the scheduler notes it ended.
    const w2 = await call(sitterAccess.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: {
        memberId: sit.memberId,
        startsAt: hours(24),
        expiresAt: hours(48),
        petIds: [h.petId],
        label: 'Weekend',
      },
    });
    expect(w2.status, JSON.stringify(w2.json)).toBe(201);
    await moveWindow(w2.json.id, -2, 2);
    expect((await get(petOne.GET, sit.user, '/x', { id: h.petId })).status).toBe(200);
    await moveWindow(w2.json.id, -4, -1);
    expect((await get(petOne.GET, sit.user, '/x', { id: h.petId })).status).toBe(404);
    await runJobs();
    expect(
      (await myNotifications(h.owner)).some((n) => n.dedupe_key === `sitter:${w2.json.id}:ended`),
    ).toBe(true);
    expect(
      (await get(sitterAccess.GET, h.owner, '/x', { id: h.householdId })).json.data.find(
        (a: { id: string }) => a.id === w2.json.id,
      ).state,
    ).toBe('ended');
    // Sitter Mode needs the Family plan.
    const plus = await household('plus');
    const inv = await call(invitations.POST, {
      user: plus.owner,
      params: { id: plus.householdId },
      body: {
        email: uniqueEmail('s'),
        role: 'sitter',
        sitterStartsAt: hours(24),
        sitterExpiresAt: hours(48),
      },
    });
    expect(inv.status).toBe(201); // the invitation itself is fine…
    const sitter2 = await createUser(inv.json.email);
    const acc = await call(accept.POST, {
      user: sitter2,
      body: { token: String(inv.json.link).split('/invite/')[1] },
    });
    expect(acc.status).toBe(402); // …but access can't be created on Plus
    expect(acc.json.error.message).toMatch(/Family plan/);
  });
});

// ════════════════════════════ Care tasks ════════════════════════════
describe('Care tasks', () => {
  it('assigned tasks remind the assignee, can be completed from the reminder, and one follow-up goes out if nobody does', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household('family');
    const care = await inviteAndAccept(h, 'caregiver');
    const fam = await inviteAndAccept(h, 'family');
    const t = await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'feeding',
        title: 'Breakfast',
        instructions: '1 cup kibble',
        startDate: '2026-11-03',
        time: '07:30',
        recurrence: { freq: 'daily', interval: 1 },
        assigneeMemberIds: [care.memberId],
      },
    });
    expect(t.status, JSON.stringify(t.json)).toBe(201);
    expect(t.json).toMatchObject({
      assignees: [{ memberId: care.memberId }],
      recurrenceText: expect.stringMatching(/Every day/),
      nextDue: '2026-11-03T12:30:00.000Z',
    });
    expect((await myNotifications(care.user)).map((n) => n.title)).toContain(
      'You were assigned: Breakfast for Biscuit',
    );
    expect(await myNotifications(fam.user)).toHaveLength(0);
    // Reminder goes to the assignee only.
    at('2026-11-03T12:30:30Z');
    await runNotificationCycle();
    expect((await myNotifications(care.user)).map((n) => n.title)).toContain(
      'Breakfast for Biscuit',
    );
    expect((await myNotifications(h.owner)).some((n) => n.title === 'Breakfast for Biscuit')).toBe(
      false,
    );
    // Shows on the calendar as a task; the caregiver completes it from there.
    const cal = await get(
      calendar.GET,
      care.user,
      `/api/v1/calendar?from=2026-11-03T00:00:00Z&to=2026-11-04T00:00:00Z&kinds=task`,
    );
    expect(cal.json.data).toHaveLength(1);
    expect(cal.json.data[0]).toMatchObject({ kind: 'task', title: 'Breakfast', canComplete: true });
    // Nobody marks it → "Not logged" and a follow-up to the assignee and the family.
    at('2026-11-03T13:31:00Z');
    await runNotificationCycle();
    const follow = (await myNotifications(care.user)).filter((n) => n.category === 'missed_task');
    expect(follow).toHaveLength(1);
    expect(follow[0]!.title).toBe('Nobody has marked this task done yet');
    expect(
      (await myNotifications(fam.user)).filter((n) => n.category === 'missed_task'),
    ).toHaveLength(1);
    expect(
      (await myNotifications(h.owner)).filter((n) => n.category === 'missed_task'),
    ).toHaveLength(1);
    // Complete late via the completions endpoint tied to that moment.
    const done = await call(completions.POST, {
      user: care.user,
      params: { id: t.json.id },
      body: { scheduledFor: '2026-11-03T12:30:00.000Z', note: 'All eaten' },
    });
    expect(done.status, JSON.stringify(done.json)).toBe(201);
    expect(done.json).toMatchObject({
      status: 'completed',
      scheduledFor: '2026-11-03T12:30:00.000Z',
    });
    expect(
      (
        await call(completions.POST, {
          user: care.user,
          params: { id: t.json.id },
          body: { scheduledFor: '2026-11-03T12:30:00.000Z' },
        })
      ).status,
    ).toBe(409);
    const detail = await get(task.GET, h.owner, '/x', { id: t.json.id });
    expect(detail.json.recentCompletions[0]).toMatchObject({
      status: 'completed',
      note: 'All eaten',
    });
    expect(detail.json.recentCompletions[0].completedBy).toBeTruthy();
    // Photo proof.
    const png = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#c08040' },
    })
      .png()
      .toBuffer();
    const up = await completionPhoto.PUT(
      new Request('http://localhost:3000/x', {
        method: 'PUT',
        headers: {
          'x-test-user': care.user,
          'x-forwarded-for': '10.0.0.1',
          origin: 'http://localhost:3000',
          'content-type': 'image/png',
        },
        body: png,
      }),
      { params: Promise.resolve({ id: done.json.id }) },
    );
    expect(up.status, await up.text().catch(() => '')).toBe(200);
    const photo = await completionPhoto.GET(
      new Request('http://localhost:3000/x', {
        headers: { 'x-test-user': h.owner, 'x-forwarded-for': '10.0.0.1' },
      }),
      { params: Promise.resolve({ id: done.json.id }) },
    );
    expect(photo.status).toBe(200);
    expect(photo.headers.get('content-type')).toBe('image/jpeg');
    expect(
      (await get(task.GET, h.owner, '/x', { id: t.json.id })).json.recentCompletions[0].hasPhoto,
    ).toBe(true);
    // Undo, reassign, deactivate.
    expect(
      (
        await call(completion.DELETE, {
          user: care.user,
          method: 'DELETE',
          params: { id: done.json.id },
        })
      ).status,
    ).toBe(200);
    const upd = await call(task.PATCH, {
      user: fam.user,
      method: 'PATCH',
      params: { id: t.json.id },
      body: { assigneeMemberIds: [fam.memberId], time: '08:00' },
    });
    expect(upd.status, JSON.stringify(upd.json)).toBe(200);
    expect(upd.json.assignees).toEqual([{ memberId: fam.memberId, name: expect.any(String) }]);
    expect(
      (
        await call(task.PATCH, {
          user: care.user,
          method: 'PATCH',
          params: { id: t.json.id },
          body: { title: 'x' },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(task.PATCH, {
          user: h.owner,
          method: 'PATCH',
          params: { id: t.json.id },
          body: { active: false },
        })
      ).json.active,
    ).toBe(false);
    at('2026-11-04T13:00:30Z');
    await runNotificationCycle();
    expect(
      (await myNotifications(fam.user)).filter((n) => n.title === 'Breakfast for Biscuit'),
    ).toHaveLength(0);
    // Assignments need the Family plan.
    const plus = await household('plus');
    await db()`update public.subscriptions set plan_code = 'family' where household_id = ${plus.householdId}`;
    const helper = await inviteAndAccept(plus, 'caregiver');
    await db()`update public.subscriptions set plan_code = 'plus' where household_id = ${plus.householdId}`;
    const gated = await call(tasks.POST, {
      user: plus.owner,
      body: {
        householdId: plus.householdId,
        petId: plus.petId,
        taskType: 'walking',
        title: 'Walk',
        startDate: '2026-11-05',
        assigneeMemberIds: [helper.memberId],
      },
    });
    expect(gated.status).toBe(402);
    const plain = await call(tasks.POST, {
      user: plus.owner,
      body: {
        householdId: plus.householdId,
        petId: plus.petId,
        taskType: 'walking',
        title: 'Walk',
        startDate: '2026-11-05',
      },
    });
    expect(plain.status).toBe(201);
  });

  it('responsibility matrix flags unassigned and overlapping responsibilities', async () => {
    at('2026-11-02T12:00:00Z');
    const h = await household('family');
    const a = await inviteAndAccept(h, 'caregiver');
    const b = await inviteAndAccept(h, 'family');
    await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'walking',
        title: 'Morning walk',
        startDate: '2026-11-03',
        time: '07:00',
        recurrence: { freq: 'daily', interval: 1 },
        assigneeMemberIds: [a.memberId, b.memberId],
      },
    });
    await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'grooming',
        title: 'Brush coat',
        startDate: '2026-11-03',
        time: '19:00',
        recurrence: { freq: 'weekly', interval: 1, byWeekday: [0] },
      },
    });
    await call(medications.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        name: 'Apoquel',
        dosageText: '1 tablet',
        frequencyText: 'daily',
        schedule: {
          times: ['08:00'],
          recurrence: { freq: 'daily', interval: 1 },
          startsOn: '2026-11-03',
        },
      },
    });
    const m = await get(matrix.GET, h.owner, '/x', { id: h.householdId });
    expect(m.status, JSON.stringify(m.json)).toBe(200);
    expect(m.json.members).toHaveLength(3);
    const walk = m.json.rows.find((r: { responsibility: string }) =>
      r.responsibility.includes('Morning walk'),
    );
    expect(walk).toMatchObject({ overlapping: true, unassigned: false });
    expect(walk.cells.filter((c: { count: number }) => c.count).length).toBe(2);
    const brush = m.json.rows.find((r: { responsibility: string }) =>
      r.responsibility.includes('Brush coat'),
    );
    expect(brush.unassigned).toBe(true);
    const med = m.json.rows.find((r: { kind: string }) => r.kind === 'medication');
    expect(med.cells.filter((c: { count: number }) => c.count).length).toBe(3); // everyone with health access may log it
    expect(m.json).toMatchObject({ unassignedCount: 1, overlapCount: 1 });
    // Caregivers can see the matrix too; strangers can't.
    expect((await get(matrix.GET, a.user, '/x', { id: h.householdId })).status).toBe(200);
    expect(
      (await get(matrix.GET, (await household()).owner, '/x', { id: h.householdId })).status,
    ).toBe(404);
  });
});

// ════════════════════════════ Handover & activity ════════════════════════════
describe('Handover report', () => {
  it('builds from live data, exports PDF, shares with an expiring passcode link, revokes', async () => {
    const h = await household('family');
    const care = await inviteAndAccept(h, 'caregiver');
    await call(medications.POST, {
      user: h.owner,
      body: {
        petId: h.petId,
        name: 'Apoquel 16 mg',
        dosageText: '½ tablet',
        frequencyText: 'twice daily',
      },
    });
    await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'feeding',
        title: 'Dinner',
        startDate: new Date().toISOString().slice(0, 10),
        time: '18:00',
        recurrence: { freq: 'daily', interval: 1 },
        assigneeMemberIds: [care.memberId],
      },
    });
    const r = await call(reports.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        title: 'Thanksgiving week',
        petIds: [h.petId],
        sections: {
          notes: { included: true, text: 'Spare key under the blue pot.' },
          vet: { included: false, text: null },
        },
        validFrom: '2026-11-25',
        validUntil: '2026-11-29',
      },
    });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(
      (
        await call(reports.POST, {
          user: care.user,
          body: { householdId: h.householdId, title: 'x', petIds: [h.petId] },
        })
      ).status,
    ).toBe(403);
    const content = await get(reportContent.GET, h.owner, '/x', { id: r.json.id });
    expect(content.status).toBe(200);
    const sec = (k: string) => content.json.sections.find((s: { key: string }) => s.key === k);
    expect(sec('vet')).toBeUndefined();
    expect(sec('medications').items[0]).toContain('½ tablet');
    expect(sec('feeding').items[0]).toContain('Dinner');
    expect(sec('responsibilities').items.some((s: string) => s.includes('Dinner'))).toBe(true);
    expect(sec('notes').text).toBe('Spare key under the blue pot.');
    const pdf = await get(reportContent.GET, h.owner, '/x?format=pdf', { id: r.json.id });
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    // Share with passcode, 3 days.
    const share = await call(reportShare.POST, {
      user: h.owner,
      params: { id: r.json.id },
      body: { expiresInDays: 3, passcode: 'biscuit', allowDownloads: true },
    });
    expect(share.status, JSON.stringify(share.json)).toBe(201);
    const token = String(share.json.url).split('/share/')[1]!;
    const view = (body: unknown, ip = '203.0.113.7') =>
      shareView.POST(
        new Request(`http://localhost:3000/api/v1/share/${token}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-forwarded-for': ip,
            'user-agent': 'Mozilla/5.0 Test',
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ token }) },
      );
    let res = await view({});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ state: 'passcode', wrong: false });
    res = await view({ passcode: 'wrong' });
    expect(await res.json()).toEqual({ state: 'passcode', wrong: true });
    res = await view({ passcode: 'biscuit' });
    const ok = await res.json();
    expect(ok.state).toBe('ok');
    expect(ok.content.title).toBe('Thanksgiving week');
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    // Later edits don't leak into the shared snapshot.
    await call(report.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: r.json.id },
      body: { sections: { notes: { included: true, text: 'CHANGED' } } },
    });
    expect(
      (await (await view({ passcode: 'biscuit' })).json()).content.sections.find(
        (s: { key: string }) => s.key === 'notes',
      ).text,
    ).toBe('Spare key under the blue pot.');
    const accesses = await db()<
      { outcome: string; ip_prefix: string }[]
    >`select outcome, ip_prefix from public.share_link_accesses where share_link_id = ${share.json.id} order by id`;
    expect(accesses.map((a) => a.outcome)).toEqual(['bad_passcode', 'ok', 'ok']);
    expect(accesses[0]!.ip_prefix).toBe('203.0.113.0');
    // Expired (the clock moves on): gone, and the owner sees it as expired.
    await db()`update public.share_links set created_at = now() - interval '4 days', expires_at = now() - interval '1 minute' where id = ${share.json.id}`;
    expect(await (await view({ passcode: 'biscuit' })).json()).toEqual({ state: 'gone' });
    await db()`update public.share_links set expires_at = now() + interval '1 day' where id = ${share.json.id}`;
    expect((await (await view({ passcode: 'biscuit' })).json()).state).toBe('ok');
    expect(
      (
        await call(shareLink.DELETE, {
          user: care.user,
          method: 'DELETE',
          params: { id: share.json.id },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await call(shareLink.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: share.json.id },
        })
      ).status,
    ).toBe(200);
    expect(await (await view({ passcode: 'biscuit' })).json()).toEqual({ state: 'gone' });
    expect(
      (await get(report.GET, h.owner, '/x', { id: r.json.id })).json.shareLinks[0].revokedAt,
    ).not.toBeNull();
    // A stranger sees nothing.
    expect((await get(report.GET, (await household()).owner, '/x', { id: r.json.id })).status).toBe(
      404,
    );
  });

  it('activity feed: members see what they may; filters work', async () => {
    const h = await household('family');
    const care = await inviteAndAccept(h, 'caregiver');
    await call(pets.POST, { user: h.owner, body: { name: 'Mochi', species: 'cat' } });
    const t = await call(tasks.POST, {
      user: h.owner,
      body: {
        householdId: h.householdId,
        petId: h.petId,
        taskType: 'feeding',
        title: 'Lunch',
        startDate: '2026-11-02',
        time: '12:00',
        assigneeMemberIds: [care.memberId],
      },
    });
    await call(completions.POST, {
      user: care.user,
      params: { id: t.json.id },
      body: { note: 'done' },
    });
    const feed = await get(activity.GET, h.owner, '/x', { id: h.householdId });
    expect(feed.status).toBe(200);
    const texts = feed.json.items.map((i: { text: string }) => i.text);
    expect(texts.some((x: string) => x.startsWith('completed a task for Biscuit'))).toBe(true);
    expect(texts.some((x: string) => x.startsWith('invited'))).toBe(true);
    expect(texts.some((x: string) => x.startsWith('joined the household'))).toBe(true);
    expect(texts.some((x: string) => x.includes('added Mochi'))).toBe(true);
    const asCare = await get(activity.GET, care.user, '/x', { id: h.householdId });
    const careTexts = asCare.json.items.map((i: { text: string }) => i.text);
    expect(careTexts.some((x: string) => x.includes('Mochi'))).toBe(false); // can't see that pet
    expect(careTexts.some((x: string) => x.startsWith('completed a task'))).toBe(true);
    const onlyTasks = await get(activity.GET, h.owner, `/x?action=task_completion.`, {
      id: h.householdId,
    });
    expect(
      onlyTasks.json.items.every((i: { action: string }) =>
        i.action.startsWith('task_completion.'),
      ),
    ).toBe(true);
    expect(
      (await get(activity.GET, (await household()).owner, '/x', { id: h.householdId })).status,
    ).toBe(404);
  });
});
