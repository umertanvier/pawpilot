/**
 * Phase 8 integration tests: the RevenueCat webhook (authorization, idempotency, sandbox, unknown
 * customers, out-of-order events, transfers), the plan lifecycle (trial → active → cancelled →
 * billing problem with grace period → expired), "Restore purchases"/sync from RevenueCat, the plan
 * page data (usage, read-only data) and read-only behavior after a downgrade.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as households from '@/app/api/v1/households/route';
import * as pets from '@/app/api/v1/pets/route';
import * as expenses from '@/app/api/v1/expenses/route';
import * as expenseOne from '@/app/api/v1/expenses/[id]/route';
import * as subscription from '@/app/api/v1/subscription/route';
import * as sync from '@/app/api/v1/subscription/sync/route';
import * as webhook from '@/app/api/v1/webhooks/revenuecat/route';
import * as invitations from '@/app/api/v1/households/[id]/invitations/route';
import * as accept from '@/app/api/v1/invitations/accept/route';
import { setClockForTests } from '@/server/clock';
import { env } from '@/server/env';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';

const mutableEnv = env as unknown as Record<string, unknown>;
const saved = { ...mutableEnv };
const SECRET = 'whsec-test-0123456789';
const DAY = 86_400_000;

beforeAll(() => {
  db();
});
beforeEach(() => {
  installFakeAuth();
  mutableEnv.revenuecatWebhookAuth = SECRET;
  mutableEnv.revenuecatSecretKey = '';
  mutableEnv.revenuecatAllowSandbox = false;
  mutableEnv.revenuecatApiBase = 'http://revenuecat.test';
});
afterEach(() => {
  setClockForTests(null);
  vi.unstubAllGlobals();
});
afterAll(() => Object.assign(mutableEnv, saved));

async function household() {
  const owner = await createUser(uniqueEmail('billing'));
  const r = await call(households.POST, {
    user: owner,
    body: { name: 'Lakeside', timezone: 'America/New_York' },
  });
  expect(r.status).toBe(201);
  return { owner, householdId: r.json.id as string };
}

let seq = 0;
async function hook(event: Record<string, unknown>, auth = `Bearer ${SECRET}`) {
  const res = await webhook.POST(
    new Request('http://localhost:3000/api/v1/webhooks/revenuecat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: auth },
      body: JSON.stringify({ api_version: '1.0', event }),
    }),
  );
  return { status: res.status, json: await res.json() };
}
const ev = (householdId: string, type: string, extra: Record<string, unknown> = {}) => ({
  id: `evt-${Date.now()}-${++seq}`,
  type,
  app_user_id: householdId,
  product_id: 'pawpilot_plus_monthly',
  entitlement_ids: ['plus'],
  store: 'APP_STORE',
  environment: 'PRODUCTION',
  period_type: 'NORMAL',
  purchased_at_ms: Date.now(),
  expiration_at_ms: Date.now() + 30 * DAY,
  event_timestamp_ms: Date.now(),
  ...extra,
});
const plan = async (user: string) => (await call(subscription.GET, { user })).json;

describe('RevenueCat webhook', () => {
  it('is refused without the right secret, and unavailable until set up', async () => {
    const h = await household();
    expect(
      (await hook(ev(h.householdId, 'INITIAL_PURCHASE'), 'Bearer wrong-secret-0123456')).status,
    ).toBe(401);
    expect((await hook(ev(h.householdId, 'INITIAL_PURCHASE'), '')).status).toBe(401);
    const bad = await webhook.POST(
      new Request('http://x/api', {
        method: 'POST',
        headers: { authorization: `Bearer ${SECRET}` },
        body: 'nope',
      }),
    );
    expect(bad.status).toBe(400);
    mutableEnv.revenuecatWebhookAuth = '';
    expect((await hook(ev(h.householdId, 'INITIAL_PURCHASE'))).status).toBe(503);
    expect((await plan(h.owner)).plan).toBe('free');
  });

  it('follows a subscription from trial to expiry, once per event', async () => {
    const h = await household();
    const p = await call(pets.POST, { user: h.owner, body: { name: 'Biscuit', species: 'dog' } });
    expect(p.status).toBe(201);
    let s = await plan(h.owner);
    expect(s).toMatchObject({
      plan: 'free',
      isOwner: true,
      summary: 'You’re on the Free plan.',
      billing: { web: false, sync: false },
    });

    // Trial starts.
    const trial = ev(h.householdId, 'INITIAL_PURCHASE', {
      period_type: 'TRIAL',
      expiration_at_ms: Date.now() + 7 * DAY,
    });
    expect((await hook(trial)).json).toEqual({ ok: true, outcome: 'processed' });
    expect((await hook(trial)).json).toEqual({ ok: true, outcome: 'duplicate' });
    s = await plan(h.owner);
    expect(s).toMatchObject({
      plan: 'plus',
      status: 'trialing',
      store: 'app_store',
      storeLabel: 'the App Store',
      manageUrl: 'https://apps.apple.com/account/subscriptions',
    });
    expect(s.summary).toMatch(
      /^Free trial through the App Store until .+\. It renews automatically/,
    );

    // Paid, with Plus features: add an expense.
    await hook(ev(h.householdId, 'RENEWAL'));
    const pet = p.json.id as string;
    const cats = (
      await call((await import('@/app/api/v1/expense-categories/route')).GET, { user: h.owner })
    ).json.data as { id: string; slug: string }[];
    const ex = await call(expenses.POST, {
      user: h.owner,
      body: {
        petId: pet,
        amountCents: 2500,
        spentOn: '2026-12-01',
        categoryId: cats.find((c) => c.slug === 'food')!.id,
        description: 'Kibble',
      },
    });
    expect(ex.status, JSON.stringify(ex.json)).toBe(201);
    expect((await plan(h.owner)).status).toBe('active');

    // Cancelled: keeps Plus until the end of the period.
    await hook(ev(h.householdId, 'CANCELLATION', { cancel_reason: 'UNSUBSCRIBE' }));
    s = await plan(h.owner);
    expect(s).toMatchObject({ plan: 'plus', status: 'cancelled_active', cancelAtPeriodEnd: true });
    expect(s.summary).toMatch(/^Cancelled through the App Store\. You keep your plan until/);

    // A payment problem: grace period keeps the plan.
    await hook(
      ev(h.householdId, 'BILLING_ISSUE', {
        expiration_at_ms: Date.now() - DAY,
        grace_period_expiration_at_ms: Date.now() + 6 * DAY,
      }),
    );
    s = await plan(h.owner);
    expect(s).toMatchObject({ plan: 'plus', status: 'in_grace_period', billingIssue: true });
    expect(s.summary).toMatch(/problem with your payment/);
    // …and when the store gives up, RevenueCat sends the expiry.
    await hook(ev(h.householdId, 'EXPIRATION', { expiration_at_ms: Date.now() - DAY }));
    s = await plan(h.owner);
    expect(s).toMatchObject({ plan: 'free', billingIssue: false, manageUrl: null });
    expect(s.readOnly).toEqual([{ feature: 'expenses', label: 'Expenses', count: 1 }]);

    // Read-only: visible, not changeable, deletable.
    expect((await call(expenses.GET, { user: h.owner })).json.total).toBe(1);
    const edit = await call(expenseOne.PATCH, {
      user: h.owner,
      method: 'PATCH',
      params: { id: ex.json.id },
      body: { description: 'Changed' },
    });
    expect(edit.status).toBe(402);
    expect(edit.json.error.message + (edit.json.error.hint ?? '')).toMatch(/read-only/);
    expect(
      (
        await call(expenseOne.DELETE, {
          user: h.owner,
          method: 'DELETE',
          params: { id: ex.json.id },
        })
      ).status,
    ).toBe(200);

    // The owner was told about the changes that matter (category "Subscription").
    const notes = await db()<{ title: string; category: string; deep_link: string }[]>`
      select title, category::text, deep_link from public.notifications where user_id = ${h.owner} order by created_at, id`;
    expect(notes.map((x) => x.title)).toEqual([
      'Welcome to PawPilot Plus',
      'Your Plus plan won’t renew',
      'There’s a problem with your PawPilot payment',
      'Your Plus plan has ended',
    ]);
    expect(new Set(notes.map((x) => `${x.category} ${x.deep_link}`))).toEqual(
      new Set(['subscription /settings/subscription']),
    );

    // Every change is in the history.
    const logs = await db()<{ details: { from_plan: string; to_plan: string; status: string } }[]>`
      select details from public.audit_logs where household_id = ${h.householdId} and action = 'subscription.changed' order by id`;
    expect(
      logs.map((l) => `${l.details.from_plan}>${l.details.to_plan}:${l.details.status}`),
    ).toEqual([
      'free>plus:trialing',
      'plus>plus:active',
      'plus>plus:cancelled_active',
      'plus>plus:in_grace_period',
      'plus>free:active',
    ]);
  });

  it('ignores sandbox purchases in production, unknown customers, test events and stale events', async () => {
    const h = await household();
    expect(
      (await hook(ev(h.householdId, 'INITIAL_PURCHASE', { environment: 'SANDBOX' }))).json.outcome,
    ).toBe('ignored');
    expect((await plan(h.owner)).plan).toBe('free');
    mutableEnv.revenuecatAllowSandbox = true;
    expect(
      (await hook(ev(h.householdId, 'INITIAL_PURCHASE', { environment: 'SANDBOX' }))).json.outcome,
    ).toBe('processed');
    expect((await plan(h.owner)).plan).toBe('plus');
    expect(
      (await hook(ev('00000000-0000-4000-8000-000000000000', 'INITIAL_PURCHASE'))).json.outcome,
    ).toBe('ignored');
    expect((await hook(ev('$RCAnonymousID:abc', 'TEST'))).json.outcome).toBe('ignored');
    // An older event arriving late doesn't undo a newer one.
    await hook(ev(h.householdId, 'EXPIRATION', { event_timestamp_ms: Date.now() - 10 * DAY }));
    expect((await plan(h.owner)).plan).toBe('plus');
    const [e] = await db()<{ error: string | null; processed_at: Date | null }[]>`
      select error, processed_at from public.billing_events where payload->>'app_user_id' = '00000000-0000-4000-8000-000000000000' order by created_at desc limit 1`;
    expect(e).toMatchObject({ error: 'ignored: no matching household' });
    expect(e!.processed_at).not.toBeNull();
  });

  it('moves a purchase when RevenueCat transfers it to another household', async () => {
    const a = await household();
    const b = await household();
    await hook(
      ev(a.householdId, 'INITIAL_PURCHASE', {
        entitlement_ids: ['family'],
        product_id: 'pawpilot_family_annual',
        expiration_at_ms: Date.now() + 365 * DAY,
      }),
    );
    expect((await plan(a.owner)).plan).toBe('family');
    await hook({
      ...ev(b.householdId, 'TRANSFER', {
        entitlement_ids: ['family'],
        product_id: 'pawpilot_family_annual',
        expiration_at_ms: Date.now() + 365 * DAY,
      }),
      transferred_from: [a.householdId],
      transferred_to: [b.householdId],
    });
    expect((await plan(a.owner)).plan).toBe('free');
    expect((await plan(b.owner)).plan).toBe('family');
    expect((await plan(b.owner)).billingPeriod).toBe('annual');
  });
});

describe('Sync with RevenueCat ("Restore purchases")', () => {
  const subscriber = (
    product: string,
    ent: string,
    store: string,
    over: Record<string, unknown> = {},
  ) => ({
    request_date: new Date().toISOString(),
    subscriber: {
      management_url: 'https://checkout.paddle.test/portal/abc',
      entitlements: {
        [ent]: {
          expires_date: new Date(Date.now() + 30 * DAY).toISOString(),
          product_identifier: product,
        },
      },
      subscriptions: {
        [product]: {
          store,
          period_type: 'normal',
          purchase_date: new Date().toISOString(),
          expires_date: new Date(Date.now() + 30 * DAY).toISOString(),
          ...over,
        },
      },
    },
  });

  it('asks RevenueCat and updates the plan at once; owner only; needs the server key', async () => {
    const h = await household();
    expect((await call(sync.POST, { user: h.owner, body: {} })).status).toBe(503);
    mutableEnv.revenuecatSecretKey = 'sk_test_server_only';
    const seen: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        seen.push(`${url} ${(init.headers as Record<string, string>).authorization}`);
        return new Response(
          JSON.stringify(subscriber('pawpilot_family_monthly', 'family', 'paddle')),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }),
    );
    const r = await call(sync.POST, { user: h.owner, body: {} });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({
      plan: 'family',
      status: 'active',
      store: 'web_paddle',
      manageUrl: 'https://checkout.paddle.test/portal/abc',
      billing: { sync: true },
    });
    expect(seen).toEqual([
      `http://revenuecat.test/v1/subscribers/${h.householdId} Bearer sk_test_server_only`,
    ]);

    // Webhooks also re-check with RevenueCat when the key is set (order of events doesn't matter).
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify(
              subscriber('pawpilot_family_monthly', 'family', 'paddle', {
                unsubscribe_detected_at: new Date().toISOString(),
              }),
            ),
            { status: 200 },
          ),
      ),
    );
    await hook(ev(h.householdId, 'RENEWAL'));
    expect((await plan(h.owner)).status).toBe('cancelled_active');

    // RevenueCat down: a clear message, nothing changed.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('oops', { status: 500 })),
    );
    const down = await call(sync.POST, { user: h.owner, body: {} });
    expect(down.status).toBe(503);
    expect((await plan(h.owner)).plan).toBe('family');

    // A family member can see the plan but not sync it.
    vi.unstubAllGlobals();
    expect(
      (await call(pets.POST, { user: h.owner, body: { name: 'Biscuit', species: 'dog' } })).status,
    ).toBe(201);
    const email = uniqueEmail('member');
    const inv = await call(invitations.POST, {
      user: h.owner,
      params: { id: h.householdId },
      body: { email, role: 'family' },
    });
    expect(inv.status, JSON.stringify(inv.json)).toBe(201);
    const member = await createUser(email);
    expect(
      (
        await call(accept.POST, {
          user: member,
          body: { token: String(inv.json.link).split('/invite/')[1] },
        })
      ).status,
    ).toBe(200);
    const ms = await plan(member);
    expect(ms).toMatchObject({ plan: 'family', isOwner: false });
    expect((await call(sync.POST, { user: member, body: {} })).status).toBe(403);
  });

  it('shows usage against the plan’s limits, flagging what’s over after a downgrade', async () => {
    const h = await household();
    await hook(ev(h.householdId, 'INITIAL_PURCHASE'));
    for (const name of ['A', 'B', 'C'])
      expect(
        (await call(pets.POST, { user: h.owner, body: { name, species: 'cat' } })).status,
      ).toBe(201);
    let s = await plan(h.owner);
    expect(s.usage.find((u: { key: string }) => u.key === 'pets')).toMatchObject({
      used: 3,
      limit: 3,
      over: false,
    });
    await hook(ev(h.householdId, 'EXPIRATION', { expiration_at_ms: Date.now() - DAY }));
    s = await plan(h.owner);
    expect(s.usage.find((u: { key: string }) => u.key === 'pets')).toMatchObject({
      used: 3,
      limit: 1,
      over: true,
    });
    expect(s.usage.map((u: { key: string }) => u.key)).toEqual([
      'pets',
      'members',
      'storage',
      'aiExtractions',
      'aiMessages',
    ]);
    // Existing pets stay; adding another is refused with the plan message.
    expect(
      (await call(pets.POST, { user: h.owner, body: { name: 'D', species: 'cat' } })).status,
    ).toBe(402);
  });
});
