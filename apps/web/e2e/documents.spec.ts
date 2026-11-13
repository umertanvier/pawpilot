/**
 * Phase 3 journeys end to end: upload → AI reading (OpenAI test double) → review & confirm →
 * assistant with citations → duplicates → search → privacy across households.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { signUpAndSetUp } from './support';

async function noSeriousA11yIssues(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}
const shot = (page: Page, name: string, project: string) =>
  page.screenshot({ path: `test-results/screens/${project}-${name}.png`, fullPage: true });

async function rabiesPdf(): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pg = pdf.addPage([612, 792]);
  [
    'Maple Street Animal Clinic  (312) 555-0100',
    'Patient: Biscuit   Date: 03/14/2026',
    'Rabies vaccine 3 year given 03/14/2026. Next due 03/14/2029.',
    'Weight: 62.4 lb',
    'Apoquel 16 mg - give 1 tablet by mouth twice daily with food',
  ].forEach((t, i) => pg.drawText(t, { x: 50, y: 720 - i * 22, size: 13, font }));
  return Buffer.from(await pdf.save());
}

async function setUpWithPetAndConsent(page: Page, name = 'Jordan Smith') {
  await signUpAndSetUp(page, { name });
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill('Biscuit');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();
  await page.goto('/settings/privacy');
  await page.getByRole('checkbox', { name: /Let AI read documents/ }).check();
  await page.getByRole('button', { name: 'Save privacy choices' }).click();
  await expect(page.getByText('Privacy choices saved.')).toBeVisible();
}

async function upload(page: Page, file: Buffer, name: string) {
  await page.goto('/inbox?upload=1');
  await page.waitForLoadState('networkidle'); // the upload panel must be interactive first
  await page
    .getByLabel('Choose documents to upload')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer: file });
  await expect(
    page.getByRole('link', { name: new RegExp(`Open “${name.replace('.pdf', '')}”`) }),
  ).toBeVisible({ timeout: 15_000 });
}

test.describe('documents and AI', () => {
  test('upload → AI reads → review → confirm → ask the assistant', async ({ page }, info) => {
    test.setTimeout(90_000);
    await setUpWithPetAndConsent(page);
    await page.goto('/inbox');
    await expect(page.getByRole('heading', { name: 'Your inbox is empty' })).toBeVisible();
    await noSeriousA11yIssues(page);

    const pdf = await rabiesPdf();
    await upload(page, pdf, 'rabies-certificate.pdf');
    await expect(page.getByText('Reading with AI…')).toBeVisible();
    await shot(page, 'inbox-upload', info.project.name);
    await page.getByRole('link', { name: /Open “rabies-certificate”/ }).click();

    // The page checks back while PawPilot reads.
    await expect(page.getByRole('link', { name: 'Review what PawPilot found' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.getByText(/Rabies vaccination record from Maple Street Animal Clinic/),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: /rabies-certificate, page 1 of 1/ })).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'document', info.project.name);

    await page.getByRole('link', { name: 'Review what PawPilot found' }).click();
    await expect(page.getByRole('heading', { name: /Review “rabies-certificate”/ })).toBeVisible();
    await expect(
      page.getByText('give 1 tablet by mouth twice daily with food').first(),
    ).toBeVisible();
    await expect(page.getByText('The AI wasn’t sure it read this correctly.')).toBeVisible(); // weight, medium confidence
    await noSeriousA11yIssues(page);
    await shot(page, 'review', info.project.name);

    await page.getByRole('button', { name: 'Correct' }).first().click(); // document type
    await page
      .getByRole('button', { name: /Mark the \d+ high-confidence details? as correct/ })
      .click();
    // Fix the weight (needs review): it isn't included until a person decides.
    const weight = page.getByRole('region', { name: 'Weight' });
    await weight.getByRole('button', { name: 'Fix' }).click();
    await weight.getByLabel('Weight').fill('62.0 lb');
    await weight.getByRole('button', { name: 'Save' }).click();
    await page.getByLabel(/Add “Maple Street Animal Clinic” to Vets and contacts/).check();
    await page.getByRole('button', { name: 'Save my review' }).click();

    await expect(page.getByText('Review saved.')).toBeVisible();
    await expect(page.getByText('Added to weight history')).toBeVisible();
    await expect(page.getByText('Saved to Vets and contacts')).toBeVisible();
    // Health details are now offered on the pet's Health page ("Ready to add").
    await page
      .getByRole('link', { name: 'Ready to add — review it on the Health page' })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'Biscuit’s health' })).toBeVisible();
    const ready = page.getByRole('listitem').filter({ has: page.getByLabel('Vaccine') });
    await expect(ready.getByLabel('Vaccine')).toHaveValue(/Rabies/);
    await expect(ready.getByLabel('Next due (from the document)')).toHaveValue('2029-03-14');
    await noSeriousA11yIssues(page);
    await shot(page, 'ready-to-add', info.project.name);
    await ready.getByRole('button', { name: 'Add to Vaccinations' }).click();
    await expect(page.getByText('Added to Vaccinations.')).toBeVisible();
    await page.goto(page.url().replace(/tab=ready/, 'tab=vaccinations'));
    await expect(page.getByText('(from a document you confirmed)')).toBeVisible();
    await expect(page.getByText('From a document you confirmed').first()).toBeVisible();
    await page.goBack();

    await page.goto('/contacts');
    await expect(page.getByText('Maple Street Animal Clinic')).toBeVisible();

    // Search finds the text inside the PDF.
    await page.goto('/inbox?q=apoquel');
    await expect(page.getByRole('link', { name: /rabies-certificate/ })).toBeVisible();

    // Assistant answers from the document, with a link back to it.
    await page.goto('/assistant');
    await noSeriousA11yIssues(page);
    await page.getByLabel('Your question').fill('When was the rabies shot?');
    await page.getByRole('button', { name: 'Ask', exact: true }).click();
    await expect(page.getByText(/rabies vaccine was given on 03\/14\/2026/)).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('link', { name: 'rabies-certificate, p1' })).toBeVisible();
    await shot(page, 'assistant', info.project.name);
    await page.getByRole('link', { name: 'rabies-certificate, p1' }).click();
    await expect(page).toHaveURL(/\/inbox\/[0-9a-f-]{36}/);

    // Dashboard shows recent documents and the new quick actions.
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Recent documents' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Upload document' })).toBeVisible();
  });

  test('duplicates are flagged and only removed by choice; other households see nothing', async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    await setUpWithPetAndConsent(page, 'Dana Lee');
    const pdf = await rabiesPdf();
    await upload(page, pdf, 'first.pdf');
    const firstUrl = await page.getByRole('link', { name: /Open “first”/ }).getAttribute('href');
    await page.goto('/inbox?upload=1');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Read with AI after uploading').uncheck();
    await page
      .getByLabel('Choose documents to upload')
      .setInputFiles({ name: 'second.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByRole('link', { name: /Looks like a file you already have/ }).click();
    await expect(page.getByRole('heading', { name: 'Is this a duplicate?' })).toBeVisible();
    await expect(page.getByText('The files are identical.')).toBeVisible();
    await noSeriousA11yIssues(page);
    await page.getByRole('button', { name: 'Keep both' }).click();
    await expect(page.getByText('Duplicate check done.')).toBeVisible();
    await page.goto('/inbox');
    await expect(page.getByText('2 documents')).toBeVisible();

    const other = await browser.newPage();
    await signUpAndSetUp(other, { name: 'Eve Other', household: 'Other home' });
    const id = firstUrl!.split('/').pop()!;
    expect((await other.request.get(`/api/v1/documents/${id}`)).status()).toBe(404);
    expect((await other.request.get(`/api/v1/documents/${id}/file`)).status()).toBe(404);
    expect((await other.request.get(`/api/v1/documents/${id}/pages/1`)).status()).toBe(404);
    await other.goto(firstUrl!);
    await expect(other.getByRole('heading', { name: 'We couldn’t find that page.' })).toBeVisible();
  });
});
