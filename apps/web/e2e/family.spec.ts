/**
 * Phase 5 journeys end to end: inviting people (plan limit, email at the local stand-in, the
 * signed-out invitation page, a brand-new account accepting), per-pet permissions, care tasks
 * with assignment and completion, the responsibility matrix, Sitter Mode (window, instructions,
 * the sitter's screen, ending early), handover reports with a passcode share link, the activity
 * feed and transferring ownership.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import postgres from 'postgres';
import { PASSWORD, lastEmail, signUpAndSetUp } from './support';

const NOTIFY = process.env.E2E_NOTIFY_URL ?? 'http://127.0.0.1:54397';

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

/** Puts the signed-up owner's household on a plan (what the app stores do in production). */
async function setPlan(ownerEmail: string, plan: 'free' | 'plus' | 'family') {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    await sql`update public.subscriptions s set plan_code = ${plan}, current_period_end = now() + interval '30 days'
              from public.households h join auth.users u on u.id = h.owner_id
             where s.household_id = h.id and u.email = ${ownerEmail}`;
  } finally {
    await sql.end();
  }
}

/** The invitation link from the most recent email sent to `to` (local Resend stand-in). */
async function inviteLinkFor(page: Page, to: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const res = await page.request.get(`${NOTIFY}/__test/emails`);
    const list = (await res.json()) as { to: string[]; text: string }[];
    const m = list.filter((e) => e.to.includes(to)).pop();
    const link = m?.text.match(/https?:\/\/\S+\/invite\/[A-Za-z0-9_-]+/)?.[0];
    if (link) return new URL(link).pathname;
    await page.waitForTimeout(150);
  }
  throw new Error(`No invitation email for ${to}`);
}

/** A brand-new person follows an invitation link signed out, creates an account and accepts. */
async function joinViaLink(browser: Browser, link: string, name: string, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: /invited you to help care for Biscuit/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Create a free account' }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=/);
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('I’m 18 or older.').check();
  await page.getByRole('checkbox', { name: /I agree to the Terms/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const mail = await lastEmail(page, email, 'signup');
  await page.goto(`/auth/confirm?token_hash=${mail.tokenHash}&type=email&next=/welcome`);
  // No household of their own yet → the welcome screen leads with the invitation.
  await expect(page.getByRole('heading', { name: 'You’ve been invited' })).toBeVisible();
  await page.getByRole('button', { name: 'Accept' }).click();
  return { ctx, page };
}

const localInput = (minutesFromNow: number) => {
  const d = new Date(Date.now() + minutesFromNow * 60_000);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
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
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

test.describe('family & caregivers', () => {
  test('invite a caregiver: plan limit, email link, new account, permissions, a task done, activity', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(150_000);
    const { email: ownerEmail } = await signUpAndSetUp(page, {
      name: 'Avery Brooks',
      household: 'Lakeside',
    });
    await page.goto('/pets/new');
    await page.getByLabel('Name').fill('Biscuit');
    await page.getByRole('button', { name: 'Add pet' }).click();
    await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();

    // Free plan: one seat, so inviting is refused with a plain explanation.
    await page.goto('/family');
    await expect(page.getByRole('heading', { name: 'Family & Caregivers' })).toBeVisible();
    await expect(page.getByText('1 of 1 seat used on the Free plan')).toBeVisible();
    await noSeriousA11yIssues(page);
    await shot(page, 'family-people-empty', info.project.name);
    await page.getByRole('button', { name: 'Invite someone' }).click();
    await expect(page.getByText('Every seat on the Free plan is taken.')).toBeVisible();
    const careEmail = `care.${Date.now()}@example.com`;
    await page.getByLabel('Their email').fill(careEmail);
    await page.getByRole('radio', { name: /Caregiver/ }).check();
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(/plan allows 1 household member/)).toBeVisible();
    await page.keyboard.press('Escape');

    // Family plan: the invitation goes out by email and the link is shown too.
    await setPlan(ownerEmail, 'family');
    await page.reload();
    await expect(page.getByText('1 of 8 seats used on the Family plan')).toBeVisible();
    await page.getByRole('button', { name: 'Invite someone' }).click();
    await page.getByLabel('Their email').fill(careEmail);
    await page.getByRole('radio', { name: /Caregiver/ }).check();
    await page
      .getByLabel('A note for them (optional)')
      .fill('Breakfast and the evening walk, please.');
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(`Invitation sent to ${careEmail}`)).toBeVisible();
    await expect(page.getByText(/\/invite\//)).toBeVisible();
    await shot(page, 'family-invite-sent', info.project.name);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText('Waiting for a reply')).toBeVisible();
    const link = await inviteLinkFor(page, careEmail);

    // The invited person: signed-out preview → new account → accept from the welcome screen.
    const care = await joinViaLink(browser, link, 'Sam Rivera', careEmail);
    await expect(care.page).toHaveURL(/\/dashboard/);
    await expect(care.page.getByText('You’ve joined Lakeside.')).toBeVisible();
    await care.page.goto('/family');
    // Caregivers see names, never emails, and can't invite.
    await expect(care.page.getByText('Avery Brooks')).toBeVisible();
    await expect(care.page.getByText(ownerEmail)).toHaveCount(0);
    await expect(care.page.getByRole('button', { name: 'Invite someone' })).toHaveCount(0);
    // The link is single-use.
    await care.page.goto(link);
    await expect(care.page.getByText('This invitation has already been used.')).toBeVisible();

    // Owner: the member appears with caregiver defaults; tighten and loosen permissions.
    await page.reload();
    await expect(page.getByText('Sam Rivera')).toBeVisible();
    await expect(page.getByText(careEmail)).toBeVisible();
    await expect(page.getByText('Biscuit: sees health, logs care')).toBeVisible();
    await page.getByRole('button', { name: 'Permissions' }).click();
    await page.getByRole('checkbox', { name: 'See health details — Biscuit' }).uncheck();
    await page.getByRole('button', { name: 'Save permissions' }).click();
    await expect(page.getByText('Permissions for Sam Rivera were saved.')).toBeVisible();
    await expect(page.getByText('Biscuit: profile only, logs care')).toBeVisible();
    await page.getByRole('button', { name: 'Permissions' }).click();
    await page.getByRole('checkbox', { name: 'See health details — Biscuit' }).check();
    await page.getByRole('button', { name: 'Save permissions' }).click();
    await expect(page.getByText('Biscuit: sees health, logs care')).toBeVisible();

    // A care task assigned to Sam: it shows for Sam, who marks it done with a note.
    await page.goto('/family/tasks');
    await page.getByRole('button', { name: 'New task' }).click();
    await page.getByLabel('What needs doing').fill('Breakfast');
    await page.getByLabel('How to do it (optional)').fill('One cup of kibble, fresh water.');
    await page.getByLabel('Time', { exact: true }).fill('07:30');
    await page.getByRole('checkbox', { name: 'Sam Rivera' }).check();
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByText('“Breakfast” was added.')).toBeVisible();
    await expect(page.getByText('Assigned to Sam Rivera')).toBeVisible();
    await shot(page, 'family-tasks', info.project.name);
    await page.getByRole('button', { name: 'Matrix' }).click();
    await expect(page.getByRole('heading', { name: 'Who does what' })).toBeVisible();
    await expect(page.getByRole('row', { name: /Breakfast/ })).toBeVisible();
    await shot(page, 'family-matrix', info.project.name);
    await noSeriousA11yIssues(page);

    await care.page.goto('/family/tasks');
    await care.page.getByRole('button', { name: /Breakfast/ }).click();
    await expect(care.page.getByRole('heading', { name: 'Breakfast' })).toBeVisible();
    await expect(care.page.getByText('One cup of kibble, fresh water.')).toBeVisible();
    await care.page.getByLabel('Note (optional)').fill('Ate everything');
    await care.page.getByRole('button', { name: 'Mark done' }).click();
    await expect(care.page.getByText('“Breakfast” marked done.')).toBeVisible();
    await expect(care.page.getByText('“Ate everything”')).toBeVisible();
    await expect(care.page.getByRole('button', { name: 'Edit' })).toHaveCount(0); // caregivers can't edit tasks

    // Owner sees it in the activity feed, and the owner-only "Members" filter works.
    await page.goto('/family/activity');
    await expect(page.getByText(/Sam Rivera.*completed a task for Biscuit/)).toBeVisible();
    await page.getByLabel('What').selectOption('member.');
    await expect(page.getByText(/joined the household/)).toBeVisible();
    await expect(page.getByText(/completed a task/)).toHaveCount(0);
    await shot(page, 'family-activity', info.project.name);

    // Remove Sam: access ends at once.
    await page.goto('/family');
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByRole('button', { name: 'Remove access', exact: true }).click();
    await expect(page.getByText('Sam Rivera no longer has access.')).toBeVisible();
    await care.page.goto('/dashboard');
    await expect(care.page).toHaveURL(/\/welcome/);
    await care.ctx.close();
  });

  test('Sitter Mode: window, instructions, sitter screen, task done, ended early; handover share link', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(150_000);
    const { email: ownerEmail } = await signUpAndSetUp(page, {
      name: 'Avery Brooks',
      household: 'Lakeside',
    });
    await setPlan(ownerEmail, 'family');
    await page.goto('/pets/new');
    await page.getByLabel('Name').fill('Biscuit');
    await page.getByRole('button', { name: 'Add pet' }).click();
    await expect(page.getByRole('heading', { name: 'Biscuit', level: 1 })).toBeVisible();

    // Invite a sitter whose window opened an hour ago and runs two days.
    await page.goto('/family');
    await page.getByRole('button', { name: 'Invite someone' }).click();
    const sitterEmail = `sitter.${Date.now()}@example.com`;
    await page.getByLabel('Their email').fill(sitterEmail);
    await page.getByRole('radio', { name: /Pet sitter/ }).check();
    await page.getByLabel('Access starts').fill(localInput(-60));
    await page.getByLabel('Access ends').fill(localInput(2 * 24 * 60));
    await page
      .getByRole('checkbox', { name: 'Let the sitter see medications and health details' })
      .check();
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await expect(page.getByText(`Invitation sent to ${sitterEmail}`)).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    const link = await inviteLinkFor(page, sitterEmail);
    const sitter = await joinViaLink(browser, link, 'Jordan Lee', sitterEmail);
    await expect(sitter.page).toHaveURL(/\/sitter/);
    await expect(sitter.page.getByRole('heading', { name: 'Sitting for Lakeside' })).toBeVisible();
    await expect(sitter.page.getByText('The owner hasn’t written instructions yet.')).toBeVisible();

    // Owner writes instructions and a sitter-only task.
    await page.goto('/family/sitter');
    await expect(page.getByText('Sitting now')).toBeVisible();
    await page.getByRole('button', { name: 'Instructions' }).click();
    await page.getByLabel('Feeding').fill('One cup at 7am and 6pm. Food is in the pantry.');
    await page.getByLabel('How to reach you').fill('Text 555-0199 any time.');
    await page.getByRole('button', { name: 'Save instructions' }).click();
    await expect(page.getByText('Instructions were saved.')).toBeVisible();
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByRole('heading', { name: 'A task for Jordan Lee' })).toBeVisible();
    await page.getByLabel('What needs doing').fill('Evening walk');
    await page.getByRole('combobox', { name: 'Kind' }).selectOption('walking');
    await page.getByLabel('Time', { exact: true }).fill('18:00');
    await page.getByRole('checkbox', { name: /Jordan Lee/ }).check();
    await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByText('The sitter task was added.')).toBeVisible();
    await shot(page, 'family-sitter', info.project.name);
    await noSeriousA11yIssues(page);

    // The sitter's screen has it all; they mark the walk done.
    await sitter.page.reload();
    await expect(
      sitter.page.getByText('One cup at 7am and 6pm. Food is in the pantry.'),
    ).toBeVisible();
    await expect(sitter.page.getByText('Text 555-0199 any time.')).toBeVisible();
    await expect(sitter.page.getByText('Evening walk')).toBeVisible();
    await shot(sitter.page, 'sitter-home', info.project.name);
    await noSeriousA11yIssues(sitter.page);
    await sitter.page.getByLabel('Note (optional)').fill('Lovely walk');
    await sitter.page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sitter.page.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
    await page.goto('/family/tasks');
    await page.getByRole('button', { name: /Evening walk/ }).click();
    await expect(page.getByText('Jordan Lee ·')).toBeVisible();
    await expect(page.getByText('“Lovely walk”')).toBeVisible();
    await page.keyboard.press('Escape');
    // Sitters never see the people tab, nor edit anything.
    await sitter.page.goto('/family');
    await expect(sitter.page).toHaveURL(/\/sitter/);

    // Handover report with a passcode share link, opened signed-out in a fresh browser.
    await page.goto('/family/handover');
    await page.getByRole('button', { name: 'New report' }).click();
    await page.getByLabel('Title').fill('Thanksgiving week');
    await page.getByLabel('Your notes for other notes').fill('Spare key under the blue pot.');
    await page.getByRole('button', { name: 'Create report' }).click();
    await expect(page.getByRole('heading', { name: 'Preview' })).toBeVisible();
    await expect(page.getByText('Spare key under the blue pot.')).toBeVisible();
    await expect(page.getByText(/Evening walk/).first()).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Close', exact: true })
      .last()
      .click();
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByLabel(/Passcode/).fill('biscuit');
    await page.getByRole('button', { name: 'Create link' }).click();
    await expect(page.getByText('Link ready')).toBeVisible();
    const shareUrl = (await page.locator('code').textContent())!.trim();
    await shot(page, 'family-handover-share', info.project.name);
    await page.getByRole('button', { name: 'Done' }).click();

    const anon = await browser.newContext();
    const pub = await anon.newPage();
    await pub.goto(new URL(shareUrl).pathname);
    await expect(pub.getByRole('heading', { name: 'This report needs a passcode' })).toBeVisible();
    await pub.getByLabel('Passcode').fill('wrong');
    await pub.getByRole('button', { name: 'Open report' }).click();
    await expect(pub.getByText('That passcode isn’t right.')).toBeVisible();
    await pub.getByLabel('Passcode').fill('biscuit');
    await pub.getByRole('button', { name: 'Open report' }).click();
    await expect(pub.getByRole('heading', { name: 'Thanksgiving week' })).toBeVisible();
    await expect(pub.getByText('Spare key under the blue pot.')).toBeVisible();
    await shot(pub, 'share-public', info.project.name);
    await noSeriousA11yIssues(pub);
    // Turn the link off: gone.
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByRole('button', { name: 'Turn off' }).click();
    await pub.reload();
    await expect(
      pub.getByRole('heading', { name: 'This link is no longer available' }),
    ).toBeVisible();
    await anon.close();

    // End the sitter's access now.
    await page.goto('/family/sitter');
    await page.getByRole('button', { name: 'End access now' }).click();
    await page.getByRole('button', { name: 'End access', exact: true }).click();
    await expect(page.getByText('Jordan Lee’s access has ended.')).toBeVisible();
    await sitter.page.goto('/sitter');
    await expect(sitter.page.getByText('Your sitting access has ended')).toBeVisible();
    await sitter.ctx.close();
  });

  test('transfer ownership needs a fresh password check; roles swap', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const { email: ownerEmail } = await signUpAndSetUp(page, {
      name: 'Avery Brooks',
      household: 'Lakeside',
    });
    await setPlan(ownerEmail, 'family');
    await page.goto('/pets/new');
    await page.getByLabel('Name').fill('Biscuit');
    await page.getByRole('button', { name: 'Add pet' }).click();
    await page.goto('/family');
    await page.getByRole('button', { name: 'Invite someone' }).click();
    const famEmail = `fam.${Date.now()}@example.com`;
    await page.getByLabel('Their email').fill(famEmail);
    await page.getByRole('button', { name: 'Send invitation' }).click();
    await page.getByRole('button', { name: 'Done' }).click();
    const fam = await joinViaLink(
      browser,
      await inviteLinkFor(page, famEmail),
      'Riley Brooks',
      famEmail,
    );
    await expect(fam.page).toHaveURL(/\/dashboard/);

    await page.reload();
    await page.getByRole('button', { name: 'Make owner' }).click();
    await page.getByLabel('Type TRANSFER to confirm').fill('transfer');
    await page.getByRole('button', { name: 'Transfer ownership' }).click();
    await expect(page.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
    await page.getByLabel('Current password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Confirm' }).click();
    await expect(
      page.getByText('Riley Brooks is now the owner. You’re a family member.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Invite someone' })).toHaveCount(0);
    await shot(page, 'family-after-transfer', info.project.name);
    await fam.page.goto('/family');
    await expect(fam.page.getByRole('button', { name: 'Invite someone' })).toBeVisible();
    await expect(fam.page.getByText('Riley Brooks (you)')).toBeVisible();
    await fam.ctx.close();
  });
});
