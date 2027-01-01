import { test, expect } from '@playwright/test';
import { openMocked, fixture, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';
for (const platform of ['web', 'android'] as const) {
  test(platform + ' recipe list and scaled ingredients', { tag: '@visual' }, async ({ page }) => {
    test.skip(platform === 'android' && page.viewportSize()?.width !== 412, 'Phone screen');
    await mockGrocy(page);
    for (const name of ['meal_plan', 'meal_plan_sections'])
      await page.route('**/api/objects/' + name, (r) =>
        r.fulfill({ json: fixture('objects-' + name) }),
      );
    let count = 1;
    await page.route(/\/api\/objects\/recipes(?:\?|$)/, (r) =>
      r.fulfill({ json: fixture('objects-recipes') }),
    );
    await page.route('**/api/recipes/fulfillment', (r) =>
      r.fulfill({ json: fixture('recipes-fulfillment') }),
    );
    await page.route('**/api/recipes/1/fulfillment', (r) =>
      r.fulfill({ json: fixture('recipe-fulfillment-' + String(count)) }),
    );
    await page.route('**/api/objects/recipes_pos_resolved*', (r) =>
      r.fulfill({ json: fixture('recipe-ingredients-' + String(count)) }),
    );
    await page.route('**/api/objects/recipes/1', (r) => {
      count = (r.request().postDataJSON() as { desired_servings: number }).desired_servings;
      return r.fulfill({ status: 204 });
    });
    await openMocked(page, '/recipes', platform);
    const card = page.getByRole('link', { name: /Peas on toast/ });
    await expect(card).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expect(page).toHaveScreenshot(platform + '-recipes.png');
    await card.click();
    if (platform === 'android') {
      await expect(
        page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Recipes' }),
      ).toHaveAttribute('aria-current', 'page');
    }
    await expect(page.getByText(/Bread/).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Consume .*ingredients/ })).toBeEnabled();
    await expect(page).toHaveScreenshot(platform + '-recipe.png');
    await page.getByRole('button', { name: 'More servings' }).click();
    await expect(page.getByText(/1 ingredient missing/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Consume .*ingredients/ })).toBeDisabled();
    await expectNoSeriousA11yViolations(page);
    await expect(page).toHaveScreenshot(platform + '-recipe-missing.png');
    await page.getByRole('button', { name: 'Add to meal plan' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Add ingredient' }).click();
    await expect(page.getByRole('dialog', { name: 'Add ingredient' })).toBeVisible();
    await page.keyboard.press('Escape');
    if (platform === 'web') {
      await page.getByRole('link', { name: 'Back to recipes' }).click();
      await expect(card).toBeVisible();
      await page.getByRole('button', { name: 'Add recipe' }).click();
      await expect(page.getByRole('dialog', { name: 'New recipe' })).toBeVisible();
      await page.keyboard.press('Escape');
    }
  });
}

for (const platform of ['web', 'android'] as const) {
  test(
    platform + ' new recipe editor with draft ingredients',
    { tag: '@visual' },
    async ({ page }) => {
      test.skip(platform === 'android' && page.viewportSize()?.width !== 412, 'Phone screen');
      await mockGrocy(page);
      await page.route(/\/api\/objects\/recipes(?:\?|$)/, (r) =>
        r.fulfill({ json: fixture('objects-recipes') }),
      );
      await page.route('**/api/recipes/fulfillment', (r) =>
        r.fulfill({ json: fixture('recipes-fulfillment') }),
      );
      await openMocked(page, '/recipes', platform);
      await page.getByRole('button', { name: 'Add recipe' }).click();
      const editor = page.getByRole('dialog', { name: 'New recipe' });
      await expect(editor).toBeVisible();
      await editor.getByLabel('Name *').fill('Tomato soup');
      await editor.getByRole('button', { name: 'Add ingredient' }).click();
      const row = page.getByRole('dialog', { name: 'Add ingredient' });
      await row.getByRole('combobox', { name: 'Product' }).selectOption({ index: 1 });
      await row.getByRole('spinbutton', { name: 'Amount' }).fill('2');
      await row.getByRole('button', { name: 'Add', exact: true }).click();
      await expect(row).toBeHidden();
      await expect(editor.getByRole('button', { name: /^Edit 2 / })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await expect(page).toHaveScreenshot(platform + '-recipe-editor.png');
    },
  );
}
