import { expect, type Page } from '@playwright/test';

export const MOCK = process.env.E2E_MOCK_URL ?? 'http://127.0.0.1:54399';
export const PASSWORD = 'Sunny-Biscuit-42!';
let n = 0;
export const newEmail = (tag: string) => `${tag}.${Date.now()}.${n++}@example.com`;

/** Reads the most recent email of a type "sent" by the Supabase test double. */
export async function lastEmail(
  page: Page,
  to: string,
  type: string,
): Promise<{ tokenHash: string; token: string }> {
  for (let i = 0; i < 20; i++) {
    const res = await page.request.get(`${MOCK}/__test/emails?to=${encodeURIComponent(to)}`);
    const list = (await res.json()) as { type: string; tokenHash: string; token: string }[];
    const m = list.filter((e) => e.type === type).pop();
    if (m) return m;
    await page.waitForTimeout(150);
  }
  throw new Error(`No ${type} email for ${to}`);
}

/** Full real flow: sign-up form → emailed link → household setup → dashboard. */
export async function signUpAndSetUp(page: Page, opts: { name?: string; household?: string } = {}) {
  const email = newEmail('owner');
  await page.goto('/sign-up');
  await page.getByLabel('Your name').fill(opts.name ?? 'Maria Garcia');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I’m 18 or older.').check();
  await page.getByRole('checkbox', { name: /I agree to the Terms/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const mail = await lastEmail(page, email, 'signup');
  await page.goto(`/auth/confirm?token_hash=${mail.tokenHash}&type=email&next=/welcome`);
  await expect(page.getByRole('heading', { name: /Let’s set up your household/ })).toBeVisible();
  await page.getByLabel('Household name').fill(opts.household ?? 'Garcia home');
  await page.getByRole('button', { name: 'Create household' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return { email };
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

export async function signOut(page: Page) {
  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
}
