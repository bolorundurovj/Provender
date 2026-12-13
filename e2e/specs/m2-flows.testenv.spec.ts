import { expect, type Page, test } from '@playwright/test';
import { connect, grocyAmount, testEnvironmentKey } from '../support/grocy';
import { interactionCount, startCountingInteractions } from '../support/interactions';
import { expectNoSeriousA11yViolations } from '../support/a11y';

// M2 acceptance (PROVE-47): the approved flows against the test Grocy, with the number of
// interactions (pointer activations) each one takes. Every test undoes its own bookings.
const GREEK_YOGHURT = 3;
const GROCY = 'http://127.0.0.1:9283/api';

async function undoLatestBooking(productId: number): Promise<void> {
  const headers = { 'GROCY-API-KEY': testEnvironmentKey() };
  const rows = (await (
    await fetch(
      `${GROCY}/objects/stock_log?query%5B%5D=product_id%3D${String(productId)}&query%5B%5D=undone%3D0&order=id%3Adesc&limit=1`,
      { headers },
    )
  ).json()) as { transaction_id: string }[];
  await fetch(`${GROCY}/stock/transactions/${rows[0]?.transaction_id ?? ''}/undo`, {
    method: 'POST',
    headers,
  });
}

async function open(page: Page, baseURL: string | undefined, platform: 'web' | 'android') {
  await connect(page, baseURL ?? '', testEnvironmentKey(), platform);
  await expect(page.getByRole('main')).toBeVisible();
}

for (const platform of ['web', 'android'] as const) {
  test.describe(`M2 flows on ${platform}`, { tag: '@testenv' }, () => {
    test.beforeEach(({ page }) => {
      test.skip(
        platform === 'android' && page.viewportSize()?.width !== 412,
        'The Android flows run at phone size',
      );
    });

    test('FW-find-book: find a product and consume one from the result', async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, platform);
      const before = await grocyAmount(GREEK_YOGHURT);
      await startCountingInteractions(page);
      if (platform === 'web') {
        await page.keyboard.press('Control+k');
      } else {
        await page.getByRole('link', { name: 'Search Provender' }).click();
      }
      await page.getByLabel('Search Grocy').fill('yog');
      await page
        .getByRole('group', { name: 'Actions for Greek yoghurt' })
        .getByRole('button', { name: 'Consume 1' })
        .click();
      await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
      const count = await interactionCount(page);
      test.info().annotations.push({ type: 'interactions', description: String(count) });
      expect(count).toBe(platform === 'web' ? 1 : 2);
      await expectNoSeriousA11yViolations(page);
      await undoLatestBooking(GREEK_YOGHURT);
    });

    test('FA-attention: act on a due soon product where it is listed (W4)', async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, platform);
      const before = await grocyAmount(GREEK_YOGHURT);
      await startCountingInteractions(page);
      await page.getByRole('button', { name: /^Due soon\W+1/ }).click();
      await page.getByRole('button', { name: 'Consume 1, Greek yoghurt' }).click();
      await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
      const count = await interactionCount(page);
      test.info().annotations.push({ type: 'interactions', description: String(count) });
      expect(count).toBe(2);
      await expectNoSeriousA11yViolations(page);
      await undoLatestBooking(GREEK_YOGHURT);
    });

    test('FA-book-details: purchase with the product defaults from the product page', async ({
      page,
      baseURL,
    }) => {
      await open(page, baseURL, platform);
      await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
      const before = await grocyAmount(GREEK_YOGHURT);
      await startCountingInteractions(page);
      await page.getByRole('button', { name: 'Purchase', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Purchase · Greek yoghurt' });
      await dialog
        .getByRole('button', { name: platform === 'web' ? 'Purchase 1 Pot' : 'Purchase' })
        .last()
        .click();
      await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before + 1);
      const count = await interactionCount(page);
      test.info().annotations.push({ type: 'interactions', description: String(count) });
      expect(count).toBe(2);
      await undoLatestBooking(GREEK_YOGHURT);
    });
  });
}
