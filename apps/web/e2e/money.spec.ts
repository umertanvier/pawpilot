/**
 * Phase 6 journeys end to end: the Pet Wallet (adding, editing and searching expenses, custom
 * categories, totals, exports), insurance with a renewal reminder and a claim, the cost forecast,
 * Vet Bill Rescue (typing in an estimate, explanations, questions for the vet, comparing two
 * estimates, the summary PDF), and — on the Free plan — the Assistance Finder with an application
 * tracked to a follow-up date. Plan gates and the editors-only directory page are checked too.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';
import { signUpAndSetUp } from './support';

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
const setPlan = (email: string, plan: 'free' | 'plus' | 'family') =>
  sql(
    (
      s,
    ) => s`update public.subscriptions x set plan_code = ${plan}, current_period_end = now() + interval '30 days'
               from public.households h join auth.users u on u.id = h.owner_id
              where x.household_id = h.id and u.email = ${email}`,
  );

async function addPet(page: Page, name = 'Biscuit') {
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const isoDaysFromNow = (n: number) => {
  const d = new Date(Date.now() + n * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Opens a section from the app's own navigation (the phone layout keeps it behind a menu). */
async function nav(page: Page, label: string) {
  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'App' }).getByRole('link', { name: label }).click();
}

test.describe('Phase 6 — money', () => {
  test('Pet Wallet: expenses, categories, totals, exports, insurance, claim and forecast', async ({
    page,
  }, info) => {
    test.setTimeout(180_000);
    const { email } = await signUpAndSetUp(page, { name: 'Jordan Lee', household: 'Maple House' });
    await addPet(page);

    // Free plan: the Wallet explains which plans include it.
    await nav(page, 'Pet Wallet');
    await expect(
      page.getByRole('heading', { name: 'Pet Wallet is part of the Plus and Family plans' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'See plans' })).toBeVisible();

    await setPlan(email, 'family');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No spending to chart yet' })).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'wallet-empty', info.project.name);

    // Add a paid expense.
    await page.getByRole('button', { name: 'Add expense' }).first().click();
    let dialog = page.getByRole('dialog', { name: 'Add expense' });
    await dialog.getByLabel('Amount (USD)').fill('84.50');
    await dialog.getByLabel('Category').selectOption({ label: 'Vet visits' });
    await dialog.getByLabel('Paid to (optional)').fill('Maple Animal Hospital');
    await dialog.getByLabel('What it was for (optional)').fill('Ear recheck');
    await dialog.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByText('Added $84.50 for Biscuit.')).toBeVisible();
    await expect(page.getByText('$84.50').first()).toBeVisible();

    // A paid expense can't be in the future; an estimated one can.
    await page.getByRole('button', { name: 'Add expense' }).first().click();
    dialog = page.getByRole('dialog', { name: 'Add expense' });
    await dialog.getByLabel('Amount (USD)').fill('450');
    await dialog.getByLabel('Category').selectOption({ label: 'Preventive care' });
    await dialog.getByLabel('Date paid').fill(isoDaysFromNow(20));
    await dialog.getByLabel('What it was for (optional)').fill('Dental cleaning');
    await dialog.getByRole('button', { name: 'Add expense' }).click();
    await expect(
      dialog.getByText('A paid expense can’t be in the future. Mark it as estimated instead.'),
    ).toBeVisible();
    await dialog.getByText('Estimated (not paid yet)').click();
    await dialog.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByText('Added $450.00 for Biscuit.')).toBeVisible();
    // Estimates never count as spent.
    await expect(page.getByText(/Coming up: \$450\.00 in estimated costs/)).toBeVisible();
    await shot(page, 'wallet-overview', info.project.name);

    // Expenses list: custom category, search, edit, export.
    await page.getByRole('link', { name: 'Expenses', exact: true }).click();
    await expect(page.getByText('2 expenses')).toBeVisible();
    await page.getByRole('button', { name: 'Categories' }).click();
    dialog = page.getByRole('dialog', { name: 'Expense categories' });
    await dialog.getByLabel('New category').fill('Training');
    await dialog.getByRole('button', { name: 'Add category' }).click();
    await expect(dialog.getByText('Training')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Add expense' }).click();
    dialog = page.getByRole('dialog', { name: 'Add expense' });
    await dialog.getByLabel('Amount (USD)').fill('120');
    await dialog.getByLabel('Category').selectOption({ label: 'Training' });
    await dialog.getByLabel('Paid to (optional)').fill('Good Dog Academy');
    await dialog.getByRole('button', { name: 'Add expense' }).click();
    await expect(page.getByText('Added $120.00.')).toBeVisible();
    await page.getByLabel('Search').fill('academy');
    await expect(page.getByText('1 expense')).toBeVisible();
    await page.getByRole('button', { name: /^Edit / }).click();
    dialog = page.getByRole('dialog', { name: 'Edit expense' });
    await dialog.getByLabel('Amount (USD)').fill('135');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Changes saved.')).toBeVisible();
    await expect(page.getByText('$135.00 paid')).toBeVisible();
    await page.getByLabel('Search').fill('');
    await expect(page.getByText('3 expenses')).toBeVisible();
    const csv = await page.request.get('/api/v1/expenses/export?format=csv');
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(await csv.text()).toContain('Good Dog Academy');
    const pdf = await page.request.get('/api/v1/expenses/export?format=pdf');
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    await noSeriousA11yIssues(page);
    await shot(page, 'wallet-expenses', info.project.name);

    // Insurance with a renewal reminder that shows on the calendar.
    await page.getByRole('link', { name: 'Insurance & claims' }).click();
    await expect(
      page.getByText(/Only your insurance company can say what is covered/),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Add policy' }).click();
    dialog = page.getByRole('dialog', { name: 'Add a policy' });
    await dialog.getByLabel('Insurance company').fill('Acme Pet');
    await dialog.getByLabel('Policy number (optional)').fill('AP-2231');
    await dialog.getByLabel('Renewal date (optional)').fill(isoDaysFromNow(10));
    await dialog.getByLabel('Premium (optional)').fill('45.99');
    await dialog.getByLabel('Reimbursement rate % (optional)').fill('80');
    await dialog.getByRole('button', { name: 'Add policy' }).click();
    await expect(page.getByText('Added the Acme Pet policy for Biscuit.')).toBeVisible();
    await expect(page.getByText('Reminder 14 days before')).toBeVisible();
    await page.getByRole('button', { name: 'Start a claim' }).click();
    dialog = page.getByRole('dialog', { name: 'Start a claim' });
    await dialog.getByLabel('Short name').fill('Ear infection');
    await dialog.getByLabel('Amount claimed (optional)').fill('84.50');
    await dialog.getByRole('button', { name: 'Start claim' }).click();
    dialog = page.getByRole('dialog', { name: 'Ear infection' });
    await expect(dialog.getByText('An itemized invoice for the visit')).toBeVisible();
    await expect(dialog.getByText(/No documents for Biscuit yet/)).toBeVisible();
    await expect(dialog.getByText(/never submits a claim/).first()).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'wallet-claim', info.project.name);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText('Preparing')).toBeVisible();

    // Forecast pre-filled from the insurance premium.
    await page.getByRole('link', { name: 'Forecast' }).click();
    await page.getByRole('button', { name: 'Create forecast' }).click();
    await expect(page.getByText('Acme Pet premium', { exact: true })).toBeVisible();
    await expect(page.getByText('Estimate — not a guarantee of future costs.')).toBeVisible();
    await page.getByRole('button', { name: 'Add a cost' }).click();
    dialog = page.getByRole('dialog', { name: 'Add a cost' });
    await dialog.getByLabel('What it’s for').fill('Food');
    await dialog.getByLabel('Amount each time').fill('60');
    await dialog.getByLabel('Category').selectOption({ label: 'Food' });
    await dialog.getByRole('button', { name: 'Add to forecast' }).click();
    // A year: 12 premiums of $45.99, 12 months of food at $60 and the $450 dental estimate.
    await expect(page.getByRole('button', { name: 'Edit Food' })).toBeVisible();
    await expect(page.getByText('$1,721.88').first()).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'wallet-forecast', info.project.name);
  });

  test('Vet Bill Rescue: an estimate explained, questions for the vet, two estimates compared', async ({
    page,
  }, info) => {
    test.setTimeout(150_000);
    const { email } = await signUpAndSetUp(page, { name: 'Priya Shah', household: 'Shah home' });
    await addPet(page, 'Mochi');
    await setPlan(email, 'plus');
    // The dashboard links to both money areas and offers "Add expense".
    await page.goto('/dashboard');
    await expect(page.getByRole('link', { name: /spent this month/ })).toBeVisible();
    await page.getByRole('link', { name: 'Add expense' }).click();
    await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible();
    await page.keyboard.press('Escape');
    await nav(page, 'Vet Bill Rescue');
    await expect(
      page.getByText(/If your pet needs urgent care, don’t wait to compare costs/),
    ).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'vbr-home', info.project.name);

    async function addEstimate(clinic: string, lines: [string, string][], total: string) {
      await page.goto('/vet-bills/estimates/new');
      await page.getByLabel('Clinic or hospital').fill(clinic);
      for (const [i, [desc, amt]] of lines.entries()) {
        if (i > 0) await page.getByRole('button', { name: 'Add a line' }).click();
        await page.getByLabel(`Line ${i + 1}`, { exact: true }).fill(desc);
        await page.getByLabel('Amount', { exact: true }).nth(i).fill(amt);
      }
      await page.getByLabel('Total', { exact: true }).fill(total);
      await page.getByRole('button', { name: 'Save and explain' }).click();
      await expect(page).toHaveURL(/\/vet-bills\/estimates\/[0-9a-f-]{36}/);
    }

    await addEstimate(
      'Maple Animal Hospital',
      [
        ['Comprehensive exam', '65'],
        ['Dental cleaning', '380'],
        ['ZQX-12', '75'],
      ],
      '520',
    );
    await expect(page.getByText('The lines match the total')).toBeVisible();
    await page.getByRole('button', { name: 'Explain the charges' }).click();
    await expect(
      page.getByText(/This appears to be: Cleaning the teeth under anesthesia/),
    ).toBeVisible();
    await expect(page.getByText('Worth asking about')).toBeVisible();
    await expect(page.getByText(/Turn on AI processing in Privacy settings/)).toBeVisible();
    // Questions for the vet: suggested, plus one of the owner's own.
    await expect(
      page.getByText('Do you offer payment plans, or accept any financing options?'),
    ).toBeVisible();
    await page.getByLabel('Add your own question').fill('Can we book a weekday morning?');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: 'Save questions' }).click();
    await expect(page.getByText('Questions saved.')).toBeVisible();
    const summary = await page.request.get(
      `/api/v1/vet-estimates/${page.url().split('/').pop()}/summary`,
    );
    expect(summary.headers()['content-type']).toBe('application/pdf');
    await noSeriousA11yIssues(page);
    await shot(page, 'vbr-estimate', info.project.name);

    await addEstimate('Riverside Vet', [['Dental cleaning', '420']], '420');
    await page.goto('/vet-bills/compare');
    await page.getByLabel('Name (optional)').fill('Dental quotes');
    await page.getByRole('checkbox', { name: /Maple Animal Hospital/ }).check();
    await page.getByRole('checkbox', { name: /Riverside Vet/ }).check();
    await page.getByRole('button', { name: 'Compare side by side' }).click();
    await expect(page.getByRole('heading', { name: 'Dental quotes' })).toBeVisible();
    await expect(
      page.getByText('The lowest price is not necessarily medically equivalent.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('Only on some').first()).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'vbr-compare', info.project.name);
  });

  test('Free plan: Assistance Finder by ZIP and an application tracked to a follow-up', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const tag = `${Date.now().toString(36)}${info.project.name}`;
    await sql(
      (s) =>
        s`insert into public.financial_assistance_programs ${s({
          slug: `e2e-fund-${tag}`,
          name: `Helping Paws Fund ${tag}`,
          organization: 'Helping Paws',
          program_type: 'nonprofit_assistance',
          description: 'One-time grants toward urgent veterinary care.',
          website_url: 'https://example.org/helping-paws',
          coverage_scope: 'national',
          species: ['dog', 'cat'],
          application_requirements: 'Proof of income and a written estimate from your vet',
          source_urls: ['https://example.org/helping-paws'],
          status: 'active',
          last_verified_at: new Date(),
        })}`,
    );
    await signUpAndSetUp(page, { name: 'Sam Ortiz', household: 'Ortiz home' });
    await addPet(page, 'Pepper');

    await page.goto('/vet-bills');
    await expect(
      page.getByRole('heading', {
        name: /Estimates, comparisons and cost planning are part of Plus and Family/,
      }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Find financial help' }).first().click();
    await page.getByLabel('ZIP code').fill('0213');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText('Enter a 5-digit US ZIP code.')).toBeVisible();
    await page.getByLabel('ZIP code').fill('02139');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByRole('heading', { name: `Helping Paws Fund ${tag}` })).toBeVisible();
    await expect(
      page.getByText(/Funding, eligibility and availability change often/),
    ).toBeVisible();
    await expect(page.getByText(/GeoNames/)).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'vbr-assistance', info.project.name);

    const card = page
      .getByRole('listitem')
      .filter({ has: page.getByRole('heading', { name: `Helping Paws Fund ${tag}` }) });
    await card.getByRole('button', { name: 'Report a problem' }).click();
    const report = page.getByRole('dialog', { name: 'Report a problem with this listing' });
    await report.getByLabel('What’s wrong?').selectOption('wrong_contact');
    await report.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByText('Thanks — a person will check that listing.')).toBeVisible();

    await card.getByRole('button', { name: 'Save and track' }).click();
    await expect(page).toHaveURL(/\/vet-bills\/applications\/[0-9a-f-]{36}/);
    await expect(page.getByRole('heading', { name: `Helping Paws Fund ${tag}` })).toBeVisible();
    await page.getByLabel('Gather proof of income or benefits').check();
    await expect(page.getByText(/1 of \d+ done/)).toBeVisible();
    await page.getByLabel('Status').selectOption('submitted');
    await page.getByLabel('Date you applied', { exact: true }).fill(isoDaysFromNow(0));
    await page.getByLabel('Follow up on').fill(isoDaysFromNow(14));
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved.')).toBeVisible();
    await expect(page.getByText(/never sends an application/).first()).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'vbr-application', info.project.name);

    // The follow-up shows on the calendar and links back to the application.
    await page.goto(`/calendar?view=day&date=${isoDaysFromNow(14)}`);
    await expect(page.getByText(`Follow up: Helping Paws Fund ${tag}`).first()).toBeVisible();

    // The directory editor page doesn't exist for ordinary users.
    // The page streams, so check what is shown (and that the API refuses too).
    await page.goto('/admin/assistance');
    await expect(page.getByRole('heading', { name: 'We couldn’t find that page.' })).toBeVisible();
    expect((await page.request.get('/api/v1/admin/assistance/programs')).status()).toBe(404);
  });
});
