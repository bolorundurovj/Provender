import { expect, test } from '@playwright/test';
import { connect, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';
for (const platform of ['web', 'android'] as const) {
  test.describe(platform + ' settings', () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'Android phone layout',
      );
      await mockGrocy(page);
      await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
      await page.goto('/settings');
      await expect(page.getByText(/Connected · Grocy/)).toBeVisible();
    });
    test('shares continuous scanning with Scan after reloading', async ({ page }) => {
      const continuous = page.getByRole('switch', { name: /Continuous scanning/ });
      await continuous.uncheck();
      if (platform === 'android')
        await page.getByRole('switch', { name: /Vibrate on scan/ }).uncheck();
      await page.reload();
      await expect(continuous).not.toBeChecked();
      if (platform === 'android')
        await expect(page.getByRole('switch', { name: /Vibrate on scan/ })).not.toBeChecked();
      await page.goto('/scan');
      await expect(page.getByRole('checkbox', { name: /Continuous scanning/ })).not.toBeChecked();
    });
    test('uses shared theme preference and updates the day count after a confirmed write', async ({
      page,
    }) => {
      const group = page.getByRole('radiogroup', { name: 'Theme preference' });
      await group.getByRole('radio', { name: 'Dark', exact: true }).check();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.reload();
      await expect(group.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
      const days = page.getByRole('status', { name: 'Due soon days' });
      await expect(days).toHaveText('5');
      await page.route('**/api/user/settings/stock_due_soon_days', async (route) => {
        if (route.request().method() === 'PUT') await route.fulfill({ status: 204 });
        else await route.fallback();
      });
      const write = page.waitForRequest(
        (req) => req.method() === 'PUT' && req.url().endsWith('/stock_due_soon_days'),
      );
      await page.getByRole('button', { name: 'More days' }).click();
      expect((await write).postDataJSON()).toEqual({ value: 6 });
      await expect(days).toHaveText('6');
    });
    test('matches the settings board', { tag: '@visual' }, async ({ page }) => {
      await expectNoSeriousA11yViolations(page);
      await expect(page).toHaveScreenshot(platform + '-settings.png');
    });
  });
}
