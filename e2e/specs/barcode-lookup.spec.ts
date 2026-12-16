import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

const lookupFixture = (name: string): { status: number; body: unknown } =>
  (
    JSON.parse(readFileSync(`test/fixtures/lookup/${name}.json`, 'utf8')) as {
      response: { status: number; body: unknown };
    }
  ).response;

interface SavedBarcode {
  body: Record<string, unknown> | null;
}

async function setupLookup(page: Page): Promise<SavedBarcode> {
  const saved: SavedBarcode = { body: null };
  await mockGrocy(page);
  await page.route('**/api/stock/products/by-barcode/*', (route) =>
    route.fulfill({ status: 400, json: fixture('stock-by-barcode-unknown') }),
  );
  await page.route('**/api/stock/barcodes/external-lookup/*', (route) =>
    route.fulfill({ json: fixture('external-lookup-not-found') }),
  );
  const opfMiss = lookupFixture('opf-not-found');
  const obfHit = lookupFixture('obf-found');
  await page.route('https://world.openfoodfacts.org/**', (route) =>
    route.fulfill({
      status: 404,
      headers: { 'access-control-allow-origin': '*' },
      json: { status: 0 },
    }),
  );
  await page.route('https://world.openproductsfacts.org/**', (route) =>
    route.fulfill({
      status: opfMiss.status,
      headers: { 'access-control-allow-origin': '*' },
      json: opfMiss.body,
    }),
  );
  await page.route('https://world.openbeautyfacts.org/**', (route) =>
    route.fulfill({
      status: obfHit.status,
      headers: { 'access-control-allow-origin': '*' },
      json: obfHit.body,
    }),
  );
  await page.route('https://images.openbeautyfacts.org/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sLacAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );
  await page.route('**/api/objects/product_barcodes*', (route) => {
    if (route.request().method() === 'POST') {
      saved.body = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({ json: fixture('object-create') });
    }
    return route.fulfill({ json: [] });
  });
  await page.route('**/api/objects/products', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ json: fixture('object-create') });
    }
    return route.fulfill({ json: fixture('objects-products') });
  });
  await page.route('**/api/files/productpictures/**', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/objects/products/*', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/stock/products/*', (route) =>
    route.fulfill({ json: fixture('stock-product-details-out-of-stock') }),
  );
  await page.route('**/api/stock/products/*/add', (route) =>
    route.fulfill({ json: fixture('booking-add') }),
  );
  await connect(page, 'https://grocy.home.lan', 'recorded-key');
  await page.goto('/barcode-lookup');
  return saved;
}

async function reorderProviders(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Barcode lookup' })).toBeVisible();
  await expect(page.getByText('Open Food Facts · always checked first')).toBeVisible();
  await expect(page.getByText('Android only', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Move Open Beauty Facts up' }).click();
  await page.getByRole('checkbox', { name: 'Enable Open Pet Food Facts' }).check();
}

test.describe('barcode lookup configuration and fallback', () => {
  test('reorders and toggles providers and persists across reloads', async ({ page }) => {
    await setupLookup(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Barcode lookup' })).toBeVisible();
    await expect(page.getByText('Open Food Facts · always checked first')).toBeVisible();
    await expect(page.getByText('Android only', { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: 'Move Open Beauty Facts up' }).click();
    await page.getByRole('checkbox', { name: 'Enable Open Pet Food Facts' }).check();
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'Enable Open Pet Food Facts' })).toBeChecked();
    await expect(page.locator('.provider-row .provider-title').nth(1)).toContainText(
      'Open Beauty Facts',
    );
  });

  test('falls back on Scan storing barcode note', async ({ page }) => {
    const saved = await setupLookup(page);
    await reorderProviders(page);

    // Test lookup directly from the Barcode lookup page.
    await page.getByLabel('Barcode to test').fill('3600550964707');
    await page.getByRole('button', { name: 'Look up' }).click();
    await expect(page.getByText('Déodorant Narta homme')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Matched via Open Beauty Facts/)).toBeVisible();

    // Scan the same unknown barcode and verify fallback attribution & Grocy barcode note persistence.
    await page.getByRole('link', { name: 'Open scanner' }).click();
    await expect(page).toHaveURL(/\/scan$/);
    const field = page.getByLabel('USB scanner or keyboard');
    await field.fill('3600550964707');
    await field.press('Enter');
    await expect(page.getByText('Found by Open Beauty Facts')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Déodorant Narta homme')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Create product' }).click();
    const form = page.getByRole('dialog', { name: 'New product' });
    await expect(form.getByText('Matched via Open Beauty Facts')).toBeVisible();
    await form.getByRole('button', { name: /^Save/ }).click();
    await expect(form).toBeHidden();
    expect(saved.body).toEqual({
      product_id: 4,
      barcode: '3600550964707',
      note: 'Matched via Open Beauty Facts',
    });
  });
});
