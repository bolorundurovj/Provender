import updated from '../../../../test/fixtures/grocy/4.7.1/object-update.json';
import { TestBed } from '@angular/core/testing';
import add from '../../../../test/fixtures/grocy/4.7.1/booking-add.json';
import created from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import barcodesFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-barcodes.json';
import stockLog from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import { type RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { json, productFixture as product, productRoutes } from '../../../testing/product-routes';
import { type HttpRequest } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CLOCK } from '../clock/clock';
import { CONNECTION_SOURCE } from '../connection/connection-config';
import { type ProductFormData, ProductForms } from './product-forms';
import { type ProductFormValues } from './product-save';

function setup(http = productRoutes()) {
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 13) },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  return { http, forms: TestBed.inject(ProductForms) };
}

async function loaded(forms: ProductForms, editId: number | null = null, seed = {}) {
  const data = await forms.load(editId, seed);
  if (!('values' in data)) throw new Error(`load failed: ${data.kind}`);
  return data;
}

const calls = (http: RoutedHttpPort, pattern: RegExp): HttpRequest[] =>
  http.requests.filter((request) => pattern.test(`${request.method} ${request.url}`));

const body = (request: HttpRequest | undefined): unknown =>
  request?.body?.type === 'json' ? request.body.value : undefined;

function withValues(data: ProductFormData, values: Partial<ProductFormValues>) {
  return { ...data.values, ...values };
}

describe('ProductForms.load', () => {
  it('lists the choices with product counts per group and defaults for a new product', async () => {
    const { forms } = setup();
    const data = await loaded(forms);
    expect(data.groups.map((group) => `${group.label} (${group.meta ?? ''})`)).toEqual([
      'Dairy (4 products)',
      'Bakery (1 product)',
      'Frozen (1 product)',
    ]);
    expect(data.locations.map((location) => location.label)).toEqual([
      'Fridge',
      'Freezer',
      'Pantry',
    ]);
    expect(data.units[2]).toEqual({ id: 4, label: 'Pot', plural: 'Pots' });
    expect(data.values).toMatchObject({
      name: '',
      locationId: 2,
      unitId: 2,
      defaultDueDays: 7,
      purchaseAmount: 1,
    });
  });

  it('drops draft references to items that no longer exist', async () => {
    const { forms } = setup();
    const data = await loaded(forms, null, {
      name: 'Oat drink',
      groupId: 99,
      locationId: 98,
      unitId: 3,
      storeId: 97,
      parentProductId: 96,
    });
    expect(data.values).toMatchObject({
      name: 'Oat drink',
      groupId: null,
      locationId: 2,
      unitId: 3,
      storeId: null,
      parentProductId: null,
    });
  });

  it('fills an existing product and its barcodes for editing', async () => {
    const http = productRoutes().route(/GET .*objects\/product_barcodes/, () =>
      json([
        ...barcodesFixture.response.body,
        { ...barcodesFixture.response.body[0], product_id: 3, barcode: '4001' },
      ]),
    );
    const { forms } = setup(http);
    const data = await loaded(forms, 3);
    expect(data.values).toMatchObject({ name: product.name, barcodes: ['4001'] });
    expect(data.values.purchaseAmount).toBeNull();
    expect(data.existingBarcodes).toEqual(['4001']);
    expect(data.products.some((choice) => choice.id === 3)).toBe(false);
  });

  it('returns the error when the lists cannot be read', async () => {
    const http = productRoutes().route(/GET .*objects\/locations/, () => ({ kind: 'network' }));
    const { forms } = setup(http);
    expect(await forms.load(null)).toMatchObject({ kind: 'Network' });
  });
});

describe('ProductSave', () => {
  it('creates the product, adds the new barcode and purchases into the default location', async () => {
    const { forms, http } = setup();
    const data = await loaded(forms);
    const values = withValues(data, { name: ' Oat drink ', barcodes: ['7310865004703'] });
    const save = forms.save(data, values, 'Purchase 1 Piece');
    expect(save.workflow.steps().map((step) => step.name)).toEqual([
      'Create product',
      'Add barcode 7310865004703',
      'Purchase 1 Piece',
    ]);
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(body(calls(http, /POST .*objects\/products$/)[0])).toMatchObject({
      name: 'Oat drink',
      location_id: 2,
      qu_id_stock: 2,
    });
    expect(body(calls(http, /POST .*product_barcodes$/)[0])).toEqual({
      product_id: 7,
      barcode: '7310865004703',
    });
    expect(body(calls(http, /stock\/products\/7\/add$/)[0])).toMatchObject({
      amount: 1,
      best_before_date: '2026-12-19',
      location_id: 2,
    });
    expect(save.productId).toBe(7);
    expect(save.purchase?.status).toBe('saved');
  });

  it('stores lookup source notes on newly added barcodes', async () => {
    const { forms, http } = setup();
    const data = await loaded(forms);
    const values = withValues(data, {
      name: 'Detergent',
      barcodes: ['61534049'],
      purchaseAmount: null,
    });
    const save = forms.save(data, values, 'Purchase 1 Piece', null, [], {
      '61534049': 'Matched via Open Products Facts',
    });
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(body(calls(http, /POST .*product_barcodes$/)[0])).toEqual({
      product_id: 7,
      barcode: '61534049',
      note: 'Matched via Open Products Facts',
    });
  });

  it('retries only the purchase after it failed, without creating the product again', async () => {
    let failPurchase = true;
    const http = productRoutes().route(/POST .*stock\/products\/7\/add$/, () =>
      failPurchase ? { kind: 'network' } : recordedOutcome(add),
    );
    const { forms } = setup(http);
    const data = await loaded(forms);
    const save = forms.save(data, withValues(data, { name: 'Oat drink' }), 'Purchase 1 Piece');
    expect(await save.workflow.run()).toMatchObject({ status: 'failed', step: 'Purchase 1 Piece' });
    failPurchase = false;
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(calls(http, /POST .*objects\/products$/)).toHaveLength(1);
    expect(calls(http, /stock\/products\/7\/add$/)).toHaveLength(2);
  });

  it('treats an unanswered purchase that Grocy booked as saved', async () => {
    let posted = false;
    const http = productRoutes()
      .route(/POST .*stock\/products\/7\/add$/, () => {
        posted = true;
        return { kind: 'network' };
      })
      .route(/GET .*objects\/stock_log/, () =>
        json(posted ? [{ ...stockLog.response.body[0], product_id: 7 }] : []),
      );
    const { forms } = setup(http);
    const data = await loaded(forms);
    const save = forms.save(data, withValues(data, { name: 'Oat drink' }), 'Purchase 1 Piece');
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(calls(http, /stock\/products\/7\/add$/)).toHaveLength(1);
  });

  it('continues a later save from what the failed attempt stored', async () => {
    const http = productRoutes().route(/POST .*product_barcodes$/, () => ({
      kind: 'response',
      response: { status: 400, contentType: 'application/json', body: '{"error_message":"x"}' },
    }));
    const { forms } = setup(http);
    const data = await loaded(forms);
    const values = withValues(data, { name: 'Oat drink', barcodes: ['111'], purchaseAmount: null });
    const first = forms.save(data, values, 'Purchase 1 Piece');
    expect(await first.workflow.run()).toMatchObject({ status: 'failed' });
    http.route(/POST .*product_barcodes$/, () => recordedOutcome(created));
    const second = forms.save(data, { ...values, name: 'Oat drink 1 l' }, 'x', first);
    expect(second.workflow.steps().map((step) => step.name)).toEqual([
      'Save changes',
      'Add barcode 111',
    ]);
    expect(await second.workflow.run()).toMatchObject({ status: 'done' });
    expect(calls(http, /POST .*objects\/products$/)).toHaveLength(1);
    expect(body(calls(http, /PUT .*objects\/products\/7$/)[0])).toMatchObject({
      name: 'Oat drink 1 l',
    });
  });

  it('saves changes to an existing product without a purchase and skips known barcodes', async () => {
    const http = productRoutes().route(/GET .*objects\/product_barcodes/, () =>
      json([{ id: 9, product_id: 3, barcode: '4001' }]),
    );
    const { forms } = setup(http);
    const data = await loaded(forms, 3);
    const save = forms.save(data, withValues(data, { minStockAmount: 2 }), 'Purchase 1 Pot');
    expect(save.workflow.steps().map((step) => step.name)).toEqual(['Save changes']);
    expect(save.purchaseStep).toBeNull();
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(body(calls(http, /PUT .*objects\/products\/3$/)[0])).toMatchObject({
      min_stock_amount: 2,
    });
  });
});

describe('duplicate barcodes', () => {
  const owned = (productId: number) =>
    productRoutes().route(/GET .*objects\/product_barcodes/, () =>
      json([
        { ...barcodesFixture.response.body[0], id: 12, product_id: productId, barcode: '555' },
      ]),
    );

  it('names the product that already has the barcode', async () => {
    const { forms } = setup(owned(3));
    const data = await loaded(forms);
    expect(await forms.barcodeOwner(data, '555')).toEqual({
      barcodeId: 12,
      productId: 3,
      productName: 'Greek yoghurt',
    });
  });

  it('reads the owner name when the product is not in the list', async () => {
    const { forms } = setup(owned(3));
    const data = { ...(await loaded(forms)), products: [] };
    expect((await forms.barcodeOwner(data, '555'))?.productName).toBe(product.name);
    const lost = owned(42).route(/GET .*objects\/products\/42$/, () => ({ kind: 'network' }));
    TestBed.resetTestingModule();
    const second = setup(lost);
    const empty = { ...(await loaded(second.forms)), products: [] };
    expect((await second.forms.barcodeOwner(empty, '555'))?.productName).toBe('another product');
  });

  it('treats a barcode of the product being edited as free', async () => {
    const { forms } = setup(owned(3));
    const data = await loaded(forms, 3);
    expect(await forms.barcodeOwner(data, '555')).toBeNull();
  });

  it('moves the barcode record to the new product instead of adding it again', async () => {
    const { forms, http } = setup();
    const data = await loaded(forms);
    const values = withValues(data, { name: 'Fage', barcodes: ['555'], purchaseAmount: null });
    const save = forms.save(data, values, 'x', null, [{ barcode: '555', barcodeId: 12 }]);
    expect(save.workflow.steps().map((step) => step.detail)).toEqual([
      'POST /api/objects/products',
      'PUT /api/objects/product_barcodes/12',
    ]);
    expect(await save.workflow.run()).toMatchObject({ status: 'done' });
    expect(body(calls(http, /PUT .*product_barcodes\/12$/)[0])).toEqual({ product_id: 7 });
    expect(calls(http, /POST .*product_barcodes$/)).toHaveLength(0);
    expect(save.knownBarcodes).toEqual(['555']);
  });
});

it('retries attaching a scan picture without recreating the product, barcode or file', async () => {
  const { http, forms } = setup();
  const data = await loaded(forms);
  const picture = { filename: 'scan.jpg', mime: 'image/jpeg', base64: '/9j/' };
  http.route(/PUT .*files\/productpictures\//, () => recordedOutcome(updated));
  http.route(/PUT .*objects\/products\/7$/, () => ({ kind: 'network' }));
  const save = forms.save(
    data,
    withValues(data, { name: 'Milk', barcodes: ['4008452011004'], purchaseAmount: null, picture }),
    'Purchase',
  );
  expect(await save.workflow.run()).toMatchObject({ status: 'failed', step: 'Save picture' });
  expect(save.uploadedPicture).toBe(picture.filename);
  http.route(/PUT .*objects\/products\/7$/, () => recordedOutcome(updated));
  expect(await save.workflow.run()).toMatchObject({ status: 'done' });
  expect(calls(http, /POST .*objects\/products$/)).toHaveLength(1);
  expect(calls(http, /POST .*product_barcodes$/)).toHaveLength(1);
  const uploads = calls(http, /PUT .*files\/productpictures/);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]?.body).toEqual({ type: 'file', value: picture.base64, mime: picture.mime });
  expect(body(calls(http, /PUT .*objects\/products\/7$/).at(-1))).toEqual({
    picture_file_name: 'scan.jpg',
  });
});
