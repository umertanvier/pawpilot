/**
 * Signed-in journeys, end to end through the real website, API, database (with RLS) and the
 * Supabase Auth/Storage test double. Runs on desktop and phone-size browsers.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { MOCK, PASSWORD, lastEmail, newEmail, signIn, signOut, signUpAndSetUp } from './support';

async function noSeriousA11yIssues(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `test-results/screens/${project}-${name}.png`, fullPage: true });
}

test.describe('accounts', () => {
  test('sign up, verify by email, set up household, sign out and back in', async ({
    page,
  }, info) => {
    const { email } = await signUpAndSetUp(page);
    await expect(page.getByRole('heading', { name: 'Maria' })).toBeVisible();
    await expect(page.getByText('Getting started')).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'dashboard-empty', info.project.name);

    await signOut(page);
    await signIn(page, email, 'wrong-password-123');
    await expect(page.getByText('That email and password don’t match')).toBeVisible();
    await signIn(page, email);
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('unverified accounts cannot sign in until they use the emailed link', async ({ page }) => {
    const email = newEmail('unverified');
    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('Sam Lee');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByLabel('I’m 18 or older.').check();
    await page.getByRole('checkbox', { name: /I agree to the Terms/ }).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await signIn(page, email);
    await expect(page.getByText('Please verify your email address first')).toBeVisible();
    await page.goto('/auth/confirm?token_hash=not-a-real-token&type=email&next=/welcome');
    await expect(page.getByText('That link has expired or was already used')).toBeVisible();
  });

  test('Supabase standard email links (no custom templates) still verify and reset', async ({
    page,
  }) => {
    const email = newEmail('stdlink');
    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('Rae Kim');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByLabel('I’m 18 or older.').check();
    await page.getByRole('checkbox', { name: /I agree to the Terms/ }).check();
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    const origin = new URL(page.url()).origin;
    const viaSupabase = (token: string, type: string, next: string) =>
      `${MOCK}/auth/v1/verify?token=${token}&type=${type}&redirect_to=${encodeURIComponent(
        `${origin}/auth/confirm?next=${next}`,
      )}`;
    const mail = await lastEmail(page, email, 'signup');
    await page.goto(viaSupabase(mail.tokenHash, 'signup', '/welcome'));
    await expect(page.getByRole('heading', { name: /Let’s set up your household/ })).toBeVisible();
    expect(page.url()).not.toContain('access_token');
    await page.getByRole('button', { name: 'Create household' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    // A used link shows a clear message instead of a blank page.
    await page.goto(viaSupabase(mail.tokenHash, 'signup', '/welcome'));
    await expect(page.getByRole('heading', { name: 'That link didn’t work' })).toBeVisible();
    await expect(page.getByText('That link has expired or was already used')).toBeVisible();
    // Password reset through the standard template lands on the reset form, signed in.
    await page.context().clearCookies();
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a reset link' }).click();
    await expect(page.getByText('Check your email')).toBeVisible();
    const reset = await lastEmail(page, email, 'recovery');
    await page.goto(viaSupabase(reset.tokenHash, 'recovery', '/reset-password'));
    await page.getByLabel('New password', { exact: true }).fill('Std-Link-Password-9');
    await page.getByLabel('Confirm new password').fill('Std-Link-Password-9');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByText('Your password was updated.')).toBeVisible();
  });

  test('forgot password → emailed link → new password works', async ({ page }) => {
    const { email } = await signUpAndSetUp(page, { name: 'Ana Ruiz' });
    await signOut(page);
    await page.goto('/forgot-password');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a reset link' }).click();
    await expect(page.getByText('Check your email')).toBeVisible();
    const mail = await lastEmail(page, email, 'recovery');
    await page.goto(
      `/auth/confirm?token_hash=${mail.tokenHash}&type=recovery&next=/reset-password`,
    );
    await page.getByLabel('New password', { exact: true }).fill('Brand-New-Password-7');
    await page.getByLabel('Confirm new password').fill('Brand-New-Password-7');
    await page.getByRole('button', { name: 'Save new password' }).click();
    await expect(page.getByText('Your password was updated.')).toBeVisible();
    await signOut(page);
    await signIn(page, email, 'Brand-New-Password-7');
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('settings: profile and privacy save; account deletion needs re-auth and can be undone', async ({
    page,
  }) => {
    const { email } = await signUpAndSetUp(page, { name: 'Lee Park' });
    await page.goto('/settings/profile');
    await page.getByLabel('What should we call you? (optional)').fill('Lee');
    await page.getByLabel('ZIP code (optional)').fill('6060');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Please enter a 5-digit US ZIP code.')).toBeVisible();
    await page.getByLabel('ZIP code (optional)').fill('60601');
    await page.getByRole('button', { name: 'Save profile' }).click();
    await expect(page.getByText('Your profile was saved.')).toBeVisible();

    // Profile photo: private, re-encoded server-side, shown after upload.
    const avatar = await sharp({
      create: { width: 400, height: 400, channels: 3, background: '#55aa77' },
    })
      .png()
      .toBuffer();
    await page
      .locator('#profile-photo')
      .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: avatar });
    const img = page.getByRole('img', { name: 'Your profile photo' });
    await expect(img).toBeVisible();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    await noSeriousA11yIssues(page);

    await page.goto('/settings/privacy');
    await page.getByRole('checkbox', { name: /Let AI read documents/ }).check();
    await page.getByRole('button', { name: 'Save privacy choices' }).click();
    await expect(page.getByText('Privacy choices saved.')).toBeVisible();

    await page.goto('/settings/account');
    await noSeriousA11yIssues(page);
    await page.getByRole('button', { name: 'Delete my account' }).click();
    await page.getByLabel('Type DELETE').fill('DELETE');
    await page.getByRole('button', { name: 'Delete account' }).click();
    await expect(page.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(page).toHaveURL(/\/sign-in/);

    await signIn(page, email);
    await expect(page.getByText(/scheduled for deletion/)).toBeVisible();
    await page.getByRole('button', { name: 'Keep my account' }).click();
    await expect(page.getByText(/scheduled for deletion/)).toHaveCount(0);
  });
});

test.describe('pets', () => {
  test('add, view, photo, weight, edit, archive, restore, plan limit, delete', async ({
    page,
  }, info) => {
    await signUpAndSetUp(page, { name: 'Jordan Smith' });
    await page.getByRole('link', { name: 'Add a pet' }).first().click();
    await expect(page.getByRole('heading', { name: 'Add a pet' })).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'pet-form', info.project.name);

    // Validation: name required.
    await page.getByRole('button', { name: 'Add pet' }).click();
    await expect(page.getByText('Please enter your pet’s name.')).toBeVisible();

    await page.getByLabel('Name').fill('Biscuit');
    await page.getByLabel('Breed (optional)').fill('Golden Retriever');
    await page.getByLabel('Sex').selectOption('male');
    await page.getByLabel('Date of birth').fill('2023-03-14');
    await page.getByLabel('Current weight (optional)').fill('61.5');
    await page.getByLabel('Color or markings (optional)').fill('Golden');
    await page.getByLabel('Allergies').fill('Chicken');
    await page.getByLabel('Allergies').press('Enter');
    await expect(page.getByRole('button', { name: 'Remove Chicken' })).toBeVisible();

    // Add a vet inline.
    await page.getByRole('button', { name: 'New' }).first().click();
    await page.getByLabel('Name', { exact: true }).last().fill('Maple Street Animal Clinic');
    await page.getByLabel('Phone', { exact: true }).fill('(312) 555-0100');
    await page.getByRole('button', { name: 'Add contact' }).click();
    await expect(page.getByLabel('Primary vet')).toHaveValue(/[0-9a-f-]{36}/);

    await page.getByRole('button', { name: 'Add pet' }).click();
    await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();
    await expect(page.getByText('Biscuit was added.')).toBeVisible();
    await expect(page.getByText('61.5 lb').first()).toBeVisible();
    await expect(page.getByText('Maple Street Animal Clinic')).toBeVisible();
    await expect(page.getByText('Chicken')).toBeVisible();

    // Photo upload (re-encoded server-side).
    const png = await sharp({
      create: { width: 900, height: 700, channels: 3, background: '#d9a066' },
    })
      .png()
      .toBuffer();
    await page
      .locator('input[type=file]')
      .setInputFiles({ name: 'biscuit.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByRole('img', { name: 'Photo of Biscuit' })).toBeVisible();
    const naturalWidth = await page
      .getByRole('img', { name: 'Photo of Biscuit' })
      .evaluate((img: HTMLImageElement) => img.naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    // Weight history.
    await page.getByLabel('Weight', { exact: true }).fill('63');
    await page.getByRole('button', { name: 'Add weight' }).click();
    await expect(page.getByText('63 lb').first()).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'pet-profile', info.project.name);

    // Edit: only the changed field changes.
    await page.getByRole('link', { name: 'Edit profile' }).click();
    await page.getByLabel('Color or markings (optional)').fill('Golden with a white blaze');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Changes saved.')).toBeVisible();
    await expect(page.getByText('Golden with a white blaze')).toBeVisible();
    await expect(page.getByText('Golden Retriever').first()).toBeVisible();

    // Free plan: one pet → no "Add pet" action; clear message.
    await page.goto('/pets');
    await expect(page.getByText('The Free plan includes one pet.')).toBeVisible();
    await shot(page, 'pets-list', info.project.name);
    await page.goto('/dashboard');
    await expect(page.getByRole('link', { name: /^Photo of Biscuit/ })).toBeVisible();
    await shot(page, 'dashboard-with-pet', info.project.name);

    // Archive and restore.
    await page.getByRole('link', { name: /^Photo of Biscuit/ }).click();
    await page.getByRole('button', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
    await expect(page).toHaveURL(/archived=1/);
    await page.getByRole('link', { name: /Biscuit/ }).click();
    await expect(page.getByText('Biscuit is archived.')).toBeVisible();
    await page.getByRole('button', { name: 'Restore Biscuit' }).click();
    await expect(page.getByText('Biscuit is archived.')).toHaveCount(0);

    // Delete requires typing the name.
    await page.getByRole('button', { name: 'Delete permanently' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg.getByRole('button', { name: 'Delete forever' })).toBeDisabled();
    await dlg.getByLabel('Type Biscuit').fill('Biscuit');
    await dlg.getByRole('button', { name: 'Delete forever' }).click();
    await expect(page).toHaveURL(/\/pets$/);
    await expect(page.getByRole('heading', { name: 'Add your first pet' })).toBeVisible();
  });

  test('another household cannot open my pet by URL', async ({ browser }) => {
    const a = await browser.newPage();
    await signUpAndSetUp(a, { name: 'Owner A' });
    await a.goto('/pets/new');
    await a.getByLabel('Name').fill('Private Pet');
    await a.getByRole('button', { name: 'Add pet' }).click();
    await expect(a.getByRole('heading', { name: 'Private Pet', level: 1 })).toBeVisible();
    const petUrl = a.url().split('?')[0]!;
    const petId = petUrl.split('/').pop()!;

    const b = await browser.newPage();
    await signUpAndSetUp(b, { name: 'Owner B', household: 'B home' });
    // The page streams, so check what is shown: a not-found page with none of A's data.
    await b.goto(petUrl);
    await expect(b.getByRole('heading', { name: 'We couldn’t find that page.' })).toBeVisible();
    await expect(b.getByText('Private Pet')).toHaveCount(0);
    const api = await b.request.get(`/api/v1/pets/${petId}`);
    expect(api.status()).toBe(404);
    const photo = await b.request.get(`/api/v1/pets/${petId}/photo`);
    expect(photo.status()).toBe(404);
  });
});
