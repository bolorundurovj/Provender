import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Needs `npm run testenv:reset`; the dev server proxies /api to the test Grocy, so the
// app's own origin is the server address, as in a same-origin deployment.
function testKey(): string {
  const file = JSON.parse(readFileSync('test/.testenv.json', 'utf8')) as { grocyApiKey: string };
  return file.grocyApiKey;
}

test.describe('connect to the test Grocy', { tag: '@testenv' }, () => {
  test('reports the real connection checks and saves', async ({ page, baseURL }) => {
    await page.goto('/connect');
    await page.getByLabel('Server URL').fill(baseURL ?? '');
    await page.getByLabel('API key').fill('not-a-valid-key');
    if (baseURL?.startsWith('http://')) {
      await page.getByLabel(/Allow HTTP connections/).check();
    }
    await page.getByRole('button', { name: 'Test connection' }).click();
    const checks = page.getByRole('status', { name: 'Connection test' });
    await expect(checks).toContainText('Server reachable');
    await expect(checks).toContainText('API key rejected (401)');
    await expect(page.getByRole('button', { name: 'Save and continue' })).toBeDisabled();

    await page.getByLabel('API key').fill(testKey());
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(checks).toContainText('Grocy 4.7.1 found');
    await expect(checks).toContainText('API key accepted');
    await expect(checks).toContainText('Barcode lookup plugin: Open Food Facts');
    await page.getByRole('button', { name: 'Save and continue' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.reload();
    await expect(page).not.toHaveURL(/connect/);
  });

  test('reports a server that cannot be reached', async ({ page }) => {
    await page.goto('/connect');
    await page.getByLabel('Server URL').fill('http://127.0.0.1:9');
    await page.getByLabel('API key').fill(testKey());
    await page.getByLabel(/Allow HTTP connections/).check();
    await page.getByRole('button', { name: 'Test connection' }).click();
    await expect(page.getByRole('status', { name: 'Connection test' })).toContainText(
      "Can't reach 127.0.0.1:9",
    );
  });
});
