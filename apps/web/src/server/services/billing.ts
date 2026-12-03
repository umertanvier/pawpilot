import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import {
  AppError,
  ENTITLEMENTS,
  FREE_STATE,
  PLANS,
  STORE_LABEL,
  STORE_MANAGE_URL,
  stateFromEvent,
  stateFromSubscriber,
  subscriptionSummary,
  type BillingStore,
  type PlanCode,
  type RcSubscriber,
  type RcWebhookEvent,
  type SubStatus,
  type SubscriptionDto,
  type SubscriptionState,
  type UsageItem,
} from '@pawpilot/shared';
import type { AuthContext } from '../auth';
import { now } from '../clock';
import { withService, withUser, type Tx } from '../db';
import { env } from '../env';
import { notifyUser } from '../notify/engine';
import { audit } from './audit';

/**
 * Subscriptions (Phase 8). RevenueCat is the single record of who paid for what across the App
 * Store, Google Play and the website (Paddle). The server only ever *learns* about purchases —
 * from RevenueCat's webhook or by asking RevenueCat — and never takes a payment itself.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ───────────────────────────── RevenueCat ─────────────────────────────

/** Ask RevenueCat for a customer's current state (needs the secret API key). */
export async function fetchSubscriber(appUserId: string): Promise<RcSubscriber> {
  if (!env.revenuecatSecretKey)
    throw new AppError('UPSTREAM_UNAVAILABLE', 'Subscriptions aren’t switched on yet.');
  let res: Response;
  try {
    res = await fetch(`${env.revenuecatApiBase}/v1/subscribers/${encodeURIComponent(appUserId)}`, {
      headers: { authorization: `Bearer ${env.revenuecatSecretKey}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(
      'UPSTREAM_UNAVAILABLE',
      'We couldn’t reach the subscription service. Please try again.',
    );
  }
  if (!res.ok) {
    console.warn(`[billing] RevenueCat answered ${res.status}`);
    throw new AppError(
      'UPSTREAM_UNAVAILABLE',
      'We couldn’t check your subscription right now. Please try again.',
    );
  }
  return (await res.json()) as RcSubscriber;
}

type SubRow = {
  household_id: string;
  plan_code: PlanCode;
  status: SubStatus;
  store: BillingStore | null;
  store_product_id: string | null;
  billing_period: 'monthly' | 'annual' | null;
  current_period_start: Date | null;
  current_period_end: Date | null;
  trial_ends_at: Date | null;
  grace_period_ends_at: Date | null;
  cancel_at_period_end: boolean;
  billing_issue_at: Date | null;
  management_url: string | null;
  environment: 'production' | 'sandbox' | null;
  entitlement_ids: string[];
  original_transaction_id: string | null;
  last_synced_at: Date | null;
  last_webhook_event_id: string | null;
};

const isoOrNull = (d: Date | null) => (d ? new Date(d).toISOString() : null);

function rowToState(r: SubRow | undefined): SubscriptionState {
  if (!r) return FREE_STATE;
  return {
    plan: r.plan_code,
    status: r.status,
    store: r.store,
    productId: r.store_product_id,
    billingPeriod: r.billing_period,
    periodStart: isoOrNull(r.current_period_start),
    periodEnd: isoOrNull(r.current_period_end),
    trialEndsAt: isoOrNull(r.trial_ends_at),
    graceEndsAt: isoOrNull(r.grace_period_ends_at),
    cancelAtPeriodEnd: r.cancel_at_period_end,
    billingIssueAt: isoOrNull(r.billing_issue_at),
    managementUrl: r.management_url,
    environment: r.environment,
    entitlementIds: r.entitlement_ids ?? [],
    originalTransactionId: r.original_transaction_id,
  };
}

/** Write a state to the household's subscription and entitlements; logs plan changes. */
async function applyState(
  tx: Tx,
  householdId: string,
  s: SubscriptionState,
  source: { eventId: string | null; via: 'webhook' | 'sync' },
): Promise<{
  from: PlanCode;
  to: PlanCode;
  fromStatus: SubStatus | null;
  status: SubStatus;
  owner: string | null;
}> {
  const [prev] = await tx<
    SubRow[]
  >`select * from public.subscriptions where household_id = ${householdId} for update`;
  const from = prev ? prev.plan_code : 'free';
  const row = {
    household_id: householdId,
    plan_code: s.plan,
    status: s.plan === 'free' && s.status !== 'refunded' ? 'expired' : s.status,
    store: s.store,
    store_product_id: s.productId,
    billing_period: s.billingPeriod,
    revenuecat_app_user_id: householdId,
    original_transaction_id: s.originalTransactionId,
    current_period_start: s.periodStart,
    current_period_end: s.periodEnd,
    trial_ends_at: s.trialEndsAt,
    grace_period_ends_at: s.graceEndsAt,
    cancel_at_period_end: s.cancelAtPeriodEnd,
    billing_issue_at: s.billingIssueAt,
    management_url: s.managementUrl?.startsWith('https://') ? s.managementUrl : null,
    environment: s.environment,
    entitlement_ids: s.entitlementIds,
    last_synced_at: now(),
    ...(source.eventId ? { last_webhook_event_id: source.eventId } : {}),
  };
  // A Free household keeps status 'active' on the free plan row (the starting state).
  if (s.plan === 'free') row.status = 'active';
  const [sub] = await tx<{ id: string }[]>`
    insert into public.subscriptions ${tx(row)}
    on conflict (household_id) do update set ${tx(row, Object.keys(row).filter((k) => k !== 'household_id') as never)}
    returning id`;
  for (const ent of Object.values(ENTITLEMENTS)) {
    const active = s.entitlementIds.includes(ent);
    await tx`
      insert into public.subscription_entitlements (household_id, subscription_id, entitlement, active, expires_at, source_event_id)
      values (${householdId}, ${sub!.id}, ${ent}, ${active}, ${active ? s.periodEnd : null}, ${source.eventId})
      on conflict (subscription_id, entitlement) do update
        set active = excluded.active, expires_at = excluded.expires_at, source_event_id = excluded.source_event_id, updated_at = now()`;
  }
  if (from !== s.plan || (prev && prev.status !== row.status))
    await audit(tx, householdId, 'subscription.changed', 'subscription', sub!.id, null, {
      from_plan: from,
      to_plan: s.plan,
      status: row.status,
      store: s.store,
      via: source.via,
    });
  const [o] = await tx<
    { owner_id: string }[]
  >`select owner_id from public.households where id = ${householdId}`;
  return {
    from,
    to: s.plan,
    fromStatus: prev?.status ?? null,
    status: row.status as SubStatus,
    owner: o?.owner_id ?? null,
  };
}

/** Tell the owner about changes they need to know about (category "Subscription"). */
async function notifyChange(
  householdId: string,
  r: {
    from: PlanCode;
    to: PlanCode;
    fromStatus: SubStatus | null;
    status: SubStatus;
    owner: string | null;
  },
  s: SubscriptionState,
  eventId: string,
) {
  if (!r.owner || (r.fromStatus === r.status && r.from === r.to)) return;
  const day = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;
  let n: { title: string; body: string; urgent?: boolean } | null = null;
  if (r.status === 'in_grace_period' || r.status === 'in_billing_retry')
    n = {
      title: 'There’s a problem with your PawPilot payment',
      body: `${s.graceEndsAt ? `You keep ${PLANS[r.to].name} until ${day(s.graceEndsAt)}. ` : ''}Update your payment method${s.store ? ` in ${STORE_LABEL[s.store]}` : ''} to keep your plan.`,
      urgent: true,
    };
  else if (r.status === 'cancelled_active')
    n = {
      title: `Your ${PLANS[r.to].name} plan won’t renew`,
      body: `You keep it${s.periodEnd ? ` until ${day(s.periodEnd)}` : ''}. Nothing is deleted when it ends.`,
    };
  else if (r.from !== 'free' && r.to === 'free')
    n = {
      title: `Your ${PLANS[r.from].name} plan has ended`,
      body: 'Everything is kept. Plus features you used are now read-only, and you can upgrade again any time.',
    };
  else if (r.from === 'free' && r.to !== 'free')
    n = {
      title: `Welcome to PawPilot ${PLANS[r.to].name}`,
      body: 'Your plan works on every device and for everyone in your household.',
    };
  if (!n) return;
  await notifyUser(r.owner, {
    householdId,
    category: 'subscription',
    title: n.title,
    body: n.body,
    deepLink: '/settings/subscription',
    entityType: 'subscription',
    dedupeKey: `subscription:${eventId}`,
    urgent: n.urgent,
  }).catch((e) =>
    console.error('[billing] notification failed:', e instanceof Error ? e.message : 'unknown'),
  );
}

// ───────────────────────────── webhook ─────────────────────────────

/** Constant-time check of the Authorization header RevenueCat sends with every webhook. */
export function webhookAuthorized(header: string | null): boolean {
  const expected = env.revenuecatWebhookAuth;
  if (!expected || !header) return false;
  const a = Buffer.from(header.replace(/^Bearer\s+/i, ''));
  const b = Buffer.from(expected.replace(/^Bearer\s+/i, ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Which households an event is about (a TRANSFER moves a purchase between customers). */
function householdsOf(e: RcWebhookEvent): string[] {
  const ids =
    e.type === 'TRANSFER'
      ? [...(e.transferred_from ?? []), ...(e.transferred_to ?? [])]
      : [e.app_user_id, e.original_app_user_id, ...(e.aliases ?? [])];
  return [...new Set(ids.filter((x): x is string => Boolean(x && UUID.test(x))))];
}

export type WebhookOutcome = 'processed' | 'duplicate' | 'ignored';

/**
 * Handle one RevenueCat event. Each event id is processed once. When the secret key is set the
 * server asks RevenueCat for the customer's full current state (safe against events arriving out
 * of order); otherwise it follows the event itself.
 */
export async function handleRevenueCatEvent(e: RcWebhookEvent): Promise<WebhookOutcome> {
  if (!e?.id || !e.type) throw new AppError('VALIDATION_FAILED', 'Not a RevenueCat event.');
  const [rec] = await withService(
    (tx) => tx<{ id: string }[]>`
      insert into public.billing_events (provider, event_id, event_type, payload)
      values ('revenuecat', ${e.id}, ${e.type}, ${tx.json(redact(e) as never)})
      on conflict (provider, event_id) do nothing returning id`,
  );
  if (!rec) return 'duplicate';
  const finish = (error: string | null) =>
    withService(
      (tx) =>
        tx`update public.billing_events set processed_at = now(), error = ${error} where id = ${rec.id}`,
    );

  if (e.environment === 'SANDBOX' && !env.revenuecatAllowSandbox) {
    await finish('ignored: sandbox event in production');
    return 'ignored';
  }
  const households = householdsOf(e);
  const known = households.length
    ? (
        await withService(
          (tx) =>
            tx<{ id: string }[]>`select id from public.households where id = any(${households})`,
        )
      ).map((h) => h.id)
    : [];
  if (!known.length) {
    await finish(e.type === 'TEST' ? 'ignored: test event' : 'ignored: no matching household');
    return 'ignored';
  }
  try {
    for (const h of known) {
      if (env.revenuecatSecretKey) {
        const rc = await fetchSubscriber(h);
        const state = stateFromSubscriber(rc, now());
        const r = await withService((tx) =>
          applyState(tx, h, state, { eventId: e.id, via: 'webhook' }),
        );
        await notifyChange(h, r, state, `${e.id}:${h}`);
      } else {
        const done = await withService(async (tx) => {
          const [prev] = await tx<
            SubRow[]
          >`select * from public.subscriptions where household_id = ${h}`;
          // An event older than the last one applied is skipped (events can arrive out of order).
          if (
            prev?.last_synced_at &&
            e.event_timestamp_ms &&
            e.event_timestamp_ms < new Date(prev.last_synced_at).getTime() - 60_000 &&
            e.type !== 'TRANSFER'
          )
            return null;
          // A transfer takes the purchase from one household and gives it to another.
          const next =
            e.type === 'TRANSFER'
              ? (e.transferred_from ?? []).includes(h)
                ? FREE_STATE
                : stateFromEvent({ ...e, type: 'INITIAL_PURCHASE' }, rowToState(prev), now())
              : stateFromEvent(e, rowToState(prev), now());
          return { r: await applyState(tx, h, next, { eventId: e.id, via: 'webhook' }), next };
        });
        if (done) await notifyChange(h, done.r, done.next, `${e.id}:${h}`);
      }
    }
    await finish(null);
    return 'processed';
  } catch (err) {
    await finish(err instanceof Error ? err.message.slice(0, 300) : 'error');
    throw err;
  }
}

/** Keep the stored event free of anything personal beyond IDs. */
function redact(e: RcWebhookEvent) {
  const {
    id,
    type,
    app_user_id,
    product_id,
    new_product_id,
    entitlement_ids,
    period_type,
    store,
    environment,
    cancel_reason,
    event_timestamp_ms,
    expiration_at_ms,
    grace_period_expiration_at_ms,
    purchased_at_ms,
    transferred_from,
    transferred_to,
  } = e;
  return {
    id,
    type,
    app_user_id,
    product_id,
    new_product_id,
    entitlement_ids,
    period_type,
    store,
    environment,
    cancel_reason,
    event_timestamp_ms,
    expiration_at_ms,
    grace_period_expiration_at_ms,
    purchased_at_ms,
    transferred_from,
    transferred_to,
  };
}

// ───────────────────────────── for the signed-in owner ─────────────────────────────

async function ownerHousehold(tx: Tx, ctx: AuthContext) {
  const [h] = await tx<{ id: string; name: string; role: string }[]>`
    select h.id, h.name, m.role::text as role from public.household_members m join public.households h on h.id = m.household_id
     where m.user_id = ${ctx.userId} and m.status = 'active' order by (m.role = 'owner') desc limit 1`;
  if (!h) throw new AppError('FORBIDDEN', 'Set up your household first.');
  return h;
}

/** After a purchase or "Restore purchases": ask RevenueCat and update the plan now. Owner only. */
export async function syncSubscription(ctx: AuthContext): Promise<SubscriptionDto> {
  const h = await withUser(ctx, (tx) => ownerHousehold(tx, ctx));
  if (h.role !== 'owner')
    throw new AppError('FORBIDDEN', 'Only the household owner manages the plan.');
  const rc = await fetchSubscriber(h.id);
  await withService((tx) =>
    applyState(tx, h.id, stateFromSubscriber(rc, now()), { eventId: null, via: 'sync' }),
  );
  return getSubscription(ctx);
}

const READ_ONLY_FEATURES: {
  feature: keyof (typeof PLANS)['free']['features'];
  table: string;
  label: string;
}[] = [
  { feature: 'expenses', table: 'expenses', label: 'Expenses' },
  { feature: 'expenses', table: 'cost_forecasts', label: 'Cost forecasts' },
  { feature: 'vetBillRescue', table: 'vet_estimates', label: 'Vet estimates and bills' },
  { feature: 'vetBillRescue', table: 'vet_cost_cases', label: 'Vet cost plans' },
  { feature: 'insurance', table: 'insurance_policies', label: 'Insurance policies' },
  { feature: 'claimPack', table: 'insurance_claims', label: 'Insurance claims' },
  { feature: 'vetVisitPrep', table: 'vet_visit_preps', label: 'Vet Visit Prep summaries' },
];

/** The plan, its status in plain words, where to manage it, usage against limits, and read-only data. */
export async function getSubscription(ctx: AuthContext): Promise<SubscriptionDto> {
  return withUser(ctx, async (tx) => {
    const h = await ownerHousehold(tx, ctx);
    const [plan] = await tx<{ plan: PlanCode }[]>`select public.pp_household_plan(${h.id}) as plan`;
    const def = PLANS[plan!.plan];
    const sub = await withService(
      async (s) =>
        (await s<SubRow[]>`select * from public.subscriptions where household_id = ${h.id}`)[0],
    );
    const state = rowToState(sub);
    const [u] = await tx<
      { pets: number; members: number; storage: string; ext: number; msg: number }[]
    >`
      select (select count(*)::int from public.pets where household_id = ${h.id} and archived_at is null) as pets,
             (select count(*)::int from public.household_members where household_id = ${h.id} and status = 'active' and role <> 'owner') as members,
             (select coalesce(sum(size_bytes), 0)::text from public.pet_documents where household_id = ${h.id}) as storage,
             coalesce((select used from public.usage_counters where household_id = ${h.id} and metric = 'ai_extractions'
                        and period_month = date_trunc('month', now() at time zone 'utc')::date), 0) as ext,
             coalesce((select used from public.usage_counters where household_id = ${h.id} and metric = 'ai_messages'
                        and period_month = date_trunc('month', now() at time zone 'utc')::date), 0) as msg`;
    const item = (
      key: UsageItem['key'],
      label: string,
      used: number,
      limit: number,
      unit: UsageItem['unit'] = 'count',
    ): UsageItem => ({
      key,
      label,
      used,
      limit,
      unit,
      over: used > limit,
    });
    const usage = [
      item('pets', 'Pets', u!.pets, def.limits.maxPets),
      item('members', 'Other household members', u!.members, def.limits.maxMembers),
      item('storage', 'Document storage', Number(u!.storage), def.limits.storageBytes, 'bytes'),
      item(
        'aiExtractions',
        'AI document reads this month',
        u!.ext,
        def.limits.aiExtractionsPerMonth,
      ),
      item('aiMessages', 'Assistant questions this month', u!.msg, def.limits.aiMessagesPerMonth),
    ];
    const readOnly: SubscriptionDto['readOnly'] = [];
    for (const r of READ_ONLY_FEATURES) {
      if (def.features[r.feature]) continue;
      const [c] = await tx.unsafe<{ n: number }[]>(
        `select count(*)::int as n from public."${r.table}" where household_id = $1`,
        [h.id],
      );
      if (c && c.n > 0) readOnly.push({ feature: r.feature, label: r.label, count: c.n });
    }
    const effective = plan!.plan;
    const fmt = (iso: string) =>
      new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const shown =
      effective === 'free'
        ? { ...state, plan: 'free' as PlanCode, status: 'expired' as SubStatus }
        : state;
    return {
      householdId: h.id,
      householdName: h.name,
      isOwner: h.role === 'owner',
      plan: effective,
      status: shown.status,
      summary: subscriptionSummary(shown, fmt),
      store: effective === 'free' ? null : state.store,
      storeLabel: effective !== 'free' && state.store ? STORE_LABEL[state.store] : null,
      productId: effective === 'free' ? null : state.productId,
      billingPeriod: effective === 'free' ? null : state.billingPeriod,
      periodEnd: effective === 'free' ? null : state.periodEnd,
      trialEndsAt: effective === 'free' ? null : state.trialEndsAt,
      graceEndsAt: effective === 'free' ? null : state.graceEndsAt,
      cancelAtPeriodEnd: effective !== 'free' && state.cancelAtPeriodEnd,
      billingIssue:
        effective !== 'free' &&
        (state.status === 'in_grace_period' || state.status === 'in_billing_retry'),
      manageUrl:
        effective === 'free' || !state.store
          ? null
          : (STORE_MANAGE_URL[state.store] ??
            (state.managementUrl?.startsWith('https://') ? state.managementUrl : null)),
      usage,
      readOnly,
      lastSyncedAt: isoOrNull(sub?.last_synced_at ?? null),
      billing: { web: Boolean(env.revenuecatWebApiKey), sync: Boolean(env.revenuecatSecretKey) },
    };
  });
}
