import { expect, type Page, type Request, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

interface Grocy {
  readonly posts: (path: string) => Request[];
  failPurchase: boolean;
}

async function mockProductForm(page: Page): Promise<Grocy> {
  const requests: Request[] = [];
  const grocy: Grocy = {
    posts: (path) =>
      requests.filter((r) => r.method() === 'POST' && new URL(r.url()).pathname === `/api/${path}`),
    failPurchase: false,
  };
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  const products = fixture('objects-products') as { id: number }[];
  await page.route('**/api/objects/products', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    requests.push(route.request());
    return route.fulfill({ json: { created_object_id: '7' } });
  });
  await page.route('**/api/objects/products/3', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: products.find((product) => product.id === 3) })
      : route.fulfill({ status: 204 }),
  );
  await page.route('**/api/objects/product_groups', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    requests.push(route.request());
    return route.fulfill({ json: { created_object_id: '8' } });
  });
  await page.route('**/api/objects/product_barcodes?*', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/stock/products/7', (route) =>
    route.fulfill({ json: fixture('stock-product-details-out-of-stock') }),
  );
  await page.route('**/api/stock/products/7/add', (route) => {
    requests.push(route.request());
    return grocy.failPurchase
      ? route.fulfill({ status: 400, json: { error_message: 'Amount must be positive' } })
      : route.fulfill({ json: fixture('booking-add') });
  });
  return grocy;
}

async function openNewProduct(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New product' }).click();
  await expect(page.getByRole('dialog', { name: 'New product' })).toBeVisible();
}

test.describe('product form (web)', () => {
  let grocy: Grocy;

  test.beforeEach(async ({ page }) => {
    grocy = await mockProductForm(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await page.goto('/stock');
    await openNewProduct(page);
  });

  test('creates a product group in place without touching the other values (W5)', async ({
    page,
  }) => {
    const drawer = page.getByRole('dialog', { name: 'New product' });
    await drawer.getByLabel('Name *').fill('Oat drink');
    await drawer.getByRole('button', { name: 'Pantry' }).click();
    await drawer.getByRole('button', { name: /Product group/ }).click();
    const picker = page.getByRole('dialog', { name: 'Product group' });
    await picker.getByLabel('Search').fill('Drinks');
    await picker.getByRole('button', { name: 'Create “Drinks”' }).click();
    await expect(picker).toBeHidden();
    await expect(drawer.getByRole('button', { name: /Product group/ })).toContainText('Drinks');
    await expect(drawer.getByLabel('Name *')).toHaveValue('Oat drink');
    await expect(drawer.getByRole('button', { name: 'Pantry' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expectNoSeriousA11yViolations(page);
    await drawer.getByRole('button', { name: 'Save and purchase 1 Piece' }).click();
    await expect(drawer).toBeHidden();
    expect(grocy.posts('objects/products')[0]?.postDataJSON()).toMatchObject({
      name: 'Oat drink',
      product_group_id: 8,
      location_id: 4,
    });
    expect(grocy.posts('stock/products/7/add')).toHaveLength(1);
  });

  test('retries only the purchase after it failed', async ({ page }) => {
    grocy.failPurchase = true;
    const drawer = page.getByRole('dialog', { name: 'New product' });
    await drawer.getByLabel('Name *').fill('Oat drink');
    await drawer.getByRole('button', { name: 'Save and purchase 1 Piece' }).click();
    const saving = page.getByRole('dialog', { name: 'Saving to Grocy' });
    await expect(saving.getByRole('heading', { name: 'Purchase not saved' })).toBeVisible();
    await expect(saving.getByRole('alert')).toContainText('Only the purchase failed');
    grocy.failPurchase = false;
    await saving.getByRole('button', { name: 'Retry purchase' }).click();
    await expect(drawer).toBeHidden();
    expect(grocy.posts('objects/products')).toHaveLength(1);
    expect(grocy.posts('stock/products/7/add')).toHaveLength(2);
  });

  test('restores the draft after a reload', async ({ page }) => {
    await page.getByRole('dialog', { name: 'New product' }).getByLabel('Name *').fill('Oat drink');
    await page.reload();
    await openNewProduct(page);
    await expect(
      page.getByRole('dialog', { name: 'New product' }).getByLabel('Name *'),
    ).toHaveValue('Oat drink');
  });

  test('matches the w-pform baseline', { tag: '@visual' }, async ({ page }) => {
    await page.getByRole('dialog', { name: 'New product' }).getByLabel('Name *').fill('Oat drink');
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('product-form.png', { animations: 'disabled' });
  });

  test('matches the saving baseline', { tag: '@visual' }, async ({ page }) => {
    grocy.failPurchase = true;
    const drawer = page.getByRole('dialog', { name: 'New product' });
    await drawer.getByLabel('Name *').fill('Oat drink');
    await drawer.getByRole('button', { name: 'Save and purchase 1 Piece' }).click();
    await expect(page.getByRole('heading', { name: 'Purchase not saved' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('product-saving.png', { animations: 'disabled' });
  });
});

test.describe('product form (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android form is checked at phone size');
    await mockProductForm(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key', 'android');
    await page.goto('/stock/3');
    await page.getByRole('button', { name: 'Edit product' }).click();
    await expect(page.getByRole('dialog', { name: 'Edit product' })).toBeVisible();
  });

  test('opens full screen with the product values and saves changes', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: 'Edit product' });
    await expect(dialog.getByLabel('Name *')).toHaveValue('Greek yoghurt');
    await expectNoSeriousA11yViolations(page);
    const sent = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().endsWith('/objects/products/3'),
    );
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await sent;
    await expect(dialog).toBeHidden();
  });

  test('matches the a-pform baseline', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('android-product-form.png', { animations: 'disabled' });
  });
});
