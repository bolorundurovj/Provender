import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

export function fixture(name: string): unknown {
  const file = JSON.parse(readFileSync(`test/fixtures/grocy/4.7.1/${name}.json`, 'utf8')) as {
    response: { body: unknown };
  };
  return file.response.body;
}

const ROUTES: Readonly<Record<string, string>> = {
  'system/info': 'system-info',
  'system/config': 'system-config',
  user: 'user',
  'user/settings/stock_due_soon_days': 'user-setting-due-soon-days',
  'user/settings': 'user-settings',
  stock: 'stock',
  'stock/volatile': 'stock-volatile',
  'objects/product_groups': 'objects-product-groups',
  'objects/locations': 'objects-locations',
  'objects/quantity_units': 'objects-quantity-units',
  'objects/stock_log': 'stock-log',
  'objects/products': 'objects-products',
  'objects/shopping_list': 'objects-shopping-list',
  'objects/shopping_lists': 'objects-shopping-lists',
  users: 'users-list',
  'users/1/permissions': 'user-permissions-admin',
  'objects/permission_hierarchy': 'permission-hierarchy',
  'stock/products/3': 'stock-product-details',
  'stock/products/3/entries': 'stock-product-entries',
  'stock/products/3/locations': 'stock-product-locations',
  'stock/locations/2/entries': 'stock-locations-entries',
  'objects/product_barcodes': 'objects-product-barcodes',
  'objects/quantity_unit_conversions': 'objects-quantity-unit-conversions',
  'objects/userfields': 'objects-userfields',
  'objects/shopping_locations': 'objects-shopping-locations',
  'objects/chores': 'objects-chores',
  chores: 'chores',
  'objects/tasks': 'objects-tasks',
  tasks: 'tasks',
  'objects/task_categories': 'objects-task_categories',
  'objects/batteries': 'objects-batteries',
  batteries: 'batteries',
  'objects/recipes': 'objects-recipes',
  'objects/recipes_pos': 'objects-recipes_pos',
  'recipes/fulfillment': 'recipes-fulfillment',
  'objects/meal_plan': 'objects-meal_plan',
  'objects/meal_plan_sections': 'objects-meal_plan_sections',
};

export async function mockGrocy(page: Page): Promise<void> {
  // Only the Grocy origin: external /api/ URLs (Open Food Facts etc.) are not Grocy.
  await page.route('https://grocy.home.lan/api/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api\//, '');
    const name =
      ROUTES[path] ??
      (/^stock\/locations\/\d+\/entries$/.test(path)
        ? 'stock-locations-entries'
        : /^stock\/products\/\d+$/.test(path)
          ? 'stock-product-details'
          : /^stock\/products\/\d+\/entries$/.test(path)
            ? 'stock-product-entries'
            : /^stock\/products\/\d+\/locations$/.test(path)
              ? 'stock-product-locations'
              : undefined);
    if (name) {
      await route.fulfill({ json: fixture(name) });
      return;
    }
    // Later page.route handlers run first; only truly unhandled calls reach this.
    throw new Error(
      `Unhandled mocked Grocy request: ${request.method()} ${path}. ` +
        'Add a fixture to ROUTES or a page.route in the test.',
    );
  });
}

// Start each mocked workflow with its own synthetic connection. Connect, shell and
// live-server tests still use the form. Never copy browser state between cases.
export async function openMocked(
  page: Page,
  path: string,
  platform: 'web' | 'android' = 'web',
): Promise<void> {
  // A blank same-origin document lets us initialise IndexedDB before Angular boots.
  await page.route(
    '**/__mock_setup',
    (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Test setup</title>',
      }),
    { times: 1 },
  );
  await page.goto('/__mock_setup');
  await page.evaluate(async (shell) => {
    sessionStorage.setItem('provender.platform-preview', shell);
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('provender', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('secrets');
      open.onerror = () => {
        reject(open.error ?? new Error('Could not open the fixture database'));
      };
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('secrets', 'readwrite');
        tx.oncomplete = () => {
          resolve();
        };
        tx.onabort = () => {
          reject(tx.error ?? new Error('Could not initialise the mock connection'));
        };
        tx.objectStore('secrets').put(
          JSON.stringify({
            grocy: { baseUrl: 'https://grocy.home.lan', apiKey: 'recorded-key' },
            barcodeBuddy: null,
          }),
          'provender.connection',
        );
        db.close();
      };
    });
  }, platform);
  await page.goto(path);
  await expect(page).not.toHaveURL(/\/connect(?:[?#]|$)/);
}

export async function connect(
  page: Page,
  serverUrl: string,
  apiKey: string,
  platform: 'web' | 'android' = 'web',
): Promise<void> {
  await page.goto(`/connect${platform === 'android' ? '?platform=android' : ''}`);
  await page.getByLabel('Server URL').fill(serverUrl);
  await page.getByLabel('API key').fill(apiKey);
  if (serverUrl.startsWith('http://')) {
    await page.getByLabel(/Allow HTTP connections/).check();
  }
  await page.getByRole('button', { name: 'Test connection' }).click();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).not.toHaveURL(/connect/);
}

export function testEnvironmentKey(): string {
  const file = JSON.parse(readFileSync('test/.testenv.json', 'utf8')) as { grocyApiKey: string };
  return file.grocyApiKey;
}

export async function grocyAmount(productId: number): Promise<number> {
  const response = await fetch(`http://127.0.0.1:9283/api/stock/products/${String(productId)}`, {
    headers: { 'GROCY-API-KEY': testEnvironmentKey() },
  });
  const body = (await response.json()) as { stock_amount: number };
  return body.stock_amount;
}

export async function shoppingListAmount(productId: number): Promise<number> {
  const response = await fetch(
    `http://127.0.0.1:9283/api/objects/shopping_list?query%5B%5D=product_id%3D${String(productId)}`,
    { headers: { 'GROCY-API-KEY': testEnvironmentKey() } },
  );
  const rows = (await response.json()) as { amount: number; done: number }[];
  return rows.filter((row) => row.done === 0).reduce((sum, row) => sum + row.amount, 0);
}

export async function grocyEntries(
  productId: number,
): Promise<{ id: number; stock_id: string; amount: number }[]> {
  const response = await fetch(
    `http://127.0.0.1:9283/api/stock/products/${String(productId)}/entries`,
    { headers: { 'GROCY-API-KEY': testEnvironmentKey() } },
  );
  return (await response.json()) as { id: number; stock_id: string; amount: number }[];
}

export async function latestLogRow(
  productId: number,
): Promise<{ transaction_type: string; spoiled: number; amount: number; undone: number } | null> {
  const response = await fetch(
    `http://127.0.0.1:9283/api/objects/stock_log?query%5B%5D=product_id%3D${String(productId)}&order=id%3Adesc&limit=1`,
    { headers: { 'GROCY-API-KEY': testEnvironmentKey() } },
  );
  const rows = (await response.json()) as {
    transaction_type: string;
    spoiled: number;
    amount: number;
    undone: number;
  }[];
  return rows[0] ?? null;
}
