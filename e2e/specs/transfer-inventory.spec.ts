import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

async function openProduct(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await page.route('**/api/stock/products/3/transfer', (route) =>
    route.fulfill({ json: fixture('booking-transfer') }),
  );
  await page.route('**/api/stock/products/3/inventory', (route) =>
    route.fulfill({ json: fixture('booking-inventory-lower') }),
  );
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto('/stock/3');
  await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
}

test.describe('transfer and inventory (web)', () => {
  test.beforeEach(async ({ page }) => {
    await openProduct(page, 'web');
  });

  test('transfers from the fridge to the freezer', async ({ page }) => {
    await page.getByRole('button', { name: 'Transfer', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'Transfer · Greek yoghurt' });
    await drawer.getByRole('button', { name: 'Freezer' }).click();
    await expectNoSeriousA11yViolations(page);
    const sent = page.waitForRequest('**/api/stock/products/3/transfer');
    await drawer.getByRole('button', { name: 'Transfer 1 Pot' }).click();
    expect((await sent).postDataJSON()).toEqual({
      amount: 1,
      location_id_from: 2,
      location_id_to: 3,
    });
    await expect(drawer).toBeHidden();
  });

  test('corrects the stock amount down', async ({ page }) => {
    await page.getByRole('button', { name: 'Inventory', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: 'Inventory · Greek yoghurt' });
    await drawer.getByRole('button', { name: 'Decrease New stock amount' }).click();
    await expect(drawer.getByText('Removes 1 Pot')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    const sent = page.waitForRequest('**/api/stock/products/3/inventory');
    await drawer.getByRole('button', { name: 'Save stock amount' }).click();
    expect((await sent).postDataJSON()).toEqual({ new_amount: 1 });
    await expect(drawer).toBeHidden();
  });
});

test.describe('transfer and inventory (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android dialogs are checked at phone size');
    await openProduct(page, 'android');
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
  });

  test('matches the a-transfer baselines', { tag: '@visual' }, async ({ page }) => {
    await page.getByRole('button', { name: 'Transfer', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Transfer · Greek yoghurt' })).toBeVisible();
    await expect(page).toHaveScreenshot('android-transfer.png', { animations: 'disabled' });
  });

  test('matches the a-inventory baselines', { tag: '@visual' }, async ({ page }) => {
    await page.getByRole('button', { name: 'Inventory', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Inventory · Greek yoghurt' });
    await dialog.getByRole('button', { name: 'Increase New stock amount' }).click();
    await expect(dialog.getByText('Adds 1 Pot')).toBeVisible();
    await expect(page).toHaveScreenshot('android-inventory.png', { animations: 'disabled' });
  });
});
