import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';

const fixture = (name: string): unknown =>
  (
    JSON.parse(readFileSync(`test/fixtures/grocy/4.7.1/${name}.json`, 'utf8')) as {
      response: { body: unknown };
    }
  ).response.body;

async function recordedGrocy(page: Page): Promise<void> {
  await page.route('**/api/system/info', (route) =>
    route.fulfill({ json: fixture('system-info') }),
  );
  await page.route('**/api/system/config', (route) =>
    route.fulfill({ json: fixture('system-config') }),
  );
}

async function openConnect(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.goto('/connect');
  await expect(page.getByRole('button', { name: 'Test connection' })).toBeVisible();
  await page.evaluate((value) => {
    document.documentElement.dataset['platform'] = value;
  }, platform);
}

test.describe('connect to Grocy', () => {
  test('sends a new device to the connect page', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/connect$/);
  });

  test('explains an address that is not a web address', async ({ page }) => {
    await openConnect(page, 'web');
    await page.getByLabel('Server URL').fill('grocy.lan');
    await page.getByLabel('API key').focus();
    await expect(
      page.getByText("That isn't a web address. Try something like http://192.168.1.20:9283"),
    ).toBeVisible();
  });

  test('keeps Save disabled until the key is accepted', async ({ page }) => {
    await recordedGrocy(page);
    await openConnect(page, 'web');
    const save = page.getByRole('button', { name: 'Save and continue' });
    await expect(save).toBeDisabled();
    await page.getByLabel('Server URL').fill('http://localhost:4300');
    await page.getByLabel('API key').fill('recorded-key');
    await expect(page.getByText(/Plain HTTP is disabled/)).toBeVisible();
    await page.getByLabel(/Allow HTTP connections/).check();
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(page.getByRole('status', { name: 'Connection test' })).toContainText(
      'API key accepted',
    );
    await expect(save).toBeEnabled();
  });

  for (const platform of ['web', 'android'] as const) {
    test(`matches the ${platform} baselines`, { tag: '@visual' }, async ({ page }) => {
      await recordedGrocy(page);
      await openConnect(page, platform);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`connect-${platform}.png`, { fullPage: true });
      await page.getByLabel('Server URL').fill('https://grocy.home.lan');
      await page.getByLabel('API key').fill('recorded-key');
      await page.getByRole('button', { name: 'Test connection' }).click();
      await expect(page.getByRole('status', { name: 'Connection test' })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expect(page).toHaveScreenshot(`connect-ok-${platform}.png`, { fullPage: true });
    });
  }
});
