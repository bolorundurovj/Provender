import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';

async function start(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
}

async function settleForScreenshot(page: Page): Promise<void> {
  await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
}

const palette = (page: Page) => page.getByRole('dialog', { name: 'Search' });

test.describe('search palette (web)', () => {
  test.beforeEach(async ({ page }) => {
    await start(page, 'web');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  });

  test('opens with Ctrl K, moves with the arrow keys and opens a product with Enter', async ({
    page,
  }) => {
    await page.keyboard.press('Control+k');
    await expect(palette(page)).toBeVisible();
    const input = palette(page).getByLabel('Search Grocy');
    await expect(input).toBeFocused();
    await input.fill('yog');
    await expect(
      palette(page)
        .getByRole('button', { name: /Greek yoghurt/ })
        .first(),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('ArrowDown');
    await expect(palette(page).locator('.result__main').first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(input).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(palette(page)).toBeHidden();
    await expect(page).toHaveURL(/\/stock\/3$/);
  });

  test('closes with Esc and gives focus back, also from other pages', async ({ page }) => {
    await page.goto('/journal');
    await expect(page.getByRole('heading', { level: 1, name: 'Stock journal' })).toBeVisible();
    await expect(page.getByText('Purchase · 3 Packs of Frozen peas')).toBeVisible();
    // The first main button can be the connection notice's Retry; use a stable journal control.
    const newest = page.getByRole('button', { name: 'All', exact: true });
    await newest.focus();
    await page.keyboard.press('Meta+k');
    await expect(palette(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toBeHidden();
    await expect(newest).toBeFocused();
  });

  test('offers Create "tahini", which opens the product form with the name', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await palette(page).getByLabel('Search Grocy').fill('tahini');
    await expect(palette(page)).toContainText('No product named “tahini”.');
    await palette(page).getByRole('button', { name: 'Create “tahini”' }).click();
    const form = page.getByRole('dialog', { name: 'New product' });
    await expect(form.getByLabel('Name *')).toHaveValue('Tahini');
  });

  test('matches the w-palette baseline', { tag: '@visual' }, async ({ page }) => {
    await page.keyboard.press('Control+k');
    await palette(page).getByLabel('Search Grocy').fill('yog');
    await expect(palette(page).locator('.result')).toHaveCount(1);
    await settleForScreenshot(page);
    await expect(page).toHaveScreenshot('palette.png', { animations: 'disabled' });
  });
});

test.describe('search (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android search is checked at phone size');
    await start(page, 'android');
    await page.getByRole('link', { name: 'Search Provender' }).click();
    await expect(page).toHaveURL(/\/search$/);
  });

  test('finds a product and books from the result', async ({ page }) => {
    await page.getByLabel('Search Grocy').fill('yog');
    const actions = page.getByRole('group', { name: 'Actions for Greek yoghurt' });
    await expect(actions.getByRole('button', { name: 'Consume 1' })).toBeEnabled();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-search baseline', { tag: '@visual' }, async ({ page }) => {
    await page.getByLabel('Search Grocy').fill('yog');
    await expect(page.locator('.result')).toHaveCount(1);
    await settleForScreenshot(page);
    await expect(page).toHaveScreenshot('android-search.png', { animations: 'disabled' });
  });

  test('matches the a-search-none baseline', { tag: '@visual' }, async ({ page }) => {
    await page.getByLabel('Search Grocy').fill('tahini');
    await expect(page.getByText('No product named “tahini”.')).toBeVisible();
    await settleForScreenshot(page);
    await expect(page).toHaveScreenshot('android-search-none.png', { animations: 'disabled' });
  });
});
