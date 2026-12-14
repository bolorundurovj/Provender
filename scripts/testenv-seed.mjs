import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_GROCY_URL = 'http://127.0.0.1:9283';
export const CREDENTIALS_FILE = resolve('test/.testenv.json');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const ADMIN = { username: 'admin', password: 'admin' };
const KEY_DESCRIPTION = 'provender-test';
export const DEFAULT_BARCODE_BUDDY_URL = 'http://127.0.0.1:9284';
const BB_ADMIN = { username: 'admin', password: 'admin-test' };
const BB_GROCY_API_URL = 'http://grocy/api/';
const DAY_MS = 86_400_000;

export function assertTestEnvironment(url) {
  const target = new URL(url);
  if (
    !LOCAL_HOSTS.has(target.hostname) ||
    target.protocol !== 'http:' ||
    !['9283', '9285'].includes(target.port) ||
    target.pathname !== '/' ||
    target.search ||
    target.hash ||
    target.username ||
    target.password
  ) {
    throw new Error(
      `Refusing to seed ${url}: only a local disposable test environment may be seeded.`,
    );
  }
}

export function isoDate(offsetDays, today = new Date()) {
  return new Date(today.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

export function seedPlan(today = new Date()) {
  return {
    locations: [
      { name: 'Fridge', is_freezer: 0 },
      { name: 'Freezer', is_freezer: 1 },
      { name: 'Pantry', is_freezer: 0 },
    ],
    quantityUnits: [
      { name: 'Piece', name_plural: 'Pieces' },
      { name: 'Pack', name_plural: 'Packs' },
      { name: 'Pot', name_plural: 'Pots' },
    ],
    productGroups: [{ name: 'Dairy' }, { name: 'Bakery' }, { name: 'Frozen' }],
    stores: [{ name: 'Supermarket' }],
    products: [
      {
        name: 'Milk',
        group: 'Dairy',
        location: 'Fridge',
        unit: 'Pack',
        dueType: 2,
        stock: [{ amount: 1, due: isoDate(-2, today) }],
        barcode: '4008452011004',
        expect: 'expired',
      },
      {
        name: 'Bread',
        group: 'Bakery',
        location: 'Pantry',
        unit: 'Piece',
        dueType: 1,
        stock: [{ amount: 1, due: isoDate(-1, today) }],
        expect: 'overdue',
      },
      {
        name: 'Greek yoghurt',
        group: 'Dairy',
        location: 'Fridge',
        unit: 'Pot',
        dueType: 1,
        stock: [{ amount: 2, due: isoDate(2, today) }],
        expect: 'due soon',
      },
      {
        name: 'Eggs',
        group: 'Dairy',
        location: 'Fridge',
        unit: 'Piece',
        dueType: 1,
        minStock: 6,
        stock: [{ amount: 2, due: isoDate(20, today) }],
        barcode: '4006040000016',
        expect: 'below min. stock',
      },
      {
        name: 'Frozen peas',
        group: 'Frozen',
        location: 'Freezer',
        unit: 'Pack',
        dueType: 1,
        stock: [{ amount: 3, due: isoDate(120, today) }],
        expect: 'ok',
      },
      {
        name: 'Butter',
        group: 'Dairy',
        location: 'Fridge',
        unit: 'Pack',
        dueType: 1,
        stock: [],
        expect: 'not in stock',
      },
    ],
    unknownBarcodes: ['5201054017135'],
  };
}

class GrocyClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.cookie = '';
    this.apiKey = '';
  }

  async login(attempts = 30) {
    let response = await this.postLogin();
    for (let attempt = 1; response.status >= 500 && attempt < attempts; attempt += 1) {
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000));
      response = await this.postLogin();
    }
    const cookies = response.headers.getSetCookie().map((value) => value.split(';')[0]);
    if (response.status !== 302 || cookies.length === 0) {
      throw new Error(`Login failed with status ${String(response.status)}.`);
    }
    this.cookie = cookies.join('; ');
  }

  postLogin() {
    return fetch(`${this.baseUrl}/login`, {
      method: 'POST',
      body: new URLSearchParams(ADMIN),
      redirect: 'manual',
    });
  }

  async createApiKey() {
    await fetch(`${this.baseUrl}/manageapikeys/new?description=${KEY_DESCRIPTION}`, {
      headers: { cookie: this.cookie },
      redirect: 'manual',
    });
    const page = await (
      await fetch(`${this.baseUrl}/manageapikeys`, { headers: { cookie: this.cookie } })
    ).text();
    const pattern = new RegExp(
      `data-apikey-key="([0-9a-f]+)"\\s+data-apikey-description="${KEY_DESCRIPTION}"`,
      'g',
    );
    const keys = [...page.matchAll(pattern)].map((match) => match[1]);
    const key = keys.at(-1);
    if (!key) {
      throw new Error('Could not read the created API key from the API keys page.');
    }
    this.apiKey = key;
  }

  async api(method, path, body) {
    const response = await fetch(`${this.baseUrl}/api/${path}`, {
      method,
      headers: { 'GROCY-API-KEY': this.apiKey, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${method} ${path} failed (${String(response.status)}): ${text}`);
    }
    return text ? JSON.parse(text) : null;
  }

  async create(entity, fields) {
    const result = await this.api('POST', `objects/${entity}`, fields);
    return Number(result.created_object_id);
  }

  async ensure(entity, fields) {
    const existing = await this.api('GET', `objects/${entity}`);
    const match = existing.find((item) => item.name === fields.name);
    return match ? Number(match.id) : this.create(entity, fields);
  }
}

export function assertBarcodeBuddyTestEnvironment(url) {
  const target = new URL(url);
  if (
    !LOCAL_HOSTS.has(target.hostname) ||
    target.protocol !== 'http:' ||
    target.port !== '9284' ||
    target.pathname !== '/'
  ) {
    throw new Error(
      `Refusing to configure ${url}: only the local test Barcode Buddy may be set up.`,
    );
  }
}

export function readBarcodeBuddyKeys(page) {
  return [...page.matchAll(/showQrCode\('([A-Za-z0-9]+)'\)/g)].map((match) => match[1]);
}

class BarcodeBuddyClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.cookies = new Map();
  }

  async request(path, body) {
    const response = await fetch(`${this.baseUrl}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ') },
      ...(body ? { body: new URLSearchParams(body) } : {}),
      redirect: 'manual',
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const separator = pair.indexOf('=');
      this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  }

  async setUp(grocyApiKey) {
    await this.request('login.php');
    const created = await this.request('login.php', {
      button_create: '1',
      username: BB_ADMIN.username,
      password: BB_ADMIN.password,
      password_r: BB_ADMIN.password,
    });
    if (created.status !== 302) {
      throw new Error(`Barcode Buddy user creation failed with status ${String(created.status)}.`);
    }
    const setup = await this.request('setup.php', {
      GROCY_API_URL: BB_GROCY_API_URL,
      GROCY_API_KEY: grocyApiKey,
    });
    if (setup.status !== 302) {
      throw new Error('Barcode Buddy could not connect to the test Grocy.');
    }
    await this.request('menu/apimanagement.php', { generate: '1' });
    const page = await (await this.request('menu/apimanagement.php')).text();
    const key = readBarcodeBuddyKeys(page).at(-1);
    if (!key) {
      throw new Error('Could not read the created Barcode Buddy API key.');
    }
    return key;
  }
}

async function seed(client, plan) {
  const existing = await client.api('GET', 'objects/products');
  if (existing.length > 0) {
    throw new Error('Grocy already has products. Run "npm run testenv:reset" before seeding.');
  }

  const ids = { locations: {}, units: {}, groups: {}, stores: {}, products: {} };
  for (const location of plan.locations) {
    ids.locations[location.name] = await client.ensure('locations', location);
  }
  for (const unit of plan.quantityUnits) {
    ids.units[unit.name] = await client.ensure('quantity_units', unit);
  }
  for (const group of plan.productGroups) {
    ids.groups[group.name] = await client.ensure('product_groups', group);
  }
  for (const store of plan.stores) {
    ids.stores[store.name] = await client.ensure('shopping_locations', store);
  }

  await client.ensure('shopping_lists', { name: 'Weekly shop' });
  await client.ensure('tasks', { name: 'Pick up recycling bags', due_date: isoDate(0) });
  await client.ensure('tasks', { name: 'Book boiler service' });
  await client.ensure('chores', {
    name: 'Water the herbs',
    period_type: 'daily',
    period_interval: 2,
    start_date: isoDate(-4),
  });
  await client.ensure('batteries', { name: 'Kitchen scale', charge_interval_days: 30 });
  await client.ensure('chores', { name: 'Clean the fridge', period_type: 'manually' });
  await client.create('quantity_unit_conversions', {
    from_qu_id: ids.units.Pack,
    to_qu_id: ids.units.Piece,
    factor: 6,
  });

  for (const product of plan.products) {
    const unitId = ids.units[product.unit];
    const id = await client.create('products', {
      name: product.name,
      product_group_id: ids.groups[product.group],
      location_id: ids.locations[product.location],
      qu_id_purchase: unitId,
      qu_id_stock: unitId,
      qu_id_consume: unitId,
      qu_id_price: unitId,
      min_stock_amount: product.minStock ?? 0,
      due_type: product.dueType,
      default_best_before_days: 7,
      shopping_location_id: ids.stores.Supermarket,
    });
    ids.products[product.name] = id;
    if (product.barcode) {
      await client.create('product_barcodes', { product_id: id, barcode: product.barcode });
    }
    for (const entry of product.stock) {
      await client.api('POST', `stock/products/${String(id)}/add`, {
        amount: entry.amount,
        best_before_date: entry.due,
        price: 1.5,
        location_id: ids.locations[product.location],
        shopping_location_id: ids.stores.Supermarket,
      });
    }
  }

  const recipeId = await client.ensure('recipes', { name: 'Peas on toast' });
  await client.create('recipes_pos', {
    recipe_id: recipeId,
    product_id: ids.products.Bread,
    amount: 1,
    qu_id: ids.units.Piece,
  });
  await client.create('recipes_pos', {
    recipe_id: recipeId,
    product_id: ids.products['Frozen peas'],
    amount: 1,
    qu_id: ids.units.Pack,
  });
  await client.api('POST', 'stock/shoppinglist/add-product', {
    product_id: ids.products.Butter,
    list_id: 1,
    product_amount: 1,
  });
  return ids;
}

export async function verify(client) {
  const volatile = await client.api('GET', 'stock/volatile');
  const names = (list) => list.map((item) => item.product?.name ?? item.name).sort();
  const state = {
    expired: names(volatile.expired_products),
    overdue: names(volatile.overdue_products),
    dueSoon: names(volatile.due_products),
    belowMinStock: names(volatile.missing_products),
  };
  checkSeededStock(state);
  return state;
}

export function checkSeededStock(state) {
  const expected = {
    expired: ['Milk'],
    overdue: ['Bread', 'Milk'],
    dueSoon: ['Greek yoghurt'],
    belowMinStock: ['Eggs'],
  };
  for (const [status, products] of Object.entries(expected)) {
    const actual = state[status];
    if (actual.length !== products.length || products.some((name) => !actual.includes(name))) {
      throw new Error(
        `Unexpected ${status} stock: expected ${products.join(', ')}, got ${actual.join(', ')}`,
      );
    }
  }
}

async function main() {
  const baseUrl = process.env.TESTENV_GROCY_URL ?? DEFAULT_GROCY_URL;
  assertTestEnvironment(baseUrl);
  const client = new GrocyClient(baseUrl);
  await client.login();
  await client.createApiKey();
  await seed(client, seedPlan());
  const state = await verify(client);
  const barcodeBuddyUrl = process.env.TESTENV_BARCODE_BUDDY_URL ?? DEFAULT_BARCODE_BUDDY_URL;
  assertBarcodeBuddyTestEnvironment(barcodeBuddyUrl);
  const barcodeBuddyApiKey = await new BarcodeBuddyClient(barcodeBuddyUrl).setUp(client.apiKey);
  mkdirSync(dirname(CREDENTIALS_FILE), { recursive: true });
  writeFileSync(
    CREDENTIALS_FILE,
    `${JSON.stringify(
      { grocyUrl: baseUrl, grocyApiKey: client.apiKey, barcodeBuddyUrl, barcodeBuddyApiKey },
      null,
      2,
    )}\n`,
  );
  console.log('Seeded test Grocy:', JSON.stringify(state));
  console.log('Connected test Barcode Buddy to Grocy.');
  console.log(`Test credentials written to ${CREDENTIALS_FILE} (git-ignored).`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
