import { test } from '@playwright/test';

/** Visual review captures (not assertions). Saved to test-results/screens. */
const pages = ['/', '/pricing', '/sign-up', '/sign-in', '/support'];
for (const p of pages) {
  test(`capture ${p}`, async ({ page }, info) => {
    await page.goto(p);
    await page.waitForLoadState('networkidle');
    const name = p === '/' ? 'home' : p.slice(1);
    await page.screenshot({
      path: `test-results/screens/${info.project.name}-${name}.png`,
      fullPage: true,
    });
  });
}
