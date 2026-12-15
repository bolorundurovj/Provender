import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';

const fixture = (name: string): unknown =>
  (
    JSON.parse(readFileSync(`test/fixtures/grocy/4.7.1/${name}.json`, 'utf8')) as {
      response: { body: unknown };
    }
  ).response.body;

async function connectAndroid(page: Page, populated = false): Promise<void> {
  // Grocy is not part of these tests: other calls get an empty answer, not a network error.
  await page.route('**/api/**', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/system/info', (route) =>
    route.fulfill({ json: fixture('system-info') }),
  );
  await page.route('**/api/system/config', (route) =>
    route.fulfill({ json: fixture('system-config') }),
  );
  await page.route('**/api/user', (route) => route.fulfill({ json: fixture('user') }));
  if (populated) {
    await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
    await mockGrocy(page);
    for (const path of ['chores', 'objects/chores', 'tasks', 'batteries']) {
      await page.route('**/api/' + path, (route) =>
        route.fulfill({ json: fixture(path.replace('/', '-')) }),
      );
    }
  }
  await page.goto('/connect?platform=android');
  await page.getByLabel('Server URL').fill('https://grocy.home.lan');
  await page.getByLabel('API key').fill('recorded-key');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByRole('link', { name: 'Search Provender' })).toBeVisible();
}

test.describe('Android shell', () => {
  test.beforeEach(({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android shell is checked at phone size');
  });

  test('switches tabs without growing the history, so Back at a tab root leaves', async ({
    page,
  }) => {
    await connectAndroid(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    const start = await page.evaluate(() => history.length);
    for (const [tab, title] of [
      ['Stock', 'Stock overview'],
      ['Shopping', 'Shopping list'],
      ['Recipes', 'Recipes'],
      ['More', 'More'],
    ] as const) {
      await nav.getByRole('link', { name: tab }).click();
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(nav.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
    }
    expect(await page.evaluate(() => history.length)).toBe(start);
  });

  test('opens More pages with a back button that returns to More', async ({ page }) => {
    await connectAndroid(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'More' })
      .click();
    await page.getByRole('link', { name: /Locations/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Locations' })).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  });

  test('shows the Scan button on the Dashboard and Stock only', async ({ page }) => {
    await connectAndroid(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    const scan = page.getByRole('link', { name: 'Scan' });
    await expect(scan).toBeVisible();
    await nav.getByRole('link', { name: 'Stock' }).click();
    await expect(scan).toBeVisible();
    await nav.getByRole('link', { name: 'Shopping' }).click();
    await expect(scan).toBeHidden();
  });

  test('binds live Stock and More attention badges and describes household destinations', async ({
    page,
  }) => {
    await connectAndroid(page, true);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.locator('[href="/stock"] .nav-bar__badge')).toHaveText('2');
    await expect(nav.locator('[href="/more"] .nav-bar__badge')).toHaveText('1');
    await nav.getByRole('link', { name: /More/ }).click();
    await expect(page.locator('.more__badge')).toHaveText('1');
    for (const text of [
      '3 locations',
      '1 due today or overdue',
      '2 open',
      'due for charging',
      '1 user and their permissions',
    ]) {
      await expect(page.locator('.more__description').filter({ hasText: text })).toHaveCount(1);
    }
    await expectNoSeriousA11yViolations(page);
  });
  test('has no serious accessibility violations', async ({ page }) => {
    await connectAndroid(page);
    await expectNoSeriousA11yViolations(page);
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'More' })
      .click();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-dash frame and a-more baselines', { tag: '@visual' }, async ({ page }) => {
    await connectAndroid(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('android-frame.png', {
      mask: [page.locator('#main-content')],
    });
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'More' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    await expect(page).toHaveScreenshot('android-more.png');
  });
});
