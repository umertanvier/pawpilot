import { describe, expect, it } from 'vitest';
import {
  FREE_STATE,
  planFromEntitlements,
  stateFromEvent,
  stateFromSubscriber,
  subscriptionSummary,
  type RcSubscriber,
  type RcWebhookEvent,
} from './billing';

const NOW = new Date('2026-12-03T12:00:00Z');
const sub = (
  over: Partial<RcSubscriber['subscriber']['subscriptions'][string]> = {},
  ent = 'plus',
  product = 'pawpilot_plus_monthly',
): RcSubscriber => ({
  subscriber: {
    management_url: 'https://apps.apple.com/account/subscriptions',
    entitlements: {
      [ent]: {
        expires_date: over.expires_date ?? '2027-01-03T12:00:00Z',
        product_identifier: product,
        grace_period_expires_date: over.grace_period_expires_date ?? null,
      },
    },
    subscriptions: {
      [product]: {
        store: 'app_store',
        period_type: 'normal',
        purchase_date: '2026-12-03T12:00:00Z',
        expires_date: '2027-01-03T12:00:00Z',
        ...over,
      },
    },
  },
});

describe('billing', () => {
  it('the best active entitlement wins', () => {
    expect(planFromEntitlements([])).toBe('free');
    expect(planFromEntitlements(['plus'])).toBe('plus');
    expect(planFromEntitlements(['plus', 'family'])).toBe('family');
  });

  it('reads a RevenueCat customer', () => {
    const s = stateFromSubscriber(sub(), NOW);
    expect(s).toMatchObject({
      plan: 'plus',
      status: 'active',
      store: 'app_store',
      billingPeriod: 'monthly',
      periodEnd: '2027-01-03T12:00:00Z',
      cancelAtPeriodEnd: false,
    });
    expect(stateFromSubscriber(sub({ period_type: 'trial' }), NOW).status).toBe('trialing');
    expect(
      stateFromSubscriber(sub({ unsubscribe_detected_at: '2026-12-04T00:00:00Z' }), NOW),
    ).toMatchObject({ status: 'cancelled_active', plan: 'plus', cancelAtPeriodEnd: true });
    expect(
      stateFromSubscriber(sub({ store: 'paddle' }, 'family', 'pawpilot_family_annual'), NOW),
    ).toMatchObject({ plan: 'family', store: 'web_paddle', billingPeriod: 'annual' });
  });

  it('keeps the plan during a grace period, then ends it', () => {
    const graced = sub({
      expires_date: '2026-12-01T00:00:00Z',
      grace_period_expires_date: '2026-12-10T00:00:00Z',
      billing_issues_detected_at: '2026-12-01T00:00:00Z',
    });
    expect(stateFromSubscriber(graced, NOW)).toMatchObject({
      plan: 'plus',
      status: 'in_grace_period',
      graceEndsAt: '2026-12-10T00:00:00Z',
    });
    expect(stateFromSubscriber(graced, new Date('2026-12-11T00:00:00Z'))).toMatchObject({
      plan: 'free',
      status: 'expired',
    });
  });

  it('follows webhook events when the full customer is not available', () => {
    const e = (type: string, extra: Partial<RcWebhookEvent> = {}): RcWebhookEvent => ({
      id: type,
      type,
      app_user_id: 'h1',
      product_id: 'pawpilot_plus_annual',
      entitlement_ids: ['plus'],
      store: 'PLAY_STORE',
      environment: 'PRODUCTION',
      purchased_at_ms: Date.parse('2026-12-03T00:00:00Z'),
      expiration_at_ms: Date.parse('2027-12-03T00:00:00Z'),
      ...extra,
    });
    let s = stateFromEvent(
      e('INITIAL_PURCHASE', {
        period_type: 'TRIAL',
        expiration_at_ms: Date.parse('2026-12-10T00:00:00Z'),
      }),
      FREE_STATE,
      NOW,
    );
    expect(s).toMatchObject({
      plan: 'plus',
      status: 'trialing',
      store: 'play_store',
      trialEndsAt: '2026-12-10T00:00:00.000Z',
    });
    s = stateFromEvent(e('RENEWAL'), s, NOW);
    expect(s).toMatchObject({ plan: 'plus', status: 'active', billingPeriod: 'annual' });
    s = stateFromEvent(e('CANCELLATION', { cancel_reason: 'UNSUBSCRIBE' }), s, NOW);
    expect(s).toMatchObject({ plan: 'plus', status: 'cancelled_active', cancelAtPeriodEnd: true });
    s = stateFromEvent(
      e('BILLING_ISSUE', {
        expiration_at_ms: Date.parse('2026-12-01T00:00:00Z'),
        grace_period_expiration_at_ms: Date.parse('2026-12-16T00:00:00Z'),
      }),
      s,
      NOW,
    );
    expect(s).toMatchObject({ plan: 'plus', status: 'in_grace_period' });
    s = stateFromEvent(e('EXPIRATION'), s, NOW);
    expect(s).toMatchObject({ plan: 'free', status: 'expired', entitlementIds: [] });
    expect(stateFromEvent(e('TEST'), s, NOW)).toBe(s);
  });

  it('says it in plain words', () => {
    const f = (x: string) => x.slice(0, 10);
    expect(
      subscriptionSummary(
        {
          plan: 'free',
          status: 'expired',
          periodEnd: null,
          trialEndsAt: null,
          graceEndsAt: null,
          cancelAtPeriodEnd: false,
          store: null,
        },
        f,
      ),
    ).toBe('You’re on the Free plan.');
    expect(
      subscriptionSummary(
        {
          plan: 'plus',
          status: 'cancelled_active',
          periodEnd: '2027-01-03',
          trialEndsAt: null,
          graceEndsAt: null,
          cancelAtPeriodEnd: true,
          store: 'app_store',
        },
        f,
      ),
    ).toBe(
      'Cancelled through the App Store. You keep your plan until 2027-01-03, then it changes to Free.',
    );
  });
});
