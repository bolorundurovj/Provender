import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

async function openPurchase(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await page.route('**/api/stock/products/3/add', (route) =>
    route.fulfill({ json: fixture('booking-add') }),
  );
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto('/stock/3');
  await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
  await page.getByRole('button', { name: 'Purchase', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Purchase · Greek yoghurt' })).toBeVisible();
}

test.describe('purchase (web)', () => {
  test.beforeEach(async ({ page }) => {
    await openPurchase(page, 'web');
  });

  test('starts from the product defaults and books the purchase', async ({ page }) => {
    const drawer = page.getByRole('dialog', { name: 'Purchase · Greek yoghurt' });
    await expect(drawer.getByLabel('Due date', { exact: true })).toHaveValue('2026-12-19');
    await expect(drawer.getByLabel('Price per Pot')).toHaveValue('1.50');
    await expect(drawer.getByRole('button', { name: 'Supermarket' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expectNoSeriousA11yViolations(page);
    const sent = page.waitForRequest('**/api/stock/products/3/add');
    await drawer.getByRole('button', { name: 'Purchase 1 Pot' }).click();
    expect((await sent).postDataJSON()).toEqual({
      amount: 1,
      best_before_date: '2026-12-19',
      price: 1.5,
      location_id: 2,
      shopping_location_id: 1,
    });
    await expect(drawer).toBeHidden();
  });

  test('matches the w-purchase baseline', { tag: '@visual' }, async ({ page }) => {
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('purchase.png', { animations: 'disabled' });
  });
});

test.describe('purchase (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android dialog is checked at phone size');
    await openPurchase(page, 'android');
  });

  test('opens full screen and closes without booking', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: 'Purchase · Greek yoghurt' });
    await expectNoSeriousA11yViolations(page);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  });

  test('matches the a-purchase baselines', { tag: '@visual' }, async ({ page }) => {
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('android-purchase.png', { animations: 'disabled' });
  });
});
