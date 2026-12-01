/**
 * Phase 7 journeys end to end: the dashboard's emergency shortcut and the Emergency Pet Card
 * (edit, preview, PDF and image), Vet Visit Prep (start, observations, questions, PDF), the
 * Health Passport shared with a passcode and opened signed out, the Lost Pet pack whose public
 * link asks for the password, a life-stage checklist, smart search in everyday words, Settings →
 * Privacy (shared links, Download my data) and the public help center.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { PASSWORD, signUpAndSetUp } from './support';

test.use({ timezoneId: 'America/New_York' });

const shot = (page: Page, name: string, project: string) =>
  page.screenshot({ path: `test-results/screens/${project}-${name}.png`, fullPage: true });

async function noSeriousA11yIssues(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

async function sql<T>(fn: (s: postgres.Sql) => Promise<T>): Promise<T> {
  const s = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    return await fn(s);
  } finally {
    await s.end();
  }
}

test('Phase 7: emergency card, vet visit prep, passport sharing, lost pet, checklist, search, export, help', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(240_000);
  const p = info.project.name;
  const { email } = await signUpAndSetUp(page, { name: 'Robin Park', household: 'Park home' });
  await sql(
    (
      s,
    ) => s`update public.subscriptions x set plan_code = 'plus', current_period_end = now() + interval '30 days'
                       from public.households h join auth.users u on u.id = h.owner_id where x.household_id = h.id and u.email = ${email}`,
  );
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill('Biscuit');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();
  const petId = page.url().split('/pets/')[1]!.split(/[?#]/)[0]!;
  const origin = new URL(page.url()).origin;
  const patch = await page.request.patch(`/api/v1/pets/${petId}`, {
    headers: { origin },
    data: { allergies: ['Chicken'], microchipNumber: '985112003456789', color: 'Tan and white' },
  });
  expect(patch.status()).toBe(200);
  await sql(async (s) => {
    const [pet] = await s<
      { household_id: string }[]
    >`select household_id from public.pets where id = ${petId}`;
    await s`insert into public.medications (household_id, pet_id, name, dosage_text, frequency_text, status)
            values (${pet!.household_id}, ${petId}, 'Phenobarbital', '30 mg', 'twice a day', 'active')`;
    for (const [title, date] of [
      ['June invoice', '2026-06-01'],
      ['September invoice', '2026-09-15'],
    ] as const)
      await s`insert into public.pet_documents (household_id, pet_id, title, original_filename, mime_type, size_bytes, storage_path, sha256, document_type, document_date, status)
              values (${pet!.household_id}, ${petId}, ${title}, ${`${title}.pdf`}, 'application/pdf', 100, ${`${pet!.household_id}/${crypto.randomUUID()}.pdf`},
                      ${crypto.randomUUID().replace(/-/g, '').padEnd(64, '0')}, 'vet_invoice', ${date}, 'confirmed')`;
  });

  // ── Dashboard shortcut → Emergency Pet Card ──
  await page.goto('/dashboard');
  const emergency = page.getByRole('region', { name: 'In an emergency' });
  await expect(emergency).toBeVisible();
  await emergency.getByRole('link', { name: 'Biscuit’s emergency card' }).click();
  await expect(page.getByRole('heading', { name: 'Emergency Pet Card', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Add a contact' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Sam Lee');
  await page.getByLabel('Phone', { exact: true }).fill('555-0101');
  await page.getByLabel('Relationship (optional)').fill('Neighbor');
  await page
    .getByLabel('Important notes (optional)')
    .fill('Has seizures — keep calm and time them.');
  await page.getByRole('button', { name: 'Save card' }).click();
  await expect(page.getByText('Card saved.')).toBeVisible();
  const preview = page.locator('article');
  await expect(preview.getByText('Sam Lee (Neighbor) · 555-0101')).toBeVisible();
  await expect(preview.getByText('Allergy: Chicken')).toBeVisible();
  await expect(preview.getByText('Phenobarbital — 30 mg, twice a day')).toBeVisible();
  const png = await page.request.get(`/api/v1/pets/${petId}/emergency-card/file?format=png`);
  expect(png.headers()['content-type']).toBe('image/png');
  const pdf = await page.request.get(`/api/v1/pets/${petId}/emergency-card/file?format=pdf`);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await noSeriousA11yIssues(page);
  await shot(page, 'emergency-card', p);

  // ── Vet Visit Prep ──
  await page.goto(`/pets/${petId}`);
  await page.getByRole('link', { name: /Vet Visit Prep/ }).click();
  await expect(page.getByRole('heading', { name: 'Vet Visit Prep', level: 1 })).toBeVisible();
  await page.getByLabel('Title (optional)').fill('Ear recheck');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { name: 'Ear recheck', level: 1 })).toBeVisible();
  await page.getByLabel('Observations').fill('Scratching the left ear at night.');
  await page.getByLabel('Add a question').fill('Should we recheck in two weeks?');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: 'Save and update preview' }).click();
  await expect(page.getByText('Saved. The preview is up to date.')).toBeVisible();
  const prepView = page.locator('article');
  await expect(prepView.getByText('Should we recheck in two weeks?')).toBeVisible();
  await expect(prepView.getByText('Scratching the left ear at night.')).toBeVisible();
  await expect(prepView.getByText(/Phenobarbital — 30 mg, twice a day/)).toBeVisible();
  const prepHref = await page
    .getByRole('link', { name: 'Download PDF' })
    .first()
    .getAttribute('href');
  const prepPdf = await page.request.get(prepHref!);
  expect(prepPdf.status()).toBe(200);
  await noSeriousA11yIssues(page);
  await shot(page, 'vet-visit-prep', p);

  // ── Health Passport, shared with a passcode, opened signed out ──
  await page.goto(`/pets/${petId}/passport`);
  await expect(page.getByRole('heading', { name: 'Pet Health Passport', level: 1 })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Supporting documents' }).check();
  await page.getByLabel(/September invoice/).check();
  await page.getByRole('button', { name: 'Save passport' }).click();
  await expect(page.getByText('Passport saved.')).toBeVisible();
  await page.getByRole('button', { name: /Share links/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Passcode (optional, 4–32 characters)').fill('woof1234');
  await dialog.getByRole('button', { name: 'Create link' }).click();
  await expect(dialog.getByText('Link ready')).toBeVisible();
  const url = (await dialog.locator('code').textContent())!.trim();
  expect(url).toMatch(/\/share\/[A-Za-z0-9_-]{40,}$/);
  await dialog.getByRole('button', { name: 'Done' }).click();
  const visitor = await browser.newContext();
  const v = await visitor.newPage();
  await v.goto(url);
  await expect(v.getByRole('heading', { name: 'This report needs a passcode' })).toBeVisible();
  await v.getByLabel('Passcode').fill('woof1234');
  await v.getByRole('button', { name: 'Open report' }).click();
  await expect(v.getByRole('heading', { name: 'Biscuit’s Health Passport' })).toBeVisible();
  await expect(v.getByText('Allergy: Chicken')).toBeVisible();
  await expect(v.getByRole('button', { name: 'Download' })).toBeVisible();
  await noSeriousA11yIssues(v);
  await shot(v, 'shared-passport', p);
  await visitor.close();

  // ── Lost pet: the public link asks for the password first ──
  await page.goto(`/pets/${petId}/lost-pet`);
  await page.getByLabel('Where and when last seen').fill('Elm Park, Tuesday around 6 pm');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved. The flyer is up to date.')).toBeVisible();
  await expect(
    page.locator('article').getByRole('heading', { name: 'Lost dog: Biscuit' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Make a link to post' }).click();
  await expect(page.getByText('Before you post')).toBeVisible();
  await page.getByRole('button', { name: 'Create link' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Link ready')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await shot(page, 'lost-pet', p);

  // ── Checklist ──
  await page.goto(`/pets/${petId}/checklists`);
  await page.getByLabel('Start a checklist').selectOption('adult_dog');
  await page.getByRole('button', { name: 'Start checklist' }).click();
  await expect(page.getByRole('heading', { name: 'Adult dog checklist' })).toBeVisible();
  await page.getByLabel(/Set up the Emergency Pet Card/).check();
  await expect(page.getByText(/^1 of 10 done/)).toBeVisible();
  await noSeriousA11yIssues(page);
  await shot(page, 'checklist', p);

  // ── Search in everyday words ──
  await page.goto('/search');
  await page.getByLabel('Search for').fill('the invoice from Biscuit’s last vet visit');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(/Understood as: For Biscuit/)).toBeVisible();
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByText('1 result')).toBeVisible();
  await expect(results.getByRole('link', { name: /September invoice/ })).toBeVisible();
  await noSeriousA11yIssues(page);
  await shot(page, 'search', p);

  // ── Settings → Privacy: shared links and Download my data ──
  await page.goto('/settings/privacy');
  await expect(page.getByText('Pet Health Passport: Biscuit')).toBeVisible();
  await expect(page.getByText('Lost pet information: Biscuit')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const confirm = page.getByRole('heading', { name: 'Confirm it’s you' });
  if (await confirm.isVisible().catch(() => false)) {
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Confirm' }).click();
  }
  expect((await download).suggestedFilename()).toMatch(/^pawpilot-data-\d{4}-\d{2}-\d{2}\.zip$/);
  await expect(page.getByText(/Open README.txt inside/)).toBeVisible();
  await noSeriousA11yIssues(page);

  // ── Help center (public) ──
  const anon = await browser.newContext();
  const h = await anon.newPage();
  await h.goto('/help');
  await expect(h.getByRole('heading', { name: 'Help center', level: 1 })).toBeVisible();
  await h.getByRole('link', { name: /If your pet is lost/ }).click();
  await expect(h.getByRole('heading', { name: 'If your pet is lost', level: 1 })).toBeVisible();
  await expect(h.getByText(/doesn’t track where pets are/)).toBeVisible();
  await noSeriousA11yIssues(h);
  await anon.close();
});
