import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';

async function openJournal(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto('/journal');
  await expect(page.getByRole('heading', { level: 1, name: 'Stock journal' })).toBeVisible();
  await expect(page.getByText('Purchase · 3 Packs of Frozen peas')).toBeVisible();
}

test.describe('stock journal (web)', () => {
  test.beforeEach(async ({ page }) => {
    await openJournal(page, 'web');
  });

  test('shows bookings in a table and filters by type', async ({ page }) => {
    const width = await page.getByRole('table').evaluate((table) => ({
      table: table.clientWidth,
      container: table.parentElement?.clientWidth ?? 0,
    }));
    expect(width.table).toBeGreaterThanOrEqual(width.container - 1);
    await expect(page.getByRole('table').getByRole('rowheader')).toHaveCount(5);
    await expect(page.getByRole('button', { name: /^Undo / })).toHaveCount(1);
    await page
      .getByRole('group', { name: 'Booking type' })
      .getByRole('button', { name: 'Consume' })
      .click();
    await expect(page.getByText('No entries yet.')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the w-journal baseline', { tag: '@visual' }, async ({ page }) => {
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('journal.png');
  });
});

test.describe('stock journal (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android journal is checked at phone size');
    await openJournal(page, 'android');
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-journal baselines', { tag: '@visual' }, async ({ page }) => {
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('android-journal.png');
  });
});
