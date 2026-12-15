import { expect, test } from '@playwright/test';
import { connect, mockGrocy } from '../support/grocy';

for (const platform of ['web', 'android'] as const) {
  test.describe(platform + ' app updates', () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'Android phone layout',
      );
      await mockGrocy(page);
      await page.route('**/version.json', (route) => route.fulfill({ json: { version: '9.9.9' } }));
      await page.route(
        'https://api.github.com/repos/bolorundurovj/Provender/releases/tags/v9.9.9',
        (route) =>
          route.fulfill({
            json: {
              tag_name: 'v9.9.9',
              body: '- Faster scanning\n- Better dates',
              prerelease: false,
              html_url: 'https://github.test/releases/v9.9.9',
              assets: [],
            },
          }),
      );
      await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
    });

    test('shows the update surface and settings notes', async ({ page }) => {
      if (platform === 'web') {
        if (page.viewportSize()?.width === 412) {
          await page.goto('/settings');
        } else {
          await expect(page.getByRole('link', { name: /Update 9\.9\.9 available/ })).toBeVisible();
          await page.getByRole('link', { name: /Update 9\.9\.9 available/ }).click();
          await expect(page).toHaveURL(/\/settings$/);
        }
        await expect(page.getByRole('heading', { name: 'Updates' })).toBeVisible();
        await expect(page.getByText('Version 9.9.9 is available')).toBeVisible();
        await page.getByRole('button', { name: 'Reload to update' }).scrollIntoViewIfNeeded();
        await expect(page.getByRole('button', { name: 'Reload to update' })).toBeVisible();
      } else {
        await expect(page.getByText('App update available')).toBeVisible();
        await expect(page.getByText('Version 9.9.9 · you have 0.1.0')).toBeVisible();
        await page.getByRole('link', { name: 'View update' }).click();
        await expect(page).toHaveURL(/\/settings$/);
        await expect(page.getByRole('heading', { name: 'App updates' })).toBeVisible();
        await expect(page.getByText('Version 9.9.9 is available')).toBeVisible();
      }
      await expect(page.getByText('What’s new in 9.9.9')).toBeVisible();
      await expect(page.getByText('Faster scanning', { exact: true })).toBeVisible();
      await expect(page.getByText('Better dates', { exact: true })).toBeVisible();
    });
  });
}
