/**
 * Smoke test for the PHONE APP's screens, run in a phone-size browser from the app's web build
 * (`expo export --platform web`). It signs in through the app's own sign-in screen, then opens
 * every Phase 6 and Phase 7 screen and fails on any crash, uncaught error or error banner. It does not
 * replace a test on a real iPhone/Android (native pickers, share sheet, notifications).
 *
 * Run: build the app for web into a folder, then
 *   MOBILE_WEB_DIR=<folder> bash e2e/run.sh e2e/mobile-web.spec.ts --project=mobile
 * The web build must point at http://localhost:9300 (API) and http://localhost:9300/sb (auth):
 *   EXPO_PUBLIC_SUPABASE_URL=http://localhost:9300/sb EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=e2e-publishable-key \
 *   EXPO_PUBLIC_API_BASE_URL=http://localhost:9300 npx expo export --platform web --output-dir <folder>
 */
import { expect, test, type Page } from '@playwright/test';
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import postgres from 'postgres';
import { PASSWORD, signUpAndSetUp } from './support';

const DIR = process.env.MOBILE_WEB_DIR;
const APP = 'http://localhost:9300';
const NEXT = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
const MOCK = process.env.E2E_MOCK_URL ?? 'http://127.0.0.1:54399';

test.skip(!DIR, 'Set MOBILE_WEB_DIR to the phone app’s web build to run this.');
test.use({ timezoneId: 'America/New_York' });

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

/** One origin for the app build, the API (→ Next.js) and auth (→ the Supabase stand-in). */
let server: http.Server;
test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', APP);
    const forward = (target: string) => {
      const up = http.request(
        target,
        { method: req.method, headers: { ...req.headers, host: new URL(target).host } },
        (r) => {
          res.writeHead(r.statusCode ?? 502, r.headers);
          r.pipe(res);
        },
      );
      up.on('error', () => res.writeHead(502).end());
      req.pipe(up);
    };
    if (url.pathname.startsWith('/sb/'))
      return forward(`${MOCK}${url.pathname.slice(3)}${url.search}`);
    if (url.pathname.startsWith('/api/')) return forward(`${NEXT}${url.pathname}${url.search}`);
    const file = path.join(DIR!, url.pathname);
    const ok =
      file.startsWith(DIR!) &&
      (await stat(file)
        .then((s) => s.isFile())
        .catch(() => false));
    const target = ok ? file : path.join(DIR!, 'index.html');
    res.writeHead(200, {
      'content-type': TYPES[path.extname(target)] ?? 'application/octet-stream',
    });
    res.end(await readFile(target));
  });
  await new Promise<void>((r) => server.listen(9300, r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

async function sql<T>(fn: (s: postgres.Sql) => Promise<T>): Promise<T> {
  const s = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    return await fn(s);
  } finally {
    await s.end();
  }
}

/** Opens a screen of the app and fails on crashes, uncaught errors and error banners. */
/** In-app navigation (faster than a full reload, which also works since Phase 7). */
async function go(page: Page, route: string) {
  await page.evaluate((r) => {
    window.history.pushState({}, '', r);
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, route);
}

async function visit(
  page: Page,
  route: string,
  expectText: string | RegExp,
  errors: string[],
  shotName: string,
  project: string,
) {
  await go(page, route);
  await expect(
    page.getByText(expectText).first(),
    `${route} didn’t show “${expectText}”`,
  ).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  expect(errors, `errors on ${route}`).toEqual([]);
  await expect(page.getByText(/Something went wrong|appear to be offline/)).toHaveCount(0);
  await page.screenshot({
    path: `test-results/screens/${project}-app-${shotName}.png`,
    fullPage: true,
  });
}

test('phone app: every Pet Wallet and Vet Bill Rescue screen opens without errors', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  // An account and a household (website flow), on the Family plan, with a pet.
  const { email } = await signUpAndSetUp(page, { name: 'Robin Park', household: 'Park home' });
  await sql(
    (
      s,
    ) => s`update public.subscriptions x set plan_code = 'family', current_period_end = now() + interval '30 days'
                     from public.households h join auth.users u on u.id = h.owner_id where x.household_id = h.id and u.email = ${email}`,
  );
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill('Mochi');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Mochi', level: 1 })).toBeVisible();
  const petId = page.url().split('/pets/')[1]!.split(/[?#]/)[0]!;

  // Some data to show, through the API (signed in with the website's cookie).
  const h = { origin: NEXT };
  const post = async (p: string, data: unknown) => {
    const r = await page.request.post(`/api/v1${p}`, { headers: h, data });
    expect(r.status(), `${p}: ${await r.text()}`).toBeLessThan(300);
    return r.json();
  };
  const cats = (await (await page.request.get('/api/v1/expense-categories')).json()).data as {
    id: string;
    slug: string;
  }[];
  const cat = (slug: string) => cats.find((c) => c.slug === slug)!.id;
  const today = new Date().toISOString().slice(0, 10);
  await post('/expenses', {
    petId,
    amountCents: 8450,
    spentOn: today,
    categoryId: cat('vet_visits'),
    provider: 'Maple Animal Hospital',
    description: 'Ear recheck',
  });
  const policy = await post('/insurance/policies', {
    petId,
    insurerName: 'Acme Pet',
    policyNumber: 'AP-1',
    premiumCents: 4599,
    premiumInterval: 'monthly',
  });
  const claim = await post('/insurance/claims', {
    petId,
    policyId: policy.id,
    title: 'Ear infection',
    claimedAmountCents: 8450,
  });
  const est = await post('/vet-estimates', {
    petId,
    docKind: 'estimate',
    clinicName: 'Maple Animal Hospital',
    totalCents: 52000,
    items: [
      { description: 'Dental cleaning', amountCents: 38000 },
      { description: 'Comprehensive exam', amountCents: 6500 },
      { description: 'ZQX-12', amountCents: 7500 },
    ],
  });
  const est2 = await post('/vet-estimates', {
    petId,
    docKind: 'estimate',
    clinicName: 'Riverside Vet',
    totalCents: 42000,
    items: [{ description: 'Dental cleaning', amountCents: 42000 }],
  });
  await post(`/vet-estimates/${est.id}/analysis`, { useAi: false });
  const cmp = await post('/estimate-comparisons', {
    petId,
    title: 'Dental quotes',
    estimateIds: [est.id, est2.id],
  });
  await post('/forecasts', { name: 'Household forecast', horizonMonths: 12, prefill: true });
  await post('/cost-cases', { petId, title: 'Dental', estimateId: est.id });
  const tag = `${Date.now().toString(36)}`;
  const [program] = await sql(
    (s) =>
      s<{ id: string }[]>`insert into public.financial_assistance_programs ${s({
        slug: `app-smoke-${tag}`,
        name: `Helping Paws Fund ${tag}`,
        organization: 'Helping Paws',
        program_type: 'nonprofit_assistance',
        description: 'One-time grants toward urgent veterinary care.',
        website_url: 'https://example.org/helping-paws',
        coverage_scope: 'national',
        species: ['dog', 'cat'],
        application_requirements: 'Proof of income',
        source_urls: ['https://example.org/helping-paws'],
        status: 'active',
        last_verified_at: new Date(),
      })} returning id`,
  );
  const app = await post('/assistance/applications', { programId: program!.id, petId });

  // Now the phone app (web build), signed in through its own sign-in screen.
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|DevTools|was preloaded|font/i.test(m.text()))
      errors.push(m.text());
  });
  await page.goto(APP);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Good (morning|afternoon|evening)|Mochi/).first()).toBeVisible({
    timeout: 20_000,
  });

  const p = info.project.name;
  await visit(page, '/wallet', 'Spent in the last 12 months', errors, 'wallet', p);
  await visit(page, '/expenses', 'Ear recheck', errors, 'expenses', p);
  await visit(page, '/expense-form', 'Is this paid or expected?', errors, 'expense-form', p);
  await visit(page, '/insurance', 'Acme Pet', errors, 'insurance', p);
  await visit(page, '/policy-form', 'Insurance company', errors, 'policy-form', p);
  await visit(page, `/claim/${claim.id}`, 'Checklist', errors, 'claim', p);
  await visit(page, '/claim-form', 'Short name', errors, 'claim-form', p);
  await visit(page, '/forecast', 'Acme Pet premium', errors, 'forecast', p);
  await visit(page, '/vet-bills', /urgent care/, errors, 'vet-bills', p);
  await visit(page, '/estimate/new', 'Type it in yourself', errors, 'estimate-new', p);
  await visit(page, `/estimate/${est.id}`, 'What each charge is', errors, 'estimate', p);
  await expect(page.getByText(/This appears to be: Cleaning the teeth/)).toBeVisible();
  await visit(page, `/estimate/new?id=${est.id}`, 'Lines and totals', errors, 'estimate-edit', p);
  await visit(page, '/compare', 'Dental quotes', errors, 'compare', p);
  await visit(page, `/comparison/${cmp.id}`, 'Only on some', errors, 'comparison', p);
  await visit(page, '/assistance', 'ZIP code', errors, 'assistance', p);
  await page.getByLabel('ZIP code').fill('02139');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText(`Helping Paws Fund ${tag}`)).toBeVisible();
  await visit(page, '/applications', `Helping Paws Fund ${tag}`, errors, 'applications', p);
  await visit(page, `/application/${app.id}`, /Checklist/, errors, 'application', p);
  await visit(page, '/costs', 'Left for you to pay', errors, 'costs', p);

  // One real action from the phone screens: add an expense through the app's form.
  await go(page, '/expense-form');
  await page.getByLabel('Amount (USD)').fill('25');
  await page.getByLabel('What it was for (optional)').fill('Chew toys');
  await page.getByRole('button', { name: 'Add expense' }).click();
  await expect
    .poll(
      async () => (await (await page.request.get(`${NEXT}/api/v1/expenses?q=chew`)).json()).total,
    )
    .toBe(1);
  expect(errors).toEqual([]);
});

test('phone app: every Phase 7 screen opens without errors; the emergency card opens offline', async ({
  page,
  context,
}, info) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndSetUp(page, { name: 'Robin Park', household: 'Park home' });
  await sql(
    (
      s,
    ) => s`update public.subscriptions x set plan_code = 'plus', current_period_end = now() + interval '30 days'
               from public.households h join auth.users u on u.id = h.owner_id where x.household_id = h.id and u.email = ${email}`,
  );
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill('Mochi');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Mochi', level: 1 })).toBeVisible();
  const petId = page.url().split('/pets/')[1]!.split(/[?#]/)[0]!;
  const h = { origin: NEXT };
  expect(
    (
      await page.request.patch(`/api/v1/pets/${petId}`, {
        headers: h,
        data: { allergies: ['Chicken'] },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.patch(`/api/v1/pets/${petId}/emergency-card`, {
        headers: h,
        data: { emergencyContacts: [{ name: 'Sam Lee', phone: '555-0101', relation: 'Neighbor' }] },
      })
    ).status(),
  ).toBe(200);
  const prep = await (
    await page.request.post('/api/v1/vet-visit-preps', {
      headers: h,
      data: { petId, title: 'Ear recheck' },
    })
  ).json();

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|DevTools|was preloaded|font/i.test(m.text()))
      errors.push(m.text());
  });
  await page.goto(APP);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Good (morning|afternoon|evening)|Mochi/).first()).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('In an emergency')).toBeVisible();

  const p = info.project.name;
  await visit(
    page,
    `/pet/${petId}/emergency-card`,
    'Sam Lee (Neighbor) · 555-0101',
    errors,
    'emergency-card',
    p,
  );
  await visit(page, `/pet/${petId}/passport`, 'Choose what to include', errors, 'passport', p);
  await visit(page, `/pet/${petId}/vet-visit`, 'Start a new summary', errors, 'vet-visit', p);
  await visit(page, `/prep/${prep.id}`, 'Questions for the vet', errors, 'prep', p);
  await visit(page, `/pet/${petId}/lost-pet`, 'Act quickly', errors, 'lost-pet', p);
  await visit(page, `/pet/${petId}/checklists`, 'Start a checklist', errors, 'checklists', p);
  await page.getByRole('button', { name: 'Start checklist' }).click();
  await expect(page.getByText('Adult dog checklist')).toBeVisible();
  await page.getByRole('checkbox', { name: /Set up the Emergency Pet Card/ }).click();
  await expect(page.getByText('1 of 10 done')).toBeVisible();
  await visit(page, '/search', 'Search for', errors, 'search', p);
  await page.getByLabel('Search for').fill('mochi');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(/^Pets · Mochi/).first()).toBeVisible();
  await visit(page, '/privacy', 'Download my data', errors, 'privacy', p);
  await visit(page, '/plan', 'Your plan: Plus', errors, 'plan', p);
  await expect(page.getByText('Purchases aren’t available in this version')).toBeVisible();
  await expect(page.getByText(/^Pets: 1 of 3$/)).toBeVisible();
  await visit(page, '/help', 'Help articles', errors, 'help', p);
  await visit(page, '/help-article?slug=lost-pet', 'No tracking', errors, 'help-article', p);
  expect(errors).toEqual([]);

  // Opening a link while the app is starting (a full reload) lands on that screen, not Home.
  await page.goto(`${APP}/pet/${petId}/checklists`);
  await expect(page.getByText('Adult dog checklist')).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe(`/pet/${petId}/checklists`);

  // The card was saved on the "phone" when it opened; with no connection it still opens.
  // (The browser build downloads each screen's code on first visit, so open it once online after
  // the reload — the phone apps ship all screens inside the app.)
  await go(page, `/pet/${petId}/emergency-card`);
  await expect(page.getByText('Sam Lee (Neighbor) · 555-0101')).toBeVisible();
  await go(page, '/search');
  await context.setOffline(true);
  await go(page, `/pet/${petId}/emergency-card`);
  await expect(page.getByText('You’re offline')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Sam Lee (Neighbor) · 555-0101')).toBeVisible();
  await expect(page.getByText('Allergy: Chicken')).toBeVisible();
  await page.screenshot({
    path: `test-results/screens/${p}-app-emergency-card-offline.png`,
    fullPage: true,
  });
  await context.setOffline(false);
});
