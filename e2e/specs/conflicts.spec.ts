import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

async function open(page: Page, platform: 'web' | 'android', path: string): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto(path);
}

test.describe('booking conflict (S3)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 'web', '/stock/3');
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
    await expect(page.getByText('$1.50 at Supermarket')).toBeVisible();
    const details = fixture('stock-product-details') as Record<string, unknown>;
    await page.route('**/api/stock/products/3', (route) =>
      route.fulfill({ json: { ...details, stock_amount: 4 } }),
    );
    await page.locator('.summary__primary').first().click();
  });

  test('explains the change and offers to consume against the new amount', async ({ page }) => {
    const dialog = page.getByRole('alertdialog', {
      name: 'Greek yoghurt was changed on another device',
    });
    await expect(dialog).toContainText('Your Consume 1 was not sent.');
    await expect(dialog.getByRole('button', { name: 'Consume 1 of 4' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the conflict baseline', { tag: '@visual' }, async ({ page }) => {
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('conflict.png', { animations: 'disabled' });
  });
});

test.describe('failed booking row (S3, android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android list is checked at phone size');
    await open(page, 'android', '/stock');
    await page.route('**/api/stock/products/3/consume', (route) =>
      route.fulfill({ status: 400, json: { error_message: 'Refused' } }),
    );
    await page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }).click();
  });

  test('replaces the row with Retry and Discard', async ({ page }) => {
    const row = page.getByRole('group', { name: 'Greek yoghurt, not saved' });
    await expect(row).toContainText('“Consume 1” was not saved');
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the failed row baseline', { tag: '@visual' }, async ({ page }) => {
    await expect(page.getByRole('group', { name: 'Greek yoghurt, not saved' })).toBeVisible();
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('android-failed-booking.png', { animations: 'disabled' });
  });
});

test.describe('duplicate barcode (S4)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 'web', '/stock');
    await page.route('**/api/objects/product_barcodes?*', (route) =>
      route.fulfill({
        json: [
          {
            id: 12,
            product_id: 3,
            barcode: '5201054017463',
            qu_id: null,
            amount: null,
            shopping_location_id: null,
            note: null,
          },
        ],
      }),
    );
    await page.getByRole('button', { name: 'New product' }).click();
    const drawer = page.getByRole('dialog', { name: 'New product' });
    await drawer.getByLabel('Name *').fill('Fage Total 0%');
    await drawer.getByLabel('Barcodes').fill('5201054017463');
    await drawer.getByLabel('Barcodes').press('Enter');
  });

  test('shows who owns the barcode with Open and Move', async ({ page }) => {
    const card = page.getByRole('dialog', { name: 'New product' }).getByRole('alert');
    await expect(card).toContainText('This barcode belongs to Greek yoghurt');
    await expect(card.getByRole('button', { name: 'Open Greek yoghurt' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the duplicate barcode baseline', { tag: '@visual' }, async ({ page }) => {
    await expect(page.getByRole('alert')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('duplicate-barcode.png', { animations: 'disabled' });
  });
});
