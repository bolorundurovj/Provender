import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';

async function openGallery(page: Page, platform: 'web' | 'android' = 'web'): Promise<void> {
  await page.goto(`/dev/overlays?platform=${platform}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Overlays' })).toBeVisible();
}

test.describe('overlays', () => {
  test('Esc closes the top overlay first and focus returns to the trigger', async ({ page }) => {
    await openGallery(page);
    const trigger = page.getByRole('button', { name: 'Open drawer' });
    await trigger.click();
    const drawer = page.getByRole('dialog', { name: 'Sample drawer' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByLabel('Name')).toBeFocused();
    await drawer.getByRole('button', { name: 'Open nested dialog' }).click();
    const nested = page.getByRole('dialog', { name: 'New store' });
    await expect(nested).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(nested).toBeHidden();
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Open nested dialog' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('back closes the top overlay before navigating', async ({ page }) => {
    await openGallery(page, 'android');
    await page.getByRole('button', { name: 'Open sheet' }).click();
    const sheet = page.getByRole('dialog', { name: 'Sample sheet' });
    await sheet.getByRole('button', { name: 'Open nested dialog' }).click();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'New store' })).toBeHidden();
    await expect(sheet).toBeVisible();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/dev\/overlays/);
    await expect(page.getByRole('button', { name: 'Open sheet' })).toBeFocused();
  });

  test('keeps focus trapped inside a dialog', async ({ page }) => {
    await openGallery(page);
    await page.getByRole('button', { name: 'Open dialog' }).click();
    const dialog = page.getByRole('dialog', { name: 'Sample dialog' });
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }
  });

  test('confirm states the impact and returns the choice', async ({ page }) => {
    await openGallery(page);
    await page.getByRole('button', { name: 'Delete location' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Delete location Cellar?' });
    await expect(confirm).toContainText('3 products use Cellar as their default location.');
    await confirm.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Deleted')).toBeVisible();
  });

  test('snackbar dismisses after 6 seconds and Undo runs once', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-12T10:00:00Z') });
    await openGallery(page);
    await page.clock.pauseAt(new Date('2026-12-12T10:05:00Z'));
    await page.getByRole('button', { name: 'Consume 1' }).click();
    const snackbar = page.locator('pv-snackbar');
    await page.clock.runFor(100);
    await expect(snackbar).toContainText('Consumed 1 Pot of Greek yoghurt');
    await page.clock.runFor(5_700);
    await expect(snackbar).toBeVisible();
    await page.clock.runFor(300);
    await expect(snackbar).toBeHidden();
    await page.getByRole('button', { name: 'Consume 1' }).click();
    await page.clock.runFor(100);
    await snackbar.getByRole('button', { name: 'Undo' }).click();
    await page.clock.runFor(100);
    await expect(snackbar).toBeHidden();
    await expect(page.getByText('Undone 1')).toBeVisible();
  });

  test('reduced motion disables the slide animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openGallery(page);
    await page.getByRole('button', { name: 'Open drawer' }).click();
    const panel = page.locator('pv-overlay-panel');
    expect(await panel.evaluate((element) => getComputedStyle(element).animationDuration)).toBe(
      '0.2s',
    );
    await page.keyboard.press('Escape');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Open drawer' }).click();
    expect(await panel.evaluate((element) => getComputedStyle(element).animationDuration)).toBe(
      '0s',
    );
  });

  const views = [
    ['web', 'drawer'],
    ['web', 'wide-drawer'],
    ['web', 'menu'],
    ['web', 'dialog'],
    ['android', 'sheet'],
    ['android', 'fullscreen'],
    ['android', 'dialog'],
  ] as const;

  for (const [platform, kind] of views) {
    test(
      `${platform} ${kind} passes axe and matches the baseline`,
      { tag: '@visual' },
      async ({ page }) => {
        await openGallery(page, platform);
        await page.getByRole('button', { name: `Open ${kind}`, exact: true }).click();
        await expect(page.locator('pv-overlay-panel')).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`overlay-${platform}-${kind}.png`);
      },
    );
  }

  for (const platform of ['web', 'android'] as const) {
    test(
      `${platform} snackbar and confirm match the baseline`,
      { tag: '@visual' },
      async ({ page }) => {
        await openGallery(page, platform);
        await page.getByRole('button', { name: 'Consume 1' }).click();
        await expect(page.locator('pv-snackbar')).toBeVisible();
        await expect(page).toHaveScreenshot(`snackbar-${platform}.png`);
        await page.getByRole('button', { name: 'Delete location' }).click();
        await expect(page.getByRole('alertdialog')).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expect(page).toHaveScreenshot(`confirm-${platform}.png`);
      },
    );
  }
});
