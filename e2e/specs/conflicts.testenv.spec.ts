import { expect, test } from '@playwright/test';
import { connect, grocyAmount, testEnvironmentKey } from '../support/grocy';

const GREEK_YOGHURT = 3;
const GROCY = 'http://127.0.0.1:9283/api';

// A second API client, standing in for another device using the same Grocy.
async function otherDevice(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${GROCY}/${path}`, {
    method,
    headers: { 'GROCY-API-KEY': testEnvironmentKey(), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return text === '' ? null : (JSON.parse(text) as unknown);
}

// Grocy undo restores the exact stock entries, so the seeded due dates stay as they were.
async function undo(transactionId: string): Promise<void> {
  await otherDevice('POST', `stock/transactions/${transactionId}/undo`);
}

async function purchaseOnOtherDevice(): Promise<string> {
  const rows = (await otherDevice('POST', `stock/products/${String(GREEK_YOGHURT)}/add`, {
    amount: 1,
  })) as { transaction_id: string }[];
  return rows[0]?.transaction_id ?? '';
}

async function undoLatestBooking(): Promise<void> {
  const rows = (await otherDevice(
    'GET',
    `objects/stock_log?query%5B%5D=product_id%3D${String(GREEK_YOGHURT)}&query%5B%5D=undone%3D0&order=id%3Adesc&limit=1`,
  )) as { transaction_id: string }[];
  await undo(rows[0]?.transaction_id ?? '');
}

function uniqueCode(): string {
  return `29${String(Date.now()).slice(-10)}`;
}

test.describe('booking conflicts against the test Grocy', { tag: '@testenv' }, () => {
  test.beforeEach(async ({ page, baseURL }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto(`/stock/${String(GREEK_YOGHURT)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Greek yoghurt' })).toBeVisible();
  });

  test('asks before consuming after a purchase on another device (S3)', async ({ page }) => {
    const shown = await grocyAmount(GREEK_YOGHURT);
    const purchase = await purchaseOnOtherDevice();
    await page.locator('.summary__primary').first().click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Greek yoghurt was changed on another device',
    });
    await expect(dialog).toContainText(
      `Grocy now has ${String(shown + 1)} after a purchase on another device. Your Consume 1 was not sent.`,
    );
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(shown + 1);
    await dialog.getByRole('button', { name: `Consume 1 of ${String(shown + 1)}` }).click();
    await expect(page.locator('pv-snackbar')).toContainText('Consumed 1 Pot of Greek yoghurt');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(shown);
    await undoLatestBooking();
    await undo(purchase);
  });

  test('books nothing when the conflict is cancelled', async ({ page }) => {
    const shown = await grocyAmount(GREEK_YOGHURT);
    const purchase = await purchaseOnOtherDevice();
    await page.locator('.summary__primary').first().click();
    const dialog = page.getByRole('alertdialog');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(shown + 1);
    await undo(purchase);
  });
});

test.describe('failed bookings against the test Grocy', { tag: '@testenv' }, () => {
  test('shows a booking Grocy refused as a failed row and retries it once (S3)', async ({
    page,
    baseURL,
  }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto('/stock');
    const before = await grocyAmount(GREEK_YOGHURT);
    let refused = false;
    await page.route(`**/api/stock/products/${String(GREEK_YOGHURT)}/consume`, (route) => {
      if (refused) return route.fallback();
      refused = true;
      return route.fulfill({ status: 400, json: { error_message: 'Refused by the test' } });
    });
    await page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }).click();
    const row = page.getByRole('group', { name: 'Greek yoghurt, not saved' });
    await expect(row).toContainText('“Consume 1” was not saved');
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before);
    await row.getByRole('button', { name: 'Retry' }).click();
    await expect(page.locator('pv-snackbar')).toContainText('Consumed 1 Pot of Greek yoghurt');
    await expect(row).toBeHidden();
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before - 1);
    await undoLatestBooking();
  });

  test('discards a failed booking without sending it', async ({ page, baseURL }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto('/stock');
    const before = await grocyAmount(GREEK_YOGHURT);
    await page.route(`**/api/stock/products/${String(GREEK_YOGHURT)}/consume`, (route) =>
      route.fulfill({ status: 400, json: { error_message: 'Refused by the test' } }),
    );
    await page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }).click();
    const row = page.getByRole('group', { name: 'Greek yoghurt, not saved' });
    await row.getByRole('button', { name: 'Discard' }).click();
    await expect(row).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Consume 1 Pot of Greek yoghurt' }),
    ).toBeVisible();
    expect(await grocyAmount(GREEK_YOGHURT)).toBe(before);
  });
});

test.describe('duplicate barcodes against the test Grocy', { tag: '@testenv' }, () => {
  test('moves a barcode that belongs to Greek yoghurt to the new product (S4)', async ({
    page,
    baseURL,
  }) => {
    const code = uniqueCode();
    const created = (await otherDevice('POST', 'objects/product_barcodes', {
      product_id: GREEK_YOGHURT,
      barcode: code,
    })) as { created_object_id: string };
    const name = `Fage Total 0% ${code}`;
    await connect(page, baseURL ?? '', testEnvironmentKey());
    await page.goto('/stock');
    await page.getByRole('button', { name: 'New product' }).click();
    const drawer = page.getByRole('dialog', { name: 'New product' });
    await drawer.getByLabel('Name *').fill(name);
    await drawer
      .getByRole('checkbox', { name: /Purchase now/ })
      .or(drawer.getByRole('switch', { name: /Purchase now/ }))
      .click();
    const barcode = drawer.getByLabel('Barcodes');
    await barcode.fill(code);
    await barcode.press('Enter');
    const card = drawer.getByRole('alert');
    await expect(card).toContainText('This barcode belongs to Greek yoghurt');
    await expect(card).toContainText(
      `You are creating “${name}”. In Grocy a barcode can belong to only one product.`,
    );
    await card.getByRole('button', { name: 'Move the barcode to this product' }).click();
    await drawer.getByRole('button', { name: 'Save product' }).click();
    await expect(drawer).toBeHidden();
    const rows = (await otherDevice(
      'GET',
      `objects/product_barcodes?query%5B%5D=barcode%3D${code}`,
    )) as { id: number; product_id: number }[];
    const products = (await otherDevice(
      'GET',
      `objects/products?query%5B%5D=name%3D${encodeURIComponent(name)}`,
    )) as { id: number }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(Number(created.created_object_id));
    expect(rows[0]?.product_id).toBe(products[0]?.id);
    await otherDevice('DELETE', `objects/product_barcodes/${created.created_object_id}`);
    await otherDevice('DELETE', `objects/products/${String(products[0]?.id)}`);
  });
});
