import { test, expect } from '@playwright/test';
import { fixture, mockGrocy, connect } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';
for (const platform of ['web', 'android'] as const) {
  test.describe(platform + ' master data', () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'Android phone layout',
      );
      await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
      await mockGrocy(page);
      for (const key of ['chores', 'batteries', 'task_categories', 'userfields'])
        await page.route('**/api/objects/' + key, (r) =>
          r.fulfill({ json: fixture('objects-' + key) }),
        );
      await page.route('**/api/objects/quantity_unit_conversions', (route) =>
        route.fulfill({ json: fixture('objects-quantity-unit-conversions') }),
      );
      await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
      await page.goto('/master-data');
      await expect(page.getByRole('button', { name: 'Products 6' })).toBeVisible();
    });
    test('uses Add across every Master data list', { tag: '@slow' }, async ({ page }) => {
      test.setTimeout(60_000);
      const links = page.locator('nav[aria-label="Master data"] button');
      await expect(links).toHaveCount(10);
      for (let i = 0; i < 10; i++) {
        await links.nth(i).click();
        await expect(page.getByText(/No data available/)).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeVisible({
          timeout: 15_000,
        });
        if (platform === 'android') await page.goBack();
      }
    });
    test('opens a location with its references and prevents deletion', async ({ page }) => {
      await page.getByRole('button', { name: 'Locations 3' }).click();
      await page.getByRole('button', { name: /Fridge .*products use it/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Edit location' });
      await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Fridge');
      await expect(dialog.getByText(/Cannot delete.*Milk/)).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Delete' })).toBeDisabled();
      await expectNoSeriousA11yViolations(page);
    });
    test('renders the index and conversions', { tag: '@visual' }, async ({ page }) => {
      await expectNoSeriousA11yViolations(page);
      await expect(page).toHaveScreenshot(platform + '-master-data.png');
      await page.getByRole('button', { name: 'Quantity unit conversions 2' }).click();
      await expect(
        page.getByRole('button', { name: '1 Pack = 6 Pieces All products' }),
      ).toBeVisible();
      await expect(page).toHaveScreenshot(platform + '-conversions.png');
      if (platform === 'android') {
        await expect(page.getByRole('heading', { name: 'Quantity unit conversions' })).toHaveCount(
          1,
        );
        await page.goBack();
        await expect(page.getByRole('button', { name: 'Products 6' })).toBeVisible();
      }
    });
  });
}
