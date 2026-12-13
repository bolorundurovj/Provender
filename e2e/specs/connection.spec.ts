import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, fixture, mockGrocy } from '../support/grocy';

async function start(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  await connect(page, 'https://grocy.home.lan', 'recorded-key');
  await expect(
    page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true }),
  ).toBeVisible();
}

async function settleForScreenshot(page: Page): Promise<void> {
  await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
}

test.describe('connection states (S2, S3)', () => {
  test.beforeEach(async ({ page }) => {
    await start(page);
  });

  test('asks for a new key when Grocy answers 401', async ({ page }) => {
    await page.route('**/api/**', (route) =>
      route.fulfill({ status: 401, json: { error_message: 'Unauthorized' } }),
    );
    await page.reload();
    const card = page.getByRole('alert').filter({ hasText: 'Grocy rejected the API key' });
    await expect(card).toContainText(
      'The server responded with 401. The key may have been deleted. Create a new key in Grocy under Settings › Manage API keys.',
    );
    await expectNoSeriousA11yViolations(page);
    await card.getByRole('button', { name: 'Enter a new key' }).click();
    await expect(page).toHaveURL(/\/connect$/);
  });

  test('explains an unreachable server and shows the cached stock read-only', async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort('connectionrefused'));
    await page.reload();
    const card = page.getByRole('alert').filter({ hasText: "Can't reach grocy.home.lan" });
    await expect(card).toContainText(
      'Check that this device is on your home network or VPN. The last loaded stock overview is still available to read.',
    );
    await card.getByRole('button', { name: 'View offline' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Offline.' })).toHaveText(
      /^\s*Offline\. Showing stock as of \d\d:\d\d\. Bookings are disabled until the connection returns\.\s*$/,
    );
    await expect(
      page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true }),
    ).toBeDisabled();
  });

  test('disables bookings while the device is offline and loads again afterwards', async ({
    page,
    context,
  }) => {
    await context.setOffline(true);
    const banner = page.getByRole('status').filter({ hasText: 'Offline.' });
    await expect(banner).toContainText('Bookings are disabled until the connection returns.');
    const consume = page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true });
    await expect(consume).toBeDisabled();
    await context.setOffline(false);
    await expect(banner).toBeHidden();
    await expect(consume).toBeEnabled();
  });

  test('offers Cancel for a booking Grocy has not answered for 8 seconds', async ({ page }) => {
    test.setTimeout(45_000);
    await page.route('**/api/stock/products/3/consume', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 15_000));
      await route.fulfill({ json: fixture('booking-consume') }).catch(() => undefined);
    });
    await page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true }).click();
    const notice = page.getByRole('status').filter({ hasText: 'Grocy has not responded' });
    await expect(notice).toHaveText(
      /Grocy has not responded for 8 seconds\. The booking is still being sent\.\s*Cancel/,
      { timeout: 12_000 },
    );
    await notice.getByRole('button', { name: 'Cancel' }).click();
    await expect(notice).toBeHidden();
  });

  test('matches the connection state baselines', { tag: '@visual' }, async ({ page }) => {
    await page.route('**/api/**', (route) => route.abort('connectionrefused'));
    await page.reload();
    await expect(page.getByText("Can't reach grocy.home.lan")).toBeVisible();
    await settleForScreenshot(page);
    await expect(page).toHaveScreenshot('connection-unreachable.png', { animations: 'disabled' });
    await page.getByRole('button', { name: 'View offline' }).click();
    await settleForScreenshot(page);
    await expect(page).toHaveScreenshot('connection-offline.png', { animations: 'disabled' });
  });
});
