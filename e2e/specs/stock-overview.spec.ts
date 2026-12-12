import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';

test.describe('web stock overview', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await page.goto('/stock');
    await expect(page.getByRole('table')).toBeVisible();
  });

  test('is a semantic table whose sortable columns announce their sort state', async ({ page }) => {
    const table = page.getByRole('table');
    await expect(table.getByRole('columnheader')).toHaveText([
      'Product',
      'Amount',
      'Location',
      'Next due date',
      'Status',
      'Value',
      'Actions',
    ]);
    await expect(table.getByRole('rowheader')).toHaveCount(5);
    const value = table.getByRole('columnheader', { name: 'Value' });
    await expect(value).toHaveAttribute('aria-sort', 'none');
    await value.getByRole('button').click();
    await expect(value).toHaveAttribute('aria-sort', 'ascending');
    await value.getByRole('button').click();
    await expect(value).toHaveAttribute('aria-sort', 'descending');
    await expect(table.getByRole('row').nth(1)).toContainText('Frozen peas');
    await expect(table.getByRole('row').nth(1)).toContainText('$4.50');
  });

  test('combines status, location and text filters', async ({ page }) => {
    await page.getByRole('button', { name: /^Expired/ }).click();
    await expect(page.getByRole('rowheader')).toHaveText([/Milk/]);
    await page.getByRole('button', { name: /^All/ }).click();
    await page.getByLabel('Location').selectOption({ label: 'Fridge' });
    await page.getByLabel('Filter products').fill('egg');
    await expect(page.getByRole('rowheader')).toHaveText([/Eggs/]);
    await page.getByLabel('Filter products').fill('tahini');
    await expect(page.getByText('No products match these filters.')).toBeVisible();
  });

  test('scrolls the table sideways below 820 px', async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    const scroller = page.locator('.pv-table-scroll').first();
    const [scrollWidth, clientWidth] = await scroller.evaluate((element) => [
      element.scrollWidth,
      element.clientWidth,
    ]);
    expect(scrollWidth).toBeGreaterThan(clientWidth);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      412,
    );
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the w-stock baseline', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('stock-overview.png');
  });
});
