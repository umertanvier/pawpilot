import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PUBLIC_PAGES = [
  '/',
  '/pricing',
  '/sign-up',
  '/sign-in',
  '/forgot-password',
  '/support',
  '/privacy',
  '/terms',
];

test.describe('public pages', () => {
  for (const path of PUBLIC_PAGES) {
    test(`${path} renders, has one h1, no serious accessibility issues, no horizontal scroll`, async ({
      page,
    }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test('landing page states the core promise and links to sign-up', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Upload your pet’s paperwork once.',
    );
    await page.getByRole('link', { name: 'Create your free account' }).first().click();
    await expect(page).toHaveURL(/\/sign-up$/);
  });

  test('pricing lists Free, Plus and Family', async ({ page }) => {
    await page.goto('/pricing');
    for (const plan of ['Free', 'Plus', 'Family'])
      await expect(page.getByRole('heading', { name: plan, exact: true })).toBeVisible();
  });

  test('security headers are set', async ({ request }) => {
    const res = await request.get('/');
    const h = res.headers();
    expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-powered-by']).toBeUndefined();
  });
});

test.describe('sign-up form', () => {
  test('shows plain-English errors for missing information', async ({ page }) => {
    await page.goto('/sign-up');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Please enter your name.')).toBeVisible();
    await expect(page.getByText('Please enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Use at least 10 characters.')).toBeVisible();
    await expect(page.getByText('You must be 18 or older to create an account.')).toBeVisible();
    await expect(page.getByText('Please accept the Terms and Privacy Policy.')).toBeVisible();
  });

  test('when sign-in is not configured on the server, says so instead of failing silently', async ({
    page,
  }) => {
    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('Maria Garcia');
    await page.getByLabel('Email').fill('maria@example.com');
    await page.getByLabel('Password').fill('Sunny-Biscuit-42');
    await expect(page.getByText('Strength: Strong')).toBeVisible();
    await page.getByLabel('I’m 18 or older.').check();
    await page.getByRole('checkbox', { name: /I agree to the Terms/ }).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Sign-in is not set up yet')).toBeVisible();
  });
});

test.describe('signed-out protection', () => {
  for (const path of ['/dashboard', '/settings', '/settings/account', '/welcome']) {
    test(`${path} sends signed-out visitors to sign in`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/sign-in/);
      await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    });
  }

  test('API refuses signed-out access', async ({ request }) => {
    const res = await request.get('/api/v1/me');
    expect([401, 503]).toContain(res.status());
  });

  test('API blocks cross-site form posts', async ({ request }) => {
    const res = await request.post('/api/v1/support/requests', {
      headers: { origin: 'https://evil.example' },
      data: {
        type: 'contact',
        email: 'a@b.co',
        subject: 'Hi there',
        message: 'cross-site attempt here',
      },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe('support', () => {
  test('a visitor can send a message end to end', async ({ page }) => {
    await page.goto('/support');
    await page.getByLabel('What’s this about?').selectOption('feedback');
    await page.getByLabel('Your email').fill('visitor@example.com');
    await page.getByLabel('Subject').fill('Love the idea');
    await page.getByLabel('Message').fill('Looking forward to tracking my cat’s meds here.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByText('Message sent')).toBeVisible();
  });
});
