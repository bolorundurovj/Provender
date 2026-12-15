import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

test.describe('web product page', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await page.goto('/stock');
    await page.getByRole('link', { name: 'Greek yoghurt' }).first().click();
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
    await expect(page.getByText('2 Pots', { exact: true }).first()).toBeVisible();
  });

  test('shows stock entries, product information and the journal', async ({ page }) => {
    await expect(page.getByRole('table').getByRole('row')).toHaveCount(2);
    await expect(
      page.getByRole('cell', { name: 'Best before Mon 14 Dec · in 2 days', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Default store')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Stock journal' })).toBeVisible();
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('shows the designed stock back link and shopping-list header action', async ({ page }) => {
    await expect(page.getByRole('link', { name: 'Back to stock overview' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to shopping list' }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Back to stock overview' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
  });

  test('matches the designed product edit drawer', { tag: '@visual' }, async ({ page }) => {
    const products = fixture('objects-products') as { id: number }[];
    await page.route('**/api/objects/products/3', (route) =>
      route.fulfill({ json: products.find((product) => product.id === 3) }),
    );
    const add = page.getByRole('button', { name: 'Add to shopping list' }).first();
    await expect(add).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Edit product' }).click();
    const drawer = page.getByRole('dialog', { name: 'Edit product' });
    await expect(drawer.getByText('Draft saved on this device')).toBeVisible();
    await expect(drawer.getByLabel('Name *')).toHaveValue('Greek yoghurt');
    await expect(drawer.getByRole('button', { name: 'Save changes' })).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveScreenshot('product-edit.png', { animations: 'disabled' });
  });

  test('matches the w-product baseline', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('product.png');
  });
});

test.describe('Android product page', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      page.viewportSize()?.width !== 412,
      'The Android product page is checked at phone size',
    );
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key', 'android');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Stock' })
      .click();
    await page
      .getByRole('link', { name: /Greek yoghurt/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
    await expect(page.getByText('2 Pots', { exact: true }).first()).toBeVisible();
  });

  test('opens the product actions sheet from the app bar', async ({ page }) => {
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: /Consume all/ }),
    ).toBeVisible();
  });

  test('has a back arrow that returns to the stock overview', async ({ page }) => {
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-product baselines', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('android-product.png');
  });
});
