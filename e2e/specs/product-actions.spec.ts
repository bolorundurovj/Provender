import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';
import { interactionCount, startCountingInteractions } from '../support/interactions';

async function openStock(page: Page, platform: 'web' | 'android'): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await page.route('**/api/stock/shoppinglist/*', (route) => route.fulfill({ status: 204 }));
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  if (platform === 'android') {
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Stock' })
      .click();
  } else {
    await page.goto('/stock');
  }
  await expect(page.getByRole('button', { name: 'More actions for Greek yoghurt' })).toBeVisible();
}

for (const platform of ['web', 'android'] as const) {
  test.describe(`product actions (${platform})`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'The Android sheet is checked at phone size',
      );
      await openStock(page, platform);
    });

    test('W3: adds the product to the shopping list in 1 interaction from the actions', async ({
      page,
    }) => {
      await page.getByRole('button', { name: 'More actions for Greek yoghurt' }).click();
      const actions = page.getByRole('dialog', { name: 'Actions for Greek yoghurt' });
      await expect(actions).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await startCountingInteractions(page);
      const add = actions.getByRole('button', { name: 'Add to shopping list' });
      await expect(add).toBeEnabled();
      const added = page.waitForRequest('**/api/stock/shoppinglist/add-product');
      await add.click();
      expect((await added).postDataJSON()).toEqual({
        product_id: 3,
        list_id: 1,
        product_amount: 1,
      });
      await expect(
        page
          .locator('.snackbar__message, .mat-mdc-snack-bar-label', {
            hasText: 'Added 1 Pot of Greek yoghurt to the shopping list',
          })
          .first(),
      ).toBeVisible();
      expect(await interactionCount(page)).toBe(1);
      await expect(actions).toBeHidden();
    });
  });
}

test('matches the a-actions baselines', { tag: '@visual' }, async ({ page }) => {
  test.skip(page.viewportSize()?.width !== 412, 'The Android sheet is checked at phone size');
  await openStock(page, 'android');
  await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'More actions for Greek yoghurt' }).click();
  await expect(page.getByRole('dialog', { name: 'Actions for Greek yoghurt' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('android-actions.png', { animations: 'disabled' });
});
