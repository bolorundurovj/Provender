import { expect, test } from '@playwright/test';
import { connect, grocyAmount, testEnvironmentKey } from '../support/grocy';
import { interactionCount, startCountingInteractions } from '../support/interactions';

const GREEK_YOGHURT = 3;

test.describe('stock workflows against the test Grocy', { tag: '@testenv' }, () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page, baseURL }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto('/stock');
    await expect(page.getByRole('rowheader', { name: /Greek yoghurt/ })).toBeVisible();
  });

  test('W1 consumes one in a single interaction and W10 undoes it in Grocy', async ({ page }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await startCountingInteractions(page);
    await page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }).click();
    await expect(
      page.locator('pv-snackbar').filter({ hasText: 'Consumed 1 Pot of Greek yoghurt' }),
    ).toBeVisible();
    expect(await interactionCount(page)).toBe(1);
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
    expect(await interactionCount(page)).toBe(2);
  });

  test('a double tap books once', async ({ page }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }).dblclick();
    await expect(page.locator('pv-snackbar').filter({ hasText: 'Consumed 1 Pot' })).toBeVisible();
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
  });
});
