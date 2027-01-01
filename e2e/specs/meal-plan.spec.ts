import { test, expect } from '@playwright/test';
import { connect, fixture, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';
for (const platform of ['web', 'android'] as const) {
  test(platform + ' weekly plan and cooking with undo', { tag: '@visual' }, async ({ page }) => {
    test.skip(platform === 'android' && page.viewportSize()?.width !== 412, 'Phone screen');
    await page.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'));
    await mockGrocy(page);
    for (const [path, file] of [
      ['objects/recipes', 'meal-catalog'],
      ['recipes/fulfillment', 'meal-check'],
      ['objects/meal_plan', 'meal-today'],
      ['objects/meal_plan_sections', 'objects-meal_plan_sections'],
      ['objects/products', 'objects-products'],
    ] as const) {
      await page.route('**/api/' + path, (r) => r.fulfill({ json: fixture(file) }));
    }
    let cooked = false;
    let undone = false;
    await page.route('**/api/objects/stock_log?*', async (r) => {
      if (!decodeURIComponent(r.request().url()).includes('recipe_id=')) return r.fallback();
      return r.fulfill({ json: fixture(cooked ? 'meal-changes' : 'meal-before') });
    });
    await page.route('**/api/recipes/-27/consume', (r) => {
      cooked = true;
      return r.fulfill({ status: 204 });
    });
    await page.route('**/api/stock/transactions/*/undo', (r) => {
      undone = true;
      return r.fulfill({ status: 204 });
    });
    // Tablet screenshots include the confirmation from the initial connection.
    await connect(page, 'https://grocy.home.lan', 'recorded-key', platform);
    const today = page.locator('pv-today section');
    await expect(today).toBeVisible();
    await expect(today).toHaveScreenshot(platform + '-today.png');
    await today.getByRole('button', { name: 'Consume ingredients' }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
    await expect.poll(() => undone).toBe(true);
    await page.goto('/meal-plan');
    const icons = page.locator(platform === 'web' ? '.days h2 button svg' : 'h3 button svg');
    await expect(icons).toHaveCount(platform === 'web' ? 7 : 1);
    if (platform === 'android')
      await expect(
        page.getByRole('button', { name: 'Tuesday 15 December, 1 meal' }),
      ).toHaveAttribute('aria-pressed', 'true');
    const offsets = await icons.evaluateAll((elements) =>
      elements.map((icon) => {
        const button = icon.closest('button')?.getBoundingClientRect();
        if (!button) throw new Error('Missing day button');
        const box = icon.getBoundingClientRect();
        return Math.max(
          Math.abs(box.x + box.width / 2 - button.x - button.width / 2),
          Math.abs(box.y + box.height / 2 - button.y - button.height / 2),
        );
      }),
    );
    expect(Math.max(...offsets)).toBeLessThanOrEqual(0.5);
    await expect(page.getByText('Peas on toast').first()).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expect(page).toHaveScreenshot(platform + '-meal-plan.png');
    await page.getByRole('button', { name: 'Next week' }).click();
    await expect(page.getByText('Peas on toast')).toHaveCount(0);
    await page.getByRole('button', { name: 'Previous week' }).click();
    await page
      .getByRole('button', { name: /Add to / })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveScreenshot(platform + '-meal-add.png');
  });
}
