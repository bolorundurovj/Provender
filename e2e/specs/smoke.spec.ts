import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { interactionCount, startCountingInteractions } from '../support/interactions';

test.describe('application shell', () => {
  test('shows the shell with the page title', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Grocy server' })).toBeVisible();
    await expect(page).toHaveTitle('Grocy server');
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await page.goto('/');
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the approved baseline', { tag: '@visual' }, async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveScreenshot('shell.png', { fullPage: true });
  });

  test('counts trusted user interactions', async ({ page }) => {
    await page.goto('/');
    await startCountingInteractions(page);
    await page.getByRole('heading', { level: 1 }).click();
    expect(await interactionCount(page)).toBe(1);
  });
});
