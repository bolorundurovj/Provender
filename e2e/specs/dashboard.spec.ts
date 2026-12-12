import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';

test.describe('web dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Nothing here right now.')).toBeHidden();
  });

  test('shows status card counts from /stock/volatile', async ({ page }) => {
    await expect(page.getByRole('button', { name: /^Expired\W+1\W+Milk/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Overdue\W+1\W+Bread/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Due soon\W+1\W+Greek yoghurt/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Below min. stock\W+1\W+Eggs/ })).toBeVisible();
  });

  test('reaches every attention row action with the keyboard in order', async ({ page }) => {
    await page.getByRole('button', { name: 'Open in stock overview' }).focus();
    const expected = [
      /Milk/,
      'Consume 1 of Milk',
      'Consume 1 of Milk as spoiled',
      /Bread/,
      'Consume 1 of Bread',
      'Consume 1 of Bread as spoiled',
      /Greek yoghurt/,
      'Consume 1 of Greek yoghurt',
      'Consume 1 of Greek yoghurt as spoiled',
    ];
    for (const name of expected) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      if (typeof name === 'string') {
        await expect(focused).toHaveAttribute('aria-label', name);
      } else {
        await expect(focused).toHaveText(name);
      }
    }
  });

  test('opens the stock overview filtered from a status card', async ({ page }) => {
    await page.getByRole('button', { name: /^Expired\W+1/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
    await expect(page.getByRole('rowheader')).toHaveText([/Milk/]);
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the w-dash baseline', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('dashboard.png');
  });
});
