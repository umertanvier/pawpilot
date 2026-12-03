import type { PlanCode } from './plans';

/**
 * Subscriptions (Phase 8). App Store, Google Play and website (Paddle) purchases all go through
 * RevenueCat. Each household is one RevenueCat customer whose ID is the household's id; its
 * entitlements decide the plan. This file turns RevenueCat's view into PawPilot's.
 */

/** RevenueCat entitlement identifiers (set up in the RevenueCat dashboard with these names). */
export const ENTITLEMENTS = { plus: 'plus', family: 'family' } as const;

/** Suggested store product identifiers (docs/BILLING_SETUP.md uses these). */
export const PRODUCT_IDS = [
  'pawpilot_plus_monthly',
  'pawpilot_plus_annual',
  'pawpilot_family_monthly',
  'pawpilot_family_annual',
] as const;

export const SUB_STATUSES = [
  'active',
  'trialing',
  'in_grace_period',
  'in_billing_retry',
  'cancelled_active',
  'expired',
  'paused',
  'refunded',
] as const;
export type SubStatus = (typeof SUB_STATUSES)[number];
export type BillingStore = 'app_store' | 'play_store' | 'web_paddle' | 'web_stripe' | 'promotional';

export const STORE_LABEL: Record<BillingStore, string> = {
  app_store: 'the App Store',
  play_store: 'Google Play',
  web_paddle: 'the PawPilot website (Paddle)',
  web_stripe: 'the PawPilot website',
  promotional: 'a PawPilot promotion',
};

/** Where to manage a subscription bought in each store. */
export const STORE_MANAGE_URL: Partial<Record<BillingStore, string>> = {
  app_store: 'https://apps.apple.com/account/subscriptions',
  play_store: 'https://play.google.com/store/account/subscriptions',
};

/** The best plan among active entitlements. */
export function planFromEntitlements(active: readonly string[]): PlanCode {
  if (active.includes(ENTITLEMENTS.family)) return 'family';
  if (active.includes(ENTITLEMENTS.plus)) return 'plus';
  return 'free';
}

export function billingPeriodOf(productId: string | null | undefined): 'monthly' | 'annual' | null {
  if (!productId) return null;
  if (/annual|year|yearly|12m|p1y/i.test(productId)) return 'annual';
  if (/month|monthly|1m|p1m/i.test(productId)) return 'monthly';
  return null;
}

export function storeFromRevenueCat(store: string | null | undefined): BillingStore | null {
  switch ((store ?? '').toLowerCase()) {
    case 'app_store':
    case 'mac_app_store':
      return 'app_store';
    case 'play_store':
      return 'play_store';
    case 'paddle':
      return 'web_paddle';
    case 'stripe':
    case 'rc_billing':
      return 'web_stripe';
    case 'promotional':
      return 'promotional';
    default:
      return null;
  }
}

/** The part of RevenueCat's GET /v1/subscribers/{id} answer PawPilot reads. */
export interface RcSubscriber {
  subscriber: {
    management_url?: string | null;
    entitlements: Record<
      string,
      {
        expires_date: string | null;
        product_identifier: string;
        grace_period_expires_date?: string | null;
      }
    >;
    subscriptions: Record<
      string,
      {
        store: string;
        period_type?: string;
        purchase_date?: string;
        original_purchase_date?: string;
        expires_date: string | null;
        grace_period_expires_date?: string | null;
        unsubscribe_detected_at?: string | null;
        billing_issues_detected_at?: string | null;
        refunded_at?: string | null;
        is_sandbox?: boolean;
        store_transaction_id?: string;
        original_transaction_id?: string;
      }
    >;
  };
}

/** The household's subscription as PawPilot stores it. */
export interface SubscriptionState {
  plan: PlanCode;
  status: SubStatus;
  store: BillingStore | null;
  productId: string | null;
  billingPeriod: 'monthly' | 'annual' | null;
  periodStart: string | null;
  periodEnd: string | null;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  billingIssueAt: string | null;
  managementUrl: string | null;
  environment: 'production' | 'sandbox' | null;
  entitlementIds: string[];
  originalTransactionId: string | null;
}

export const FREE_STATE: SubscriptionState = {
  plan: 'free',
  status: 'expired',
  store: null,
  productId: null,
  billingPeriod: null,
  periodStart: null,
  periodEnd: null,
  trialEndsAt: null,
  graceEndsAt: null,
  cancelAtPeriodEnd: false,
  billingIssueAt: null,
  managementUrl: null,
  environment: null,
  entitlementIds: [],
  originalTransactionId: null,
};

const later = (iso: string | null | undefined, now: Date) =>
  iso == null || new Date(iso).getTime() > now.getTime();

/**
 * Turn a RevenueCat customer into a subscription state at `now`. An entitlement counts while it
 * hasn't expired, or while its grace period (payment problem, store still trying) lasts.
 */
export function stateFromSubscriber(rc: RcSubscriber, now: Date): SubscriptionState {
  const ents = rc.subscriber.entitlements ?? {};
  const active = Object.entries(ents)
    .filter(
      ([, e]) =>
        later(e.expires_date, now) ||
        (e.grace_period_expires_date ? later(e.grace_period_expires_date, now) : false),
    )
    .map(([id]) => id);
  const plan = planFromEntitlements(active);
  const entId =
    plan === 'family' ? ENTITLEMENTS.family : plan === 'plus' ? ENTITLEMENTS.plus : null;
  // The product behind the winning entitlement (else the most recent subscription, for history).
  const productId =
    (entId ? ents[entId]?.product_identifier : null) ??
    Object.entries(rc.subscriber.subscriptions ?? {}).sort(
      (a, b) => Date.parse(b[1].purchase_date ?? '0') - Date.parse(a[1].purchase_date ?? '0'),
    )[0]?.[0] ??
    null;
  const sub = productId ? rc.subscriber.subscriptions?.[productId] : undefined;
  if (!sub)
    return {
      ...FREE_STATE,
      entitlementIds: active,
      managementUrl: rc.subscriber.management_url ?? null,
    };

  const inGrace =
    Boolean(sub.grace_period_expires_date) &&
    !later(sub.expires_date, now) &&
    later(sub.grace_period_expires_date, now);
  let status: SubStatus;
  if (sub.refunded_at && plan === 'free') status = 'refunded';
  else if (plan === 'free') status = 'expired';
  else if (inGrace) status = 'in_grace_period';
  else if (sub.billing_issues_detected_at) status = 'in_billing_retry';
  else if (sub.period_type === 'trial') status = 'trialing';
  else if (sub.unsubscribe_detected_at) status = 'cancelled_active';
  else status = 'active';

  return {
    plan,
    status,
    store: storeFromRevenueCat(sub.store),
    productId,
    billingPeriod: billingPeriodOf(productId),
    periodStart: sub.purchase_date ?? null,
    periodEnd: sub.expires_date,
    trialEndsAt: sub.period_type === 'trial' ? sub.expires_date : null,
    graceEndsAt: sub.grace_period_expires_date ?? null,
    cancelAtPeriodEnd: Boolean(sub.unsubscribe_detected_at),
    billingIssueAt: sub.billing_issues_detected_at ?? null,
    managementUrl: rc.subscriber.management_url ?? null,
    environment: sub.is_sandbox ? 'sandbox' : 'production',
    entitlementIds: active,
    originalTransactionId: sub.original_transaction_id ?? sub.store_transaction_id ?? null,
  };
}

/** A RevenueCat webhook event (the fields PawPilot uses). */
export interface RcWebhookEvent {
  id: string;
  type: string;
  app_user_id: string;
  original_app_user_id?: string;
  aliases?: string[];
  transferred_from?: string[];
  transferred_to?: string[];
  product_id?: string;
  new_product_id?: string;
  entitlement_ids?: string[] | null;
  period_type?: string;
  purchased_at_ms?: number;
  expiration_at_ms?: number | null;
  grace_period_expiration_at_ms?: number | null;
  event_timestamp_ms?: number;
  store?: string;
  environment?: 'SANDBOX' | 'PRODUCTION';
  cancel_reason?: string;
  original_transaction_id?: string;
}

const iso = (ms: number | null | undefined) => (ms ? new Date(ms).toISOString() : null);

/**
 * Turn one webhook event into a state — used when the server can't ask RevenueCat for the full
 * customer (no secret key configured). `prev` is what the server knew before.
 */
export function stateFromEvent(
  e: RcWebhookEvent,
  prev: SubscriptionState,
  now: Date,
): SubscriptionState {
  const productId = e.new_product_id ?? e.product_id ?? prev.productId;
  const ents = e.entitlement_ids ?? prev.entitlementIds;
  const expires = iso(e.expiration_at_ms) ?? prev.periodEnd;
  const grace = iso(e.grace_period_expiration_at_ms);
  const base: SubscriptionState = {
    ...prev,
    store: storeFromRevenueCat(e.store) ?? prev.store,
    productId,
    billingPeriod: billingPeriodOf(productId),
    periodStart: iso(e.purchased_at_ms) ?? prev.periodStart,
    periodEnd: expires,
    environment:
      e.environment === 'SANDBOX'
        ? 'sandbox'
        : e.environment === 'PRODUCTION'
          ? 'production'
          : prev.environment,
    originalTransactionId: e.original_transaction_id ?? prev.originalTransactionId,
  };
  const live = later(expires, now);
  switch (e.type) {
    case 'INITIAL_PURCHASE':
    case 'RENEWAL':
    case 'PRODUCT_CHANGE':
    case 'UNCANCELLATION':
    case 'NON_RENEWING_PURCHASE':
    case 'SUBSCRIPTION_EXTENDED':
    case 'TEMPORARY_ENTITLEMENT_GRANT': {
      const plan = live ? planFromEntitlements(ents) : 'free';
      return {
        ...base,
        plan,
        entitlementIds: live ? ents : [],
        status: plan === 'free' ? 'expired' : e.period_type === 'TRIAL' ? 'trialing' : 'active',
        trialEndsAt: e.period_type === 'TRIAL' ? expires : null,
        cancelAtPeriodEnd: false,
        billingIssueAt: null,
        graceEndsAt: null,
      };
    }
    case 'CANCELLATION':
      // Turned off auto-renew (or refunded): keeps the plan until the period ends.
      return {
        ...base,
        plan: live ? planFromEntitlements(ents) : 'free',
        status: !live
          ? e.cancel_reason === 'CUSTOMER_SUPPORT'
            ? 'refunded'
            : 'expired'
          : 'cancelled_active',
        cancelAtPeriodEnd: true,
        entitlementIds: live ? ents : [],
      };
    case 'BILLING_ISSUE': {
      const graceLive = grace ? later(grace, now) : false;
      const keep = live || graceLive;
      return {
        ...base,
        plan: keep ? planFromEntitlements(ents) : 'free',
        status: graceLive && !live ? 'in_grace_period' : keep ? 'in_billing_retry' : 'expired',
        graceEndsAt: grace,
        billingIssueAt: iso(e.event_timestamp_ms) ?? now.toISOString(),
        entitlementIds: keep ? ents : [],
      };
    }
    case 'SUBSCRIPTION_PAUSED':
      return { ...base, status: live ? prev.status : 'paused', plan: live ? prev.plan : 'free' };
    case 'EXPIRATION':
      return { ...base, plan: 'free', status: 'expired', entitlementIds: [], graceEndsAt: null };
    default:
      return prev;
  }
}

/** A short, plain sentence about the subscription for settings screens. */
export function subscriptionSummary(
  s: {
    plan: PlanCode;
    status: SubStatus;
    periodEnd: string | null;
    trialEndsAt: string | null;
    graceEndsAt: string | null;
    cancelAtPeriodEnd: boolean;
    store: BillingStore | null;
  },
  fmt: (iso: string) => string,
): string {
  if (s.plan === 'free') return 'You’re on the Free plan.';
  const where = s.store ? ` through ${STORE_LABEL[s.store]}` : '';
  switch (s.status) {
    case 'trialing':
      return `Free trial${where}${s.trialEndsAt ? ` until ${fmt(s.trialEndsAt)}` : ''}. ${s.cancelAtPeriodEnd ? 'It won’t renew.' : 'It renews automatically unless you cancel before then.'}`;
    case 'in_grace_period':
      return `There’s a problem with your payment${where}. You keep your plan${s.graceEndsAt ? ` until ${fmt(s.graceEndsAt)}` : ''} while it’s fixed — update your payment method.`;
    case 'in_billing_retry':
      return `There’s a problem with your payment${where}. The store is retrying; update your payment method to keep your plan.`;
    case 'cancelled_active':
      return `Cancelled${where}. You keep your plan${s.periodEnd ? ` until ${fmt(s.periodEnd)}` : ''}, then it changes to Free.`;
    case 'paused':
      return `Paused${where}.`;
    default:
      return s.cancelAtPeriodEnd
        ? `Ends${s.periodEnd ? ` on ${fmt(s.periodEnd)}` : ''}${where}.`
        : `Renews${s.periodEnd ? ` on ${fmt(s.periodEnd)}` : ''}${where}.`;
  }
}

export interface UsageItem {
  key: 'pets' | 'members' | 'storage' | 'aiExtractions' | 'aiMessages';
  label: string;
  used: number;
  limit: number;
  unit: 'count' | 'bytes';
  /** True when above the current plan's limit (after a downgrade). */
  over: boolean;
}

export interface SubscriptionDto {
  householdId: string;
  householdName: string;
  isOwner: boolean;
  plan: PlanCode;
  status: SubStatus;
  summary: string;
  store: BillingStore | null;
  storeLabel: string | null;
  productId: string | null;
  billingPeriod: 'monthly' | 'annual' | null;
  periodEnd: string | null;
  trialEndsAt: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  billingIssue: boolean;
  /** Where to change or cancel: the store's page, or the website billing portal. */
  manageUrl: string | null;
  usage: UsageItem[];
  /** Plus/Family data kept read-only after a downgrade (counts), e.g. { expenses: 12 }. */
  readOnly: { feature: string; label: string; count: number }[];
  lastSyncedAt: string | null;
  /** Whether purchases are switched on in this deployment. */
  billing: { web: boolean; sync: boolean };
}

/** RevenueCat's customer ID for a household. */
export const appUserIdFor = (householdId: string) => householdId;

/** Words shown next to any purchase button (App Store guideline 3.1.2 disclosures). */
export const AUTO_RENEW_TERMS =
  'Subscriptions renew automatically at the price shown until you cancel. Cancel at least 24 hours before the end of the current period to avoid being charged again. A free trial, if offered, turns into a paid subscription unless you cancel before it ends. Manage or cancel any time in your account settings for the store you subscribed with.';
