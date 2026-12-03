/**
 * Phase 8 journey: the Plan page on Free (usage, "subscribe in the app" when web checkout isn't
 * switched on), then RevenueCat webhooks as the store would send them — a purchase, a payment
 * problem (banner on every page, plan kept), expiry (Plus data kept read-only).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { signUpAndSetUp } from './support';

const DAY = 86_400_000;

async function noSeriousA11yIssues(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(
    r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id),
  ).toEqual([]);
}

test('Plan page and the subscription lifecycle from store webhooks', async ({ page }, info) => {
  test.setTimeout(120_000);
  const { email } = await signUpAndSetUp(page, { name: 'Robin Park', household: 'Park home' });
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [h] = await sql<{ id: string }[]>`
    select h.id from public.households h join auth.users u on u.id = h.owner_id where u.email = ${email}`;
  await sql.end();
  const householdId = h!.id;
  let n = 0;
  const send = async (type: string, extra: Record<string, unknown> = {}) => {
    const r = await page.request.post('/api/v1/webhooks/revenuecat', {
      headers: { authorization: 'Bearer e2e-webhook-secret-123' },
      data: {
        event: {
          id: `e2e-${Date.now()}-${++n}`,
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
        },
      },
    });
    expect(r.status(), await r.text()).toBe(200);
  };

  // Free.
  await page.goto('/settings/subscription');
  await expect(page.getByRole('heading', { name: 'Your plan: Free' })).toBeVisible();
  await expect(page.getByText('You’re on the Free plan.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Pets' })).toBeVisible();
  await expect(page.getByText('Subscribe in the PawPilot app')).toBeVisible();
  await expect(page.getByText('If a paid plan ends')).toBeVisible();
  await noSeriousA11yIssues(page);
  await page.screenshot({
    path: `test-results/screens/${info.project.name}-plan-free.png`,
    fullPage: true,
  });

  // Bought in the App Store.
  await send('INITIAL_PURCHASE');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your plan: Plus' })).toBeVisible();
  await expect(page.getByText(/^Renews on .+ through the App Store\.$/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Change or cancel in the App Store/ }),
  ).toHaveAttribute('href', 'https://apps.apple.com/account/subscriptions');

  // Plus feature used: an expense.
  const origin = new URL(page.url()).origin;
  expect(
    (
      await page.request.post('/api/v1/pets', {
        headers: { origin },
        data: { name: 'Biscuit', species: 'dog' },
      })
    ).status(),
  ).toBe(201);
  await page.goto('/wallet');
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add expense' });
  await dialog.getByLabel('Amount (USD)').fill('42');
  await dialog.getByLabel('What it was for (optional)').fill('Kibble');
  await dialog.getByRole('button', { name: 'Add expense' }).click();
  await expect(page.getByText(/^Added \$42\.00/)).toBeVisible();

  // A payment problem: the owner sees a banner everywhere; Plus continues.
  await send('BILLING_ISSUE', {
    expiration_at_ms: Date.now() - DAY,
    grace_period_expiration_at_ms: Date.now() + 6 * DAY,
  });
  await page.goto('/dashboard');
  const banner = page
    .getByRole('status')
    .filter({ hasText: 'problem with your subscription payment' });
  await expect(banner).toBeVisible();
  await banner.getByRole('link', { name: 'Fix it' }).click();
  await expect(page.getByText('Payment problem')).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Update payment method in the App Store/ }),
  ).toBeVisible();

  // Expired: Free again, Plus data kept read-only.
  await send('EXPIRATION', { expiration_at_ms: Date.now() - DAY });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your plan: Free' })).toBeVisible();
  await expect(page.getByText('Kept for you, read-only')).toBeVisible();
  await expect(page.getByText(/expenses \(1\)/)).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByText('problem with your subscription payment')).toHaveCount(0);
  await noSeriousA11yIssues(page);
});
