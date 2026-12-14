import { mockGrocy } from '../support/grocy';
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';

const fixture = (name: string): unknown =>
  (
    JSON.parse(readFileSync(`test/fixtures/grocy/4.7.1/${name}.json`, 'utf8')) as {
      response: { body: unknown };
    }
  ).response.body;

const ENTRIES = [
  ['Dashboard', '/'],
  ['Stock overview', '/stock'],
  ['Shopping list', '/shopping-list'],
  ['Recipes', '/recipes'],
  ['Meal plan', '/meal-plan'],
  ['Locations', '/locations'],
  ['Stock journal', '/journal'],
  ['Chores', '/chores'],
  ['Tasks', '/tasks'],
  ['Batteries', '/batteries'],
  ['Scan', '/scan'],
  ['Barcode lookup', '/barcode-lookup'],
  ['Users', '/users'],
  ['Master data', '/master-data'],
  ['Settings', '/settings'],
] as const;

async function connect(page: Page): Promise<void> {
  await mockGrocy(page);
  await page.route('**/api/system/info', (route) =>
    route.fulfill({ json: fixture('system-info') }),
  );
  await page.route('**/api/system/config', (route) =>
    route.fulfill({ json: fixture('system-config') }),
  );
  await page.route('**/api/user', (route) => route.fulfill({ json: fixture('user') }));
  await page.goto('/connect');
  await page.getByLabel('Server URL').fill('https://grocy.home.lan');
  await page.getByLabel('API key').fill('recorded-key');
  await page.getByRole('button', { name: 'Test connection' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
}

test.describe('web shell', () => {
  test('routes every sidebar entry and marks the current page', async ({ page }) => {
    test.skip(page.viewportSize()?.width === 412, 'The sidebar is a menu drawer on phones');
    await connect(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    for (const [label, path] of ENTRIES) {
      await nav.getByRole('link', { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(path === '/' ? '/$' : `${path}$`));
      await expect(page.getByRole('heading', { level: 1, name: label })).toBeVisible();
      await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    }
  });

  test('starts keyboard focus on the skip link, which jumps to the content', async ({ page }) => {
    test.skip(page.viewportSize()?.width === 412, 'Covered by the drawer test on phones');
    await connect(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByRole('button', { name: 'Search' })).not.toBeFocused();
  });

  test('uses a menu drawer below 820 px that traps focus and closes on Esc', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await connect(page);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    const menu = page.getByRole('button', { name: 'Menu' });
    await menu.click();
    const drawer = page.getByRole('dialog', { name: 'Main menu' });
    await expect(drawer).toBeVisible();
    for (let step = 0; step < 20; step += 1) {
      await page.keyboard.press('Tab');
      expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.click();
    await drawer.getByRole('link', { name: 'Stock overview' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await connect(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the w-dash frame baseline', { tag: '@visual' }, async ({ page }) => {
    await connect(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('web-shell.png', { mask: [page.locator('#main-content')] });
  });
});
