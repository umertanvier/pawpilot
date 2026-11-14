/**
 * Phase 4 journeys end to end: medications and dose logging, the calendar (recurring edits),
 * the reminder scheduler → in-app + push + email notifications (local test doubles), the private
 * calendar link, vaccinations and the health timeline with export.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signUpAndSetUp } from './support';

const NOTIFY = process.env.E2E_NOTIFY_URL ?? 'http://127.0.0.1:54397';
const CRON = process.env.CRON_SECRET ?? 'e2e-cron-secret';

test.use({ timezoneId: 'America/New_York' });

async function noSeriousA11yIssues(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}
const shot = (page: Page, name: string, project: string) =>
  page.screenshot({ path: `test-results/screens/${project}-${name}.png`, fullPage: true });

/** Local date and time in a zone, a few minutes ago (so a reminder made "now" is already due). */
function localNow(tz: string, minutesAgo = 1) {
  const d = new Date(Date.now() - minutesAgo * 60_000);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function setUpWithPet(page: Page, name = 'Avery Brooks') {
  await signUpAndSetUp(page, { name });
  await page.goto('/pets/new');
  await page.getByLabel('Name').fill('Biscuit');
  await page.getByRole('button', { name: 'Add pet' }).click();
  await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();
  const petId = page.url().split('/pets/')[1]!.split(/[?#]/)[0]!;
  return { petId };
}

async function householdZone(page: Page): Promise<string> {
  await page.goto('/calendar');
  const text = (await page.getByText(/household’s time zone \(/).textContent()) ?? '';
  return text.match(/\(([^)]+)\)/)![1]!.replace(/ /g, '_');
}

async function runScheduler(page: Page) {
  const r = await page.request.post('/api/internal/jobs', {
    headers: { authorization: `Bearer ${CRON}` },
  });
  expect(r.status()).toBe(200);
  return r.json();
}

const sameOrigin = (page: Page) => ({ origin: new URL(page.url()).origin });

test.describe('health and care', () => {
  test('medication: verbatim dose, schedule, log a dose, history, stop', async ({ page }, info) => {
    test.setTimeout(90_000);
    const { petId } = await setUpWithPet(page);
    const tz = await householdZone(page);
    await page.goto(`/pets/${petId}`);
    await page.getByRole('link', { name: 'Health and care' }).click();
    await expect(page.getByRole('heading', { name: 'Biscuit’s health' })).toBeVisible();
    await expect(page.getByText('Biscuit’s timeline is empty')).toBeVisible();
    await noSeriousA11yIssues(page);

    await page.getByRole('link', { name: 'Medications' }).first().click();
    await expect(page.getByText('Biscuit has no active medications')).toBeVisible();
    await page.getByRole('link', { name: 'Add medication' }).click();
    await expect(page.getByRole('heading', { name: 'Add a medication for Biscuit' })).toBeVisible();
    await noSeriousA11yIssues(page);
    // Required fields.
    await page.getByRole('button', { name: 'Add medication' }).click();
    await expect(page.getByText(/Enter the dose exactly as written/)).toBeVisible();

    const now = localNow(tz);
    await page.getByLabel('Name and strength').fill('Apoquel 16 mg');
    await page
      .getByLabel('Dose — exactly as written on the label')
      .fill('½ tablet — crush into food');
    await page.getByLabel('How often — exactly as written').fill('Twice daily with food');
    await page.getByLabel('Time 1').fill(now.time);
    await page.getByRole('button', { name: 'Add a time' }).click();
    await expect(page.getByLabel('Time 2')).toHaveValue('20:00');
    await page.getByLabel('First dose on').fill(now.date);
    await shot(page, 'medication-form', info.project.name);
    await page.getByRole('button', { name: 'Add medication' }).click();

    await expect(page.getByRole('heading', { name: 'Apoquel 16 mg', level: 1 })).toBeVisible();
    await expect(page.getByText('½ tablet — crush into food')).toBeVisible();
    await expect(page.getByText('Entered by your household').first()).toBeVisible();
    const doses = page.getByRole('region', { name: 'Doses' });
    await doses.getByRole('button', { name: 'Given' }).first().click();
    await expect(doses.getByText('Done').first()).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Dose history' })
        .getByText('Given', { exact: true })
        .first(),
    ).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'medication', info.project.name);

    // Export of the dose history.
    const csv = await page.request.get(
      `${page
        .url()
        .split('?')[0]!
        .replace(
          /\/pets\/.*\/health\/medications\//,
          '/api/v1/medications/',
        )}/adherence?from=${now.date}&to=${now.date}&format=csv`,
    );
    expect(csv.status()).toBe(200);
    expect(await csv.text()).toContain('"Given"');

    // Stop it: reminders end, history stays.
    await page.getByRole('button', { name: 'Stop medication' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Stop medication' }).click();
    await expect(page.getByText(/^Stopped/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restart' })).toBeVisible();
  });

  test('calendar, scheduler → notifications (in-app, push, email), recurring edits, calendar link', async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    const { petId } = await setUpWithPet(page, 'Sam Rivera');
    const tz = await householdZone(page);
    const token = `ExponentPushToken[e2e${Date.now()}${info.project.name}]`;
    const reg = await page.request.post('/api/v1/push-tokens', {
      headers: sameOrigin(page),
      data: { token, platform: 'ios', deviceName: 'Sam’s iPhone' },
    });
    expect(reg.status()).toBe(201);

    // A repeating reminder that is due right now.
    const now = localNow(tz);
    await page.goto('/calendar');
    await page.waitForLoadState('networkidle');
    await noSeriousA11yIssues(page);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: /Reminder or event/ }).click();
    const form = page.getByRole('dialog', { name: 'Add a reminder or event' });
    await form.getByLabel('What').fill('Ear drops');
    await form.getByLabel('Date').fill(now.date);
    await form.getByLabel('Time').fill(now.time);
    await form.getByLabel('How often').selectOption('daily');
    await shot(page, 'event-form', info.project.name);
    await form.getByRole('button', { name: 'Add to calendar' }).click();
    await expect(form).toBeHidden();

    // An appointment tomorrow.
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await page.getByRole('button', { name: /Appointment/ }).click();
    const appt = page.getByRole('dialog', { name: 'Add an appointment' });
    await appt.getByLabel('Title').fill('Annual exam');
    await appt.getByLabel('Date').fill(addDays(now.date, 1));
    await appt.getByLabel('Time').fill('10:30');
    await appt.getByRole('button', { name: 'Add appointment' }).click();
    await expect(appt).toBeHidden();

    // The scheduler runs (every minute in production) and sends the due reminder.
    await runScheduler(page);
    const pushes = (await (await page.request.get(`${NOTIFY}/__test/push`)).json()) as {
      to: string;
      title: string;
    }[];
    expect(pushes.filter((p) => p.to === token).map((p) => p.title)).toContain(
      'Ear drops — Biscuit',
    );
    const emails = (await (await page.request.get(`${NOTIFY}/__test/emails`)).json()) as {
      subject: string;
      text: string;
    }[];
    expect(emails.some((e) => e.subject === 'Ear drops — Biscuit')).toBe(true);
    // Running it again sends nothing new.
    await runScheduler(page);
    const again = (await (await page.request.get(`${NOTIFY}/__test/push`)).json()) as {
      to: string;
    }[];
    expect(again.filter((p) => p.to === token)).toHaveLength(1);

    await page.goto('/dashboard');
    await expect(page.locator('a[aria-label="Notifications, 1 unread"]:visible')).toBeVisible();
    await page.locator('a[aria-label^="Notifications"]:visible').click();
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: /Ear drops — Biscuit/ })).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'notifications', info.project.name);
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByText('Done', { exact: true }).first()).toBeVisible();
    await expect(page.locator('a[aria-label="Notifications"]:visible')).toBeVisible();

    // Month view shows both; edit only tomorrow's ear drops.
    await page.goto(`/calendar?date=${now.date}`);
    // Desktop shows titles in each day cell; phones show one dot per item and a tap opens the day.
    if (info.project.name === 'mobile') {
      await expect(page.getByRole('button', { name: /^Open / }).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /: [12] items?$/ }).first()).toBeVisible();
    } else {
      await expect(page.getByRole('button', { name: /Annual exam/ }).first()).toBeVisible();
    }
    await shot(page, 'calendar-month', info.project.name);
    const tomorrow = addDays(now.date, 1);
    await page.goto(`/calendar?view=day&date=${tomorrow}`);
    await page
      .getByRole('button', { name: /Ear drops/ })
      .first()
      .click();
    const item = page.getByRole('dialog');
    await item.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('dialog', { name: 'Edit event' });
    await expect(edit.getByLabel('Change only this one')).toBeChecked();
    await edit.getByLabel('What').fill('Ear drops (half dose)');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByRole('button', { name: /Ear drops \(half dose\)/ })).toBeVisible();
    await page.goto(`/calendar?view=day&date=${addDays(now.date, 2)}`);
    await expect(page.getByRole('button', { name: /^Ear drops/ })).toBeVisible();
    await expect(page.getByText('Ear drops (half dose)')).toHaveCount(0);
    await shot(page, 'calendar-day', info.project.name);

    // Today on the dashboard.
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await expect(page.getByText('Ear drops').first()).toBeVisible();

    // Notification settings + private calendar link.
    await page.goto('/settings/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    await expect(page.getByText('Sam’s iPhone')).toBeVisible();
    await page.getByLabel('Use quiet hours').check();
    await expect(page.getByLabel('From')).toHaveValue('22:00');
    await noSeriousA11yIssues(page);
    await page.getByRole('button', { name: 'Make a calendar link' }).click();
    const url = (await page.locator('code').textContent())!;
    expect(url).toMatch(/\/api\/v1\/calendar\/feed\/[A-Za-z0-9_-]{40,}/);
    await shot(page, 'notification-settings', info.project.name);
    const ics = await page.request.get(url);
    expect(ics.headers()['content-type']).toMatch(/text\/calendar/);
    const body = await ics.text();
    expect(body).toContain('BEGIN:VCALENDAR');
    expect(body).toContain('Annual exam');
    await page.getByRole('button', { name: 'Turn off' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByRole('button', { name: 'Make a calendar link' })).toBeVisible();
    expect((await page.request.get(url)).status()).toBe(404);
    void petId;
  });

  test('vaccinations and the health timeline: provenance, search, export', async ({
    page,
  }, info) => {
    test.setTimeout(90_000);
    const { petId } = await setUpWithPet(page, 'Riley Chen');
    await page.goto(`/pets/${petId}/health?tab=vaccinations`);
    await page.getByRole('button', { name: 'Add vaccination' }).click();
    const dlg = page.getByRole('dialog', { name: 'Add a vaccination' });
    await dlg.getByLabel('Vaccine').fill('Rabies');
    await dlg.getByLabel('Date given').fill('2025-01-10');
    await dlg.getByLabel('Next due (optional)').fill('2028-01-10');
    await dlg.getByRole('button', { name: 'Add vaccination' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.getByText(/Next due Jan 10, 2028/)).toBeVisible();
    await expect(page.getByText('(date you entered)')).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'vaccinations', info.project.name);

    await page.getByRole('link', { name: 'Timeline' }).click();
    await page.getByRole('button', { name: 'Add record' }).click();
    const rec = page.getByRole('dialog', { name: 'Add a health record' });
    await rec.getByLabel('Type').selectOption('observation');
    await rec.getByLabel('Title').fill('Limping on left hind leg');
    await rec.getByRole('button', { name: 'Add record' }).click();
    await expect(rec).toBeHidden();
    await expect(page.getByText('Limping on left hind leg')).toBeVisible();
    await expect(page.getByText('Rabies')).toBeVisible();
    // Open, edit, see the edit history.
    await page.getByRole('button', { name: /Limping on left hind leg/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('Limping on left hind leg (better)');
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await page.getByRole('button', { name: /Limping on left hind leg \(better\)/ }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Edit history/ })
      .click();
    await expect(page.getByRole('region', { name: 'Edit history' })).toContainText(
      'Limping on left hind leg',
    );
    await page.keyboard.press('Escape');

    await page.getByLabel('Search').fill('limping');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page.getByText('1 entry matches your filters')).toBeVisible();
    await shot(page, 'timeline', info.project.name);
    const csv = await page.request.get(`/api/v1/timeline?petId=${petId}&format=csv`);
    expect(await csv.text()).toContain('Limping on left hind leg (better)');
    const pdf = await page.request.get(`/api/v1/timeline?petId=${petId}&format=pdf`);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
  });
});
