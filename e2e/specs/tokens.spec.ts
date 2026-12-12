import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';

test.describe('design tokens page', () => {
  test('follows the operating system theme live when System is selected', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/dev/tokens');
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(root).toHaveAttribute('data-theme', 'light');
  });

  test('keeps an explicit theme after a reload', async ({ page }) => {
    await page.goto('/dev/tokens');
    await page.getByLabel('dark').check();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByLabel('dark')).toBeChecked();
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await page.goto('/dev/tokens');
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the token baseline', { tag: '@visual' }, async ({ page }) => {
    await page.goto('/dev/tokens');
    await expect(page.getByRole('heading', { level: 1, name: 'Design tokens' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('tokens.png', { fullPage: true });
  });
});
