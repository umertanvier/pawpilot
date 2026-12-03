/**
 * API integration tests against a real local Postgres with all migrations and RLS.
 * Covers Phase 1 endpoints: account, households, support, error handling, CSRF, rate limits.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as me from '@/app/api/v1/me/route';
import * as privacy from '@/app/api/v1/me/privacy/route';
import * as onboarding from '@/app/api/v1/me/onboarding/route';
import * as deletion from '@/app/api/v1/me/deletion/route';
import * as households from '@/app/api/v1/households/route';
import * as household from '@/app/api/v1/households/[id]/route';
import * as support from '@/app/api/v1/support/requests/route';
import * as plans from '@/app/api/v1/plans/route';
import * as health from '@/app/api/v1/health/route';
import { mapDbError, withUser } from '@/server/db';
import { call, createUser, db, installFakeAuth, uniqueEmail } from './helpers';
import { env } from '@/server/env';

beforeAll(() => {
  db();
});
beforeEach(() => installFakeAuth());

async function userWithHousehold(name = 'Home') {
  const id = await createUser(uniqueEmail());
  const r = await call(households.POST, { user: id, body: { name, timezone: 'America/Chicago' } });
  expect(r.status).toBe(201);
  return { id, householdId: r.json.id as string };
}

describe('authentication', () => {
  it('rejects signed-out callers with a plain-English 401', async () => {
    const r = await call(me.GET);
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHENTICATED');
    expect(r.json.error.requestId).toMatch(/^req_/);
  });
});

describe('households', () => {
  it('requires a verified email', async () => {
    const id = await createUser(uniqueEmail('unverified'), false);
    const r = await call(households.POST, {
      user: id,
      body: { name: 'Home', timezone: 'America/Chicago' },
    });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('creates a household with the caller as owner on the Free plan', async () => {
    const { id, householdId } = await userWithHousehold('Garcia home');
    const r = await call(me.GET, { user: id });
    expect(r.status).toBe(200);
    expect(r.json.households).toEqual([
      {
        id: householdId,
        name: 'Garcia home',
        role: 'owner',
        plan: 'free',
        timezone: 'America/Chicago',
      },
    ]);
    expect(r.json.onboarding.account).toBe('done');
  });

  it('allows only one owned household per account', async () => {
    const { id } = await userWithHousehold();
    const r = await call(households.POST, {
      user: id,
      body: { name: 'Second', timezone: 'America/Chicago' },
    });
    expect(r.status).toBe(409);
  });

  it('validates input with field errors', async () => {
    const id = await createUser(uniqueEmail());
    const r = await call(households.POST, {
      user: id,
      body: { name: '', timezone: 'Nowhere/Land' },
    });
    expect(r.status).toBe(422);
    expect(Object.keys(r.json.error.fields).sort()).toEqual(['name', 'timezone']);
  });

  it('lets the owner rename, but another household gets 404 (no IDOR, no existence leak)', async () => {
    const a = await userWithHousehold('Alpha');
    const b = await userWithHousehold('Beta');
    const bad = await call(household.PATCH, {
      method: 'PATCH',
      user: b.id,
      params: { id: a.householdId },
      body: { name: 'Hijacked' },
    });
    expect(bad.status).toBe(404);
    const ok = await call(household.PATCH, {
      method: 'PATCH',
      user: a.id,
      params: { id: a.householdId },
      body: { name: 'Alpha Home' },
    });
    expect(ok.status).toBe(200);
    expect(ok.json.name).toBe('Alpha Home');
    const [row] = await db()`select name from public.households where id = ${a.householdId}`;
    expect(row!.name).toBe('Alpha Home');
    const garbage = await call(household.PATCH, {
      method: 'PATCH',
      user: a.id,
      params: { id: 'not-a-uuid' },
      body: { name: 'x' },
    });
    expect(garbage.status).toBe(404);
  });

  it('writes audit entries for changes', async () => {
    const a = await userWithHousehold();
    await call(household.PATCH, {
      method: 'PATCH',
      user: a.id,
      params: { id: a.householdId },
      body: { name: 'Renamed' },
    });
    const rows =
      await db()`select action, details from public.audit_logs where household_id = ${a.householdId} order by id`;
    expect(rows.map((r) => r.action)).toEqual(['household.created', 'household.updated']);
    expect(rows[1]!.details).toEqual({ changed_fields: ['name'] });
  });
});

describe('profile', () => {
  it('updates allowed fields and ignores attempts to change email', async () => {
    const { id } = await userWithHousehold();
    const r = await call(me.PATCH, {
      method: 'PATCH',
      user: id,
      body: {
        fullName: 'Maria Garcia',
        timezone: 'America/Los_Angeles',
        weightUnit: 'kg',
        zipCode: '60601',
        email: 'evil@example.com',
      },
    });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({
      fullName: 'Maria Garcia',
      timezone: 'America/Los_Angeles',
      weightUnit: 'kg',
      zipCode: '60601',
    });
    expect(r.json.email).not.toBe('evil@example.com');
  });

  it('rejects an invalid ZIP code', async () => {
    const { id } = await userWithHousehold();
    const r = await call(me.PATCH, { method: 'PATCH', user: id, body: { zipCode: '123' } });
    expect(r.status).toBe(422);
    expect(r.json.error.fields.zipCode).toMatch(/5-digit/);
  });

  it('records privacy choices and onboarding progress', async () => {
    const { id } = await userWithHousehold();
    const p = await call(privacy.PATCH, {
      method: 'PATCH',
      user: id,
      body: { aiProcessingConsent: true, marketingEmailOptIn: false },
    });
    expect(p.json.privacy).toEqual({
      aiProcessingConsent: true,
      marketingEmailOptIn: false,
      analyticsOptIn: false,
    });
    const o = await call(onboarding.PATCH, {
      method: 'PATCH',
      user: id,
      body: { step: 'how_it_works', status: 'done' },
    });
    expect(o.json.onboarding).toMatchObject({ account: 'done', how_it_works: 'done' });
  });
});

describe('account deletion', () => {
  it('requires recent re-authentication', async () => {
    const { id } = await userWithHousehold();
    const r = await call(deletion.POST, {
      user: id,
      bearer: true,
      body: { confirmText: 'DELETE' },
    });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('REAUTH_REQUIRED');
  });

  it('requires typing DELETE', async () => {
    const { id } = await userWithHousehold();
    const r = await call(deletion.POST, {
      user: id,
      bearer: true,
      body: { confirmText: 'delete' },
    });
    expect(r.status).toBe(422);
  });

  it('schedules deletion 7 days out, deactivates, and can be cancelled', async () => {
    const { id, householdId } = await userWithHousehold();
    await db()`update public.profiles set last_reauth_at = now() where id = ${id}`;
    const r = await call(deletion.POST, {
      user: id,
      bearer: true,
      body: { confirmText: 'DELETE' },
    });
    expect(r.status).toBe(200);
    const days = (new Date(r.json.scheduledPurgeAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
    const [p] = await db()`select deactivated_at from public.profiles where id = ${id}`;
    expect(p!.deactivated_at).not.toBeNull();
    const [h] =
      await db()`select deletion_scheduled_at from public.households where id = ${householdId}`;
    expect(h!.deletion_scheduled_at).not.toBeNull();
    const meRes = await call(me.GET, { user: id });
    expect(meRes.json.deletionScheduledAt).not.toBeNull();

    const c = await call(deletion.DELETE, { method: 'DELETE', user: id });
    expect(c.status).toBe(200);
    const [p2] = await db()`select deactivated_at from public.profiles where id = ${id}`;
    expect(p2!.deactivated_at).toBeNull();
    const again = await call(deletion.DELETE, { method: 'DELETE', user: id });
    expect(again.status).toBe(404);
  });

  it('expired re-authentication (over 10 minutes) is rejected', async () => {
    const { id } = await userWithHousehold();
    await db()`update public.profiles set last_reauth_at = now() - interval '11 minutes' where id = ${id}`;
    const r = await call(deletion.POST, {
      user: id,
      bearer: true,
      body: { confirmText: 'DELETE' },
    });
    expect(r.json.error.code).toBe('REAUTH_REQUIRED');
  });
});

describe('support requests', () => {
  it('accepts messages from signed-out visitors', async () => {
    const r = await call(support.POST, {
      ip: '10.9.9.1',
      body: {
        type: 'bug_report',
        email: 'visitor@example.com',
        subject: 'Upload issue',
        message: 'The page froze when I clicked save.',
      },
    });
    expect(r.status).toBe(201);
    const [row] =
      await db()`select type, user_id from public.support_requests where id = ${r.json.id}`;
    expect(row).toMatchObject({ type: 'bug_report', user_id: null });
  });

  it('rejects bots that fill the hidden field', async () => {
    const r = await call(support.POST, {
      ip: '10.9.9.2',
      body: {
        type: 'contact',
        email: 'b@example.com',
        subject: 'Hello',
        message: 'Buy cheap things now!!!',
        website: 'spam',
      },
    });
    expect(r.status).toBe(422);
  });

  it('rate-limits repeated messages from one address', async () => {
    const body = {
      type: 'contact',
      email: 'c@example.com',
      subject: 'Hello',
      message: 'A genuine question here.',
    };
    const statuses = [];
    for (let i = 0; i < 6; i++)
      statuses.push((await call(support.POST, { ip: '10.9.9.3', body })).status);
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });
});

describe('request safety', () => {
  it('blocks cookie-authenticated mutations from other websites (CSRF)', async () => {
    const { id } = await userWithHousehold();
    const r = await call(me.PATCH, {
      method: 'PATCH',
      user: id,
      origin: 'https://evil.example',
      body: { fullName: 'X' },
    });
    expect(r.status).toBe(403);
  });

  it('rejects malformed JSON and oversized bodies', async () => {
    const { id } = await userWithHousehold();
    const bad = await call(me.PATCH, { method: 'PATCH', user: id, raw: '{not json' });
    expect(bad.status).toBe(422);
    const big = await call(me.PATCH, {
      method: 'PATCH',
      user: id,
      raw: JSON.stringify({ fullName: 'x'.repeat(70_000) }),
    });
    expect(big.status).toBe(413);
  });

  it('maps the database pet limit to a PLAN_REQUIRED error', async () => {
    const { id, householdId } = await userWithHousehold();
    await withUser(
      { userId: id },
      (tx) =>
        tx`insert into public.pets (household_id, name, species, created_by) values (${householdId}, 'One', 'dog', ${id})`,
    );
    const err = await withUser(
      { userId: id },
      (tx) =>
        tx`insert into public.pets (household_id, name, species, created_by) values (${householdId}, 'Two', 'cat', ${id})`,
    ).catch((e) => e);
    const mapped = mapDbError(err);
    expect(mapped?.code).toBe('PLAN_REQUIRED');
    expect(mapped?.details).toEqual({ limit: 'maxPets' });
  });
});

describe('public endpoints', () => {
  it('lists plans', async () => {
    const r = await call(plans.GET);
    expect(r.json.data.map((p: { code: string }) => p.code)).toEqual(['free', 'plus', 'family']);
  });

  it('reports health without revealing secrets', async () => {
    const r = await call(health.GET);
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    expect(JSON.stringify(r.json)).not.toMatch(/key|secret|password/i);
    expect(['configured', 'not_configured']).toContain(r.json.jobs);
    // With a database connected (the test one has every migration), the schema reads as current.
    const e = env as unknown as Record<string, unknown>;
    const before = e.databaseUrl;
    e.databaseUrl = 'postgres://test-database';
    try {
      db();
      const c = await call(health.GET);
      expect(c.json.database).toBe('ok');
      expect(c.json.schema).toBe('ok');
    } finally {
      e.databaseUrl = before;
    }
  });
});
