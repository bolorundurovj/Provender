import * as v from 'valibot';
import details from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import entries from '../../../../test/fixtures/grocy/4.7.1/stock-product-entries.json';
import { getProductEntries } from '../../api/grocy/stock';
import { productDetailsSchema } from '../../api/grocy/stock.schemas';
import {
  type ViewContext,
  barcodeNote,
  entryViews,
  openedText,
  productFacts,
} from './product-view';

const product = v.parse(productDetailsSchema, details.response.body);
const [entry] = v.parse(getProductEntries(3).schema, entries.response.body);
const context: ViewContext = {
  units: new Map([[3, { name: 'Pack', namePlural: 'Packs' }]]),
  locations: new Map([[2, 'Fridge']]),
  groups: new Map(),
  stores: new Map(),
  money: (value) => `$${value.toFixed(2)}`,
  now: new Date(2026, 11, 12),
  today: '2026-12-12',
  dueSoonDays: 5,
};

describe('product view', () => {
  it('colours past due dates by due type and marks entries that never go off', () => {
    if (!entry) throw new Error('fixture has no entry');
    const past = { ...entry, dueDate: '2026-12-10', price: null, locationId: null };
    const later = { ...entry, dueDate: '2027-01-30' };
    const never = { ...entry, dueDate: null };
    const expiring = {
      ...product,
      product: { ...product.product, dueType: 'expiration' as const },
    };
    const [overdue, ok, none] = entryViews([past, later, never], product, context);
    expect(overdue).toMatchObject({ dueTone: 'overdue', priceText: '', location: '' });
    expect(ok?.dueTone).toBeNull();
    expect(none).toMatchObject({ dueText: 'Never overdue', dueTone: null });
    expect(entryViews([past], expiring, context)[0]).toMatchObject({
      dueTone: 'expired',
      dueText: 'Expires Thu 10 Dec · 2 days ago',
    });
  });

  it('describes opened amounts, missing groups and product settings', () => {
    const opened = {
      ...product,
      stockAmountOpened: 1,
      lastPrice: null,
      defaultShoppingLocationId: null,
      product: {
        ...product.product,
        productGroupId: null,
        minStockAmount: 2,
        defaultDueDays: -1,
        defaultDueDaysAfterOpen: 1,
      },
    };
    expect(openedText(opened, context)).toBe('1 opened · Fridge');
    const facts = Object.fromEntries(productFacts(opened, context).map((f) => [f.label, f.value]));
    expect(facts).toMatchObject({
      'Product group': 'None',
      'Min. stock amount': '2 Pots',
      'Default due days': 'Never overdue',
      'Due days after opening': '1 day',
      'Last price': 'None',
      'Default store': 'None',
    });
  });

  it('notes a barcode amount in its own unit, falling back to the note', () => {
    const base = { id: 1, productId: 3, barcode: '1', storeId: null, note: 'Box' };
    expect(barcodeNote({ ...base, amount: 6, quantityUnitId: 3 }, context, product)).toBe(
      'Amount 6 Packs',
    );
    expect(barcodeNote({ ...base, amount: 1, quantityUnitId: null }, context, product)).toBe(
      'Amount 1 Pot',
    );
    expect(barcodeNote({ ...base, amount: null, quantityUnitId: null }, context, product)).toBe(
      'Box',
    );
    expect(
      barcodeNote({ ...base, note: null, amount: null, quantityUnitId: null }, context, product),
    ).toBe('');
  });
});
