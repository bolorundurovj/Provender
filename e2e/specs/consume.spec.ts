import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

async function openConsume(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await page.route('**/api/stock/products/3/consume', (route) =>
    route.fulfill({ json: fixture('booking-consume') }),
  );
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto('/stock/3');
  await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
  await page
    .getByRole('button', { name: platform === 'web' ? 'Consume…' : 'Consume', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Consume · Greek yoghurt' })).toBeVisible();
}

test.describe('consume (web)', () => {
  test.beforeEach(async ({ page }) => {
    await openConsume(page, 'web');
  });

  test('consumes as spoiled from a location', async ({ page }) => {
    const drawer = page.getByRole('dialog', { name: 'Consume · Greek yoghurt' });
    await expect(drawer.getByText('2 Pots available')).toBeVisible();
    await drawer.getByRole('button', { name: 'Fridge (2)' }).click();
    await drawer.getByRole('switch', { name: 'Spoiled' }).click();
    await expectNoSeriousA11yViolations(page);
    const sent = page.waitForRequest('**/api/stock/products/3/consume');
    await drawer.getByRole('button', { name: 'Consume 1 Pot' }).click();
    expect((await sent).postDataJSON()).toEqual({ amount: 1, spoiled: true, location_id: 2 });
    await expect(drawer).toBeHidden();
  });
});

test.describe('consume (android)', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android dialog is checked at phone size');
    await openConsume(page, 'android');
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-consume baselines', { tag: '@visual' }, async ({ page }) => {
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('android-consume.png', { animations: 'disabled' });
  });
});
