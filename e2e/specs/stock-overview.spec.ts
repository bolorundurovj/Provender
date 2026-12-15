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

  test('offers journal and scanner shortcuts alongside product creation', async ({ page }) => {
    const actions = page.locator('.page-header__actions');
    await expect(actions.getByRole('button', { name: 'New product' })).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Status' }).getByRole('button', { name: /All/ }),
    ).toBeVisible();
    await actions.getByRole('link', { name: 'Stock journal' }).click();
    await expect(page).toHaveURL(/\/journal$/);
    await page.goBack();
    await actions.getByRole('link', { name: 'Scan' }).click();
    await expect(page).toHaveURL(/\/scan$/);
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

test.describe('Android stock overview', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      page.viewportSize()?.width !== 412,
      'The Android stock overview is checked at phone size',
    );
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key', 'android');
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Stock' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
    await expect(page.locator('.row__name')).toHaveCount(5);
  });

  test('lists products most urgent first and combines the filters', async ({ page }) => {
    const names = page.locator('.row__name');
    await expect(names).toHaveText(['Milk', 'Bread', 'Greek yoghurt', 'Eggs', 'Frozen peas']);
    await page
      .getByRole('group', { name: 'Status' })
      .getByRole('button', { name: /^Expired/ })
      .click();
    await expect(names).toHaveText(['Milk']);
    await page.getByRole('group', { name: 'Status' }).getByRole('button', { name: /^All/ }).click();
    await page
      .getByRole('group', { name: 'Location' })
      .getByRole('button', { name: 'Fridge' })
      .click();
    await page.getByLabel('Filter products').fill('yog');
    await expect(names).toHaveText(['Greek yoghurt']);
    await page.getByLabel('Filter products').fill('peas');
    await expect(page.getByText('No products match these filters.')).toBeVisible();
  });

  test('groups by product group from the app bar', async ({ page }) => {
    await page.getByRole('button', { name: 'Group by product group' }).click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Bakery', 'Dairy', 'Frozen']);
    await expect(page.getByRole('button', { name: 'Show as one list' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('link', { name: 'Stock journal' })).toHaveAttribute(
      'href',
      '/journal',
    );
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-stock baselines', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('android-stock.png');
  });
});
