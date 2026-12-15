import { expect, test } from '@playwright/test';
import { connect, fixture, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';

for (const platform of ['web', 'android'] as const) {
  test.describe(platform + ' locations', () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'Android phone layout',
      );
      await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
      await mockGrocy(page);
      await page.route('**/api/objects/locations', (route) =>
        route.fulfill({
          json: (fixture('objects-locations') as { id: number }[]).filter(
            (place) => place.id === 2,
          ),
        }),
      );
      await page.route('**/api/stock/locations/2/entries', (route) =>
        route.fulfill({ json: fixture('stock-locations-entries') }),
      );
      await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
      await page.goto('/locations');
      await expect(
        page.getByRole('button', { name: /Fridge 3 products 2 due soon/ }),
      ).toBeVisible();
    });
    test('opens the selected stock and creates locations in place', async ({ page }) => {
      await expectNoSeriousA11yViolations(page);
      await page.getByRole('button', { name: '+ New location', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'New location' })).toBeVisible();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: /Fridge 3 products/ }).click();
      if (platform === 'android') {
        await expect(page).toHaveURL(/\/locations\/2$/);
        await expect(page.locator('.app-bar__title')).toHaveText('Fridge');
        await expect(page.locator('nav[aria-label="Main"] a[aria-current="page"]')).toContainText(
          'More',
        );
        await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
      } else {
        await expect(page).toHaveURL(/\/stock$/);
        await expect(page.locator('#stock-location')).toHaveValue('2');
      }
      await expect(page.getByText('Greek yoghurt', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('Bread', { exact: true })).toHaveCount(0);
    });
    test('matches the location cards', { tag: '@visual' }, async ({ page }) => {
      await expect(page).toHaveScreenshot(platform + '-locations.png', { animations: 'disabled' });
    });
  });
}
