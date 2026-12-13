import { expect, test } from '@playwright/test';
import {
  connect,
  grocyAmount,
  grocyEntries,
  latestLogRow,
  shoppingListAmount,
  testEnvironmentKey,
} from '../support/grocy';
import { interactionCount, startCountingInteractions } from '../support/interactions';

const GREEK_YOGHURT = 3;

// Grocy merges added stock into an entry with the same due date and location, and undoing the
// booking then removes the whole entry; a date no other entry has keeps each test's stock apart.
let dueOffset = 0;
function uniqueDueDate(): string {
  dueOffset += 1;
  const date = new Date(
    Date.UTC(2040, 0, 1) + (Date.now() % 100_000) * 86_400_000 + dueOffset * 86_400_000,
  );
  return date.toISOString().slice(0, 10);
}

test.describe('stock journal against the test Grocy', { tag: '@testenv' }, () => {
  test('undoes the newest booking from the journal and shows it as undone', async ({
    page,
    baseURL,
  }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await page.locator('.summary__primary').first().click();
    await expect(page.locator('pv-snackbar')).toContainText('Consumed 1 Pot of Greek yoghurt');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await page.goto('/journal');
    const undo = page.getByRole('button', { name: 'Undo Consume · 1 Pot of Greek yoghurt' });
    await undo.click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
    const row = page.getByRole('row', { name: /Consume · 1 Pot of Greek yoghurt/ }).first();
    await expect(row).toContainText('Undone');
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({
      transaction_type: 'consume',
      undone: 1,
    });
  });
});

test.describe('transfer and inventory against the test Grocy', { tag: '@testenv' }, () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
  });

  test('books inventory corrections down and up as Grocy journal entries', async ({ page }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    const snackbar = page.locator('pv-snackbar');
    await page.getByRole('button', { name: 'Inventory', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Inventory · Greek yoghurt' });
    await dialog.getByRole('button', { name: 'Decrease New stock amount' }).click();
    await dialog.getByRole('button', { name: 'Save stock amount' }).click();
    await expect(dialog).toBeHidden();
    await expect(snackbar).toContainText('Stock amount of Greek yoghurt is now');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({
      transaction_type: 'inventory-correction',
      amount: -1,
      undone: 0,
    });
    await snackbar.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
    await page.getByRole('button', { name: 'Inventory', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Inventory · Greek yoghurt' });
    await dialog.getByRole('button', { name: 'Increase New stock amount' }).click();
    await dialog.getByLabel('Due date for added stock').fill(uniqueDueDate());
    await dialog.getByRole('button', { name: 'Save stock amount' }).click();
    await expect(dialog).toBeHidden();
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before + 1);
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({
      transaction_type: 'inventory-correction',
      amount: 1,
      undone: 0,
    });
    await snackbar.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
  });

  test('transfers to another location and undoes it', async ({ page }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await page.getByRole('button', { name: 'Transfer', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Transfer · Greek yoghurt' });
    await dialog.getByRole('button', { name: 'Freezer' }).click();
    await dialog.getByRole('button', { name: 'Transfer 1 Pot' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('pv-snackbar')).toContainText(
      'Transferred 1 Pot of Greek yoghurt from Fridge to Freezer',
    );
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({ undone: 0 });
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before);
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(async () => (await latestLogRow(GREEK_YOGHURT))?.undone).toBe(1);
  });
});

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

test.describe('dashboard bookings against the test Grocy', { tag: '@testenv' }, () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
  });

  test('Consume 1 and Spoiled from the dashboard book in Grocy and undo from the toast', async ({
    page,
  }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true }).click();
    await expect(page.locator('pv-snackbar')).toContainText('Consumed 1 Pot of Greek yoghurt');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);

    await page.getByRole('button', { name: 'Consume 1 of Greek yoghurt as spoiled' }).click();
    await expect(page.locator('pv-snackbar')).toContainText(
      'Consumed 1 Pot of Greek yoghurt (spoiled)',
    );
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await expect(page.locator('.journal').first()).toContainText(
      'Consume (spoiled) · 1 Pot of Greek yoghurt',
    );
    await page.locator('.journal').first().getByRole('button', { name: /^Undo/ }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
    await expect(page.locator('.journal').first()).toContainText('Undone');
  });
});

test.describe('status drawer against the test Grocy', { tag: '@testenv' }, () => {
  test('adds a below-min product to the shopping list and Undo removes it', async ({
    page,
    baseURL,
  }) => {
    const EGGS = 4;
    await connect(page, baseURL ?? '', testEnvironmentKey());
    const before = await shoppingListAmount(EGGS);
    await page.getByRole('button', { name: /^Below min\. stock\W+1/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Below min. stock amount' });
    await drawer.getByRole('button', { name: 'Add to shopping list, Eggs' }).click();
    await expect(page.locator('pv-snackbar')).toContainText('of Eggs to the shopping list');
    await expect(drawer.getByRole('button', { name: 'On the list, Eggs' })).toBeDisabled();
    expect(await shoppingListAmount(EGGS)).toBeGreaterThan(before);
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => shoppingListAmount(EGGS)).toBe(before);
  });
});

test.describe('product page against the test Grocy', { tag: '@testenv' }, () => {
  test('consumes exactly one stock entry and shows the amount Grocy confirms', async ({
    page,
    baseURL,
  }) => {
    const pots = (amount: number): string => `${String(amount)} ${amount === 1 ? 'Pot' : 'Pots'}`;
    const before = await grocyEntries(GREEK_YOGHURT);
    const total = await grocyAmount(GREEK_YOGHURT);
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
    const amount = page.locator('.summary__amount');
    await expect(amount).toHaveText(pots(total));
    const sent = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith('/consume'),
    );
    await page.locator('.entries__consume').first().click();
    const body = JSON.parse((await sent).postData() ?? '{}') as {
      amount: number;
      stock_entry_id: string;
    };
    await expect(page.locator('pv-snackbar')).toContainText(
      `Consumed ${pots(body.amount)} of Greek yoghurt`,
    );
    const after = await grocyEntries(GREEK_YOGHURT);
    const gone = before.filter((entry) => !after.some((left) => left.id === entry.id));
    expect(gone.map((entry) => entry.stock_id)).toEqual([body.stock_entry_id]);
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(total - body.amount);
    await expect(amount).toHaveText(pots(total - body.amount));
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(total);
  });
});

test.describe('purchase against the test Grocy', { tag: '@testenv' }, () => {
  test('purchases with the product defaults and undoes from the toast', async ({
    page,
    baseURL,
  }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await page.getByRole('button', { name: 'Purchase', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Purchase · Greek yoghurt' });
    await dialog.getByRole('button', { name: 'Purchase 1 Pot' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('pv-snackbar')).toContainText('Purchased 1 Pot of Greek yoghurt');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before + 1);
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({
      transaction_type: 'purchase',
      amount: 1,
      undone: 0,
    });
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
  });
});

test.describe('consume dialog against the test Grocy', { tag: '@testenv' }, () => {
  test('records a spoiled consume in the stock log and undoes it', async ({ page, baseURL }) => {
    const before = await grocyAmount(GREEK_YOGHURT);
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await page.getByRole('button', { name: 'Consume…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Consume · Greek yoghurt' });
    await dialog.getByRole('switch', { name: 'Spoiled' }).click();
    await dialog.getByRole('button', { name: 'Consume 1 Pot' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('pv-snackbar')).toContainText(
      'Consumed 1 Pot of Greek yoghurt (spoiled)',
    );
    expect(await latestLogRow(GREEK_YOGHURT)).toMatchObject({
      transaction_type: 'consume',
      spoiled: 1,
      amount: -1,
      undone: 0,
    });
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await page.locator('pv-snackbar').getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => grocyAmount(GREEK_YOGHURT)).toBe(before);
  });
});
