import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';
import { interactionCount, startCountingInteractions } from '../support/interactions';

async function openGallery(page: Page, platform: 'web' | 'android'): Promise<void> {
  await mockGrocy(page);
  await page.route('**/api/objects/*', async (route) => {
    await (route.request().method() === 'POST'
      ? route.fulfill({ json: { created_object_id: '9' } })
      : route.fallback());
  });
  await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
  await page.goto('/dev/create');
  await expect(page.getByRole('button', { name: 'Fridge' })).toBeVisible();
  await startCountingInteractions(page);
}

for (const platform of ['web', 'android'] as const) {
  test.describe(`create in place (${platform})`, () => {
    test.beforeEach(async ({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'The Android variant is checked at phone size',
      );
      await openGallery(page, platform);
    });

    test('W5: creates a product group in 2 interactions plus the name', async ({ page }) => {
      const name = page.getByLabel('Name', { exact: true });
      await expect(name).toHaveValue('Oat drink');
      await page.getByRole('button', { name: 'Choose a group' }).click();
      await page
        .getByRole('dialog', { name: 'Product group' })
        .getByRole('searchbox')
        .fill('Fermented foods');
      await page.getByRole('button', { name: 'Create “Fermented foods”' }).click();
      await expect(page.getByRole('button', { name: 'Fermented foods' })).toBeFocused();
      expect(await interactionCount(page)).toBe(2);
      await expect(name).toHaveValue('Oat drink');
      await expect(page.getByLabel('Note')).toHaveValue('Keep cold');
    });

    test('W6: creates a location in 2 interactions plus the name', async ({ page }) => {
      await page.getByRole('button', { name: 'New location' }).click();
      const dialog = page.getByRole('dialog', { name: 'New location' });
      await dialog.getByLabel('Name', { exact: true }).fill('Garage freezer');
      await expectNoSeriousA11yViolations(page);
      await dialog.getByRole('button', { name: 'Create' }).click();
      await expect(dialog).toBeHidden();
      expect(await interactionCount(page)).toBe(2);
      await expect(page.getByRole('button', { name: 'Garage freezer' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByRole('button', { name: 'New location' })).toBeFocused();
    });
  });
}

test('matches the a-create-loc baselines', { tag: '@visual' }, async ({ page }) => {
  test.skip(page.viewportSize()?.width !== 412, 'The Android dialog is checked at phone size');
  await openGallery(page, 'android');
  await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
  await page.getByRole('button', { name: 'New location' }).click();
  await page
    .getByRole('dialog', { name: 'New location' })
    .getByLabel('Name', { exact: true })
    .fill('Garage freezer');
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('android-create-location.png', { animations: 'disabled' });
});
