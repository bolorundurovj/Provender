import { expect, type Page, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { openMocked, fixture, mockGrocy } from '../support/grocy';

async function openShoppingList(
  page: Page,
  platform: 'web' | 'android',
  includeDone = false,
): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
  await mockGrocy(page);
  if (includeDone) {
    const rows = fixture('objects-shopping-list') as {
      id: number;
      product_id: number | null;
      note: string | null;
      amount: number;
      shopping_list_id: number;
      done: number;
      qu_id: number;
      row_created_timestamp: string;
    }[];
    const first = rows[0];
    if (!first) throw new Error('Shopping list fixture has no rows');
    const doneRows = [
      ...rows.map((row) => ({ ...row, done: 1 })),
      {
        ...first,
        id: 2,
        product_id: null,
        note: 'Paper towels',
        done: 1,
      },
    ];
    await page.route('**/api/objects/shopping_list**', (route) => {
      if (new URL(route.request().url()).pathname.endsWith('/objects/shopping_list')) {
        return route.fulfill({ json: doneRows });
      }
      return route.fallback();
    });
  }
  await openMocked(page, '/shopping-list', platform);
  await expect(page.getByRole('heading', { level: 1, name: 'Shopping list' })).toBeVisible();
  if (!includeDone) await expect(page.getByRole('heading', { name: 'Dairy' })).toBeVisible();
}

test.describe('shopping list', () => {
  test('shows grouped products and list actions', async ({ page }) => {
    await openShoppingList(page, 'web');
    await expect(page.getByText('Butter')).toBeVisible();
    const sidebar = page.locator('.sidebar');
    if (await sidebar.isVisible()) {
      await expect(sidebar.locator('a[href="/shopping-list"] .nav__badge')).toHaveText('1');
    }
    const addButtonLocator = page.locator('.shopping__add button');
    await expect(addButtonLocator).toBeEnabled();
    await expect(page.locator('.shopping__add pv-icon')).toHaveCount(0);
    const box = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return { x, y, width, center: y + height / 2 };
        });
    const field = await box('.shopping__add-field');
    const add = await box('.shopping__add button');
    expect(add.x - field.x - field.width).toBeCloseTo(8, 0);
    const label = await box('.shopping__quick-add h2');
    expect(label.center).toBeCloseTo((await box('.shopping__chips button')).center, 0);
    const lists = await box('.shopping__side-card');
    const actions = await box('.shopping__side-card:last-child');
    const main = await box('.shopping__main');
    const choice = await box('.shopping__list-picker button');
    const row = await box('.shopping-row');
    if (lists.y === main.y) {
      expect(main.width).toBeCloseTo(2 * lists.width + 16, 0);
    }
    expect(choice.width).toBeCloseTo(lists.width - 2, 0);
    expect(choice.center).toBeCloseTo((await box('.shopping__list-picker button span')).center, 0);
    expect((await box('.shopping__list-actions button')).width).toBeCloseTo(actions.width - 2, 0);
    expect(row.width).toBeCloseTo(main.width - 2, 0);
    await expect(page.locator('.shopping__list-actions button')).toHaveCount(5);
    for (const selector of [
      '.shopping-row input',
      '.shopping-row__tile',
      '.shopping-row__amount',
    ]) {
      expect(Math.abs(row.center - (await box(selector)).center)).toBeLessThan(1);
    }
    await expect(
      page.getByRole('button', { name: 'Add products below min. stock amount' }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('keeps counts visible when switching lists and confirms deletion of a secondary list', async ({
    page,
  }) => {
    await openShoppingList(page, 'web');
    await page.getByRole('button', { name: 'Weekly shop 0' }).click();
    await expect(page.getByText('This shopping list is empty.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Shopping list 1' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete list' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('This list has 0 items.');
  });

  test('matches the w-shop screen', { tag: '@visual' }, async ({ page }) => {
    if ((page.viewportSize()?.width ?? 0) > 1200) {
      await page.setViewportSize({ width: 1920, height: 1000 });
    }
    await openShoppingList(page, 'web');
    await expect(page).toHaveScreenshot('shopping-list.png', { animations: 'disabled' });
  });

  test(
    'shows a full-width note suggestion instead of stock chips',
    { tag: '@visual' },
    async ({ page }) => {
      await openShoppingList(page, 'web');
      await page.locator('#shopping-query').fill('dsa');
      await expect(page.locator('.shopping__quick-add')).toHaveCount(0);
      await expect(page.locator('.shopping__main')).toHaveScreenshot('note-suggestion.png');
    },
  );

  test('matches the shopping item editor', { tag: '@visual' }, async ({ page }) => {
    await openShoppingList(page, 'web');
    await page.getByRole('button', { name: /Butter/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Butter' });
    await expect(dialog).toBeVisible();
    const bounds = await dialog.evaluate(
      (el) => el.getBoundingClientRect().toJSON() as { top: number; width: number; x: number },
    );
    const width = page.viewportSize()?.width ?? 0;
    expect(bounds.width).toBe(Math.min(460, width - 32));
    expect(bounds.top).toBeCloseTo(Math.min(80, (page.viewportSize()?.height ?? 0) / 10), 0);
    expect(bounds.x + bounds.width / 2).toBeCloseTo(width / 2, 0);
    await expect(dialog).toHaveScreenshot('shopping-item.png');
    await dialog.getByRole('button', { name: 'Increase amount' }).click();
    await expect(dialog.getByRole('spinbutton')).toHaveValue('2');
    await dialog.getByRole('button', { name: 'Decrease amount' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toBeHidden();
  });

  test('matches the new shopping list dialog', { tag: '@visual' }, async ({ page }) => {
    await openShoppingList(page, 'web');
    await page.getByRole('button', { name: 'New list' }).click();
    await expect(page.getByRole('dialog', { name: 'New shopping list' })).toBeVisible();
    const top = await page.getByRole('dialog').evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeCloseTo(Math.min(120, (page.viewportSize()?.height ?? 0) * 0.15), 0);
    await expect(page).toHaveScreenshot('new-shopping-list.png', { animations: 'disabled' });
  });

  test('shows the designed new-list dialog and passes accessibility', async ({ page }) => {
    await openShoppingList(page, 'web');
    await page.getByRole('button', { name: 'New list' }).click();
    const dialog = page.getByRole('dialog', { name: 'New shopping list' });
    await expect(dialog).toContainText('Items can then be added to it.');
    await expect(dialog.getByLabel('Name')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-shop screen', { tag: '@visual' }, async ({ page }) => {
    test.skip(
      page.viewportSize()?.width !== 412,
      'The Android shopping list is checked at phone size',
    );
    await openShoppingList(page, 'android');
    await expect(page).toHaveScreenshot('android-shopping-list.png', { animations: 'disabled' });
  });

  test('matches the a-shop-item sheet', { tag: '@visual' }, async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'Android shopping is checked at phone size');
    await openShoppingList(page, 'android');
    await page.getByRole('button', { name: /Butter/ }).click();
    await expect(page.getByRole('dialog', { name: 'Butter' })).toBeVisible();
    await expect(page).toHaveScreenshot('android-shopping-item.png', { animations: 'disabled' });
  });

  test('matches the a-shop-lists and a-shop-more states', { tag: '@visual' }, async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'Android shopping is checked at phone size');
    await openShoppingList(page, 'android');
    await page.getByRole('button', { name: 'Switch shopping list' }).click();
    await expect(page.getByRole('complementary', { name: 'Shopping list actions' })).toBeVisible();
    await expect(page).toHaveScreenshot('android-shopping-lists.png', { animations: 'disabled' });
    await page.getByRole('button', { name: 'Shopping list options' }).click();
    await expect(page.getByRole('button', { name: 'Clear list' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Weekly shop' })).toBeHidden();
  });

  test('offers to add done products to stock and keeps done notes removable', async ({ page }) => {
    await openShoppingList(page, 'web', true);
    await expect(page.getByRole('button', { name: 'Add done items to stock' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Done/ })).toBeVisible();
  });

  test('reviews the done items before they are purchased @visual', async ({ page }) => {
    await openShoppingList(page, 'web', true);
    const details = fixture('stock-product-details') as { product: Record<string, unknown> };
    await page.route('**/api/stock/products/6', (route) =>
      route.fulfill({
        json: { ...details, product: { ...details.product, id: 6, name: 'Butter' } },
      }),
    );
    await page.getByRole('button', { name: 'Add done items to stock' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add done items to stock' });
    await expect(sheet.getByText('Note only, removed from the list')).toBeVisible();
    await expect(sheet.getByText(/^To Fridge · .*1\.50 per/)).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Purchase 1 product' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /Only remove/ })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expect(page).toHaveScreenshot('shopping-put-away.png', { animations: 'disabled' });
  });

  test('reviews the done items in the Android sheet @visual', async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'The Android sheet is checked at phone size');
    await openShoppingList(page, 'android', true);
    const details = fixture('stock-product-details') as { product: Record<string, unknown> };
    await page.route('**/api/stock/products/6', (route) =>
      route.fulfill({
        json: { ...details, product: { ...details.product, id: 6, name: 'Butter' } },
      }),
    );
    await page.getByRole('button', { name: 'Shopping list options' }).click();
    await page.getByRole('button', { name: 'Add done items to stock' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add done items to stock' });
    await expect(sheet.getByText('Note only, removed from the list')).toBeVisible();
    await expect(sheet.getByText(/^To Fridge · .*1\.50 per/)).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Purchase 1 product' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: /Only remove/ })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await expect(page).toHaveScreenshot('android-shopping-put-away.png', {
      animations: 'disabled',
    });
  });

  test('opens item details with amount, note and product actions', async ({ page }) => {
    await openShoppingList(page, 'web');
    await page.getByRole('button', { name: /Butter/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Butter' });
    await expect(sheet.getByRole('spinbutton', { name: 'Amount' })).toBeVisible();
    await expect(sheet.getByLabel('Note')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Purchase now' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Product details' })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Remove from list' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('opens the Android list and action menu', async ({ page }) => {
    test.skip(page.viewportSize()?.width !== 412, 'Android shopping is checked at phone size');
    await openShoppingList(page, 'android');
    await page.getByRole('button', { name: 'Switch shopping list' }).click();
    await expect(page.getByRole('complementary', { name: 'Shopping list actions' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Weekly shop' })).toBeVisible();
  });

  test('confirms list deletion with the number of items', async ({ page }) => {
    test.skip(
      page.viewportSize()?.width !== 412,
      'List actions are checked on Android at phone size',
    );
    await openShoppingList(page, 'android');
    await page.getByRole('button', { name: 'Shopping list options' }).click();
    await page.getByRole('button', { name: 'Delete list' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Delete Shopping list?' });
    await expect(dialog).toContainText('This list has 1 item.');
    await expect(dialog.getByRole('button', { name: 'Delete list' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible();
  });
});
