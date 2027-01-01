import { TestBed } from '@angular/core/testing';
import { PREFERENCE_STORE, type PreferenceStore } from '../../platform/storage/preference-store';
import { PRODUCT_DRAFT_KEY, ProductDrafts } from './product-drafts';
import { type ProductFormValues } from './product-save';

const VALUES: ProductFormValues = {
  name: 'Oat drink',
  groupId: 4,
  locationId: 2,
  unitId: 3,
  purchaseUnitId: null,
  barcodes: ['7310865004703'],
  minStockAmount: 1,
  defaultDueDays: 7,
  dueType: 'bestBefore',
  dueDaysAfterOpen: 5,
  dueDaysAfterFreezing: 0,
  quickConsumeAmount: 1,
  storeId: null,
  parentProductId: null,
  purchaseAmount: 1,
};

function setup() {
  const map = new Map<string, string>();
  const store: PreferenceStore = {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => map.set(key, value),
    remove: (key) => map.delete(key),
  };
  TestBed.configureTestingModule({ providers: [{ provide: PREFERENCE_STORE, useValue: store }] });
  return { map, drafts: TestBed.inject(ProductDrafts) };
}

describe('ProductDrafts', () => {
  it('keeps a draft until it is cleared', () => {
    const { drafts } = setup();
    expect(drafts.read()).toBeNull();
    drafts.write(VALUES);
    expect(drafts.read()).toEqual(VALUES);
    drafts.clear();
    expect(drafts.read()).toBeNull();
    for (const purchasePrice of [null, 2.5]) {
      drafts.write({ ...VALUES, purchasePrice });
      expect(drafts.read()?.purchasePrice).toBe(purchasePrice);
    }
    for (const purchaseDueDate of [null, '2027-01-05']) {
      drafts.write({ ...VALUES, purchaseDueDate });
      expect(drafts.read()?.purchaseDueDate).toBe(purchaseDueDate);
    }
  });

  it.each([
    ['not JSON', '{'],
    ['not an object', '"text"'],
    ['null', 'null'],
    ['a wrong due type', JSON.stringify({ ...VALUES, dueType: 'soon' })],
    ['a barcode that is not text', JSON.stringify({ ...VALUES, barcodes: [1] })],
    ['a missing number', JSON.stringify({ ...VALUES, unitId: undefined })],
    ['a wrong optional number', JSON.stringify({ ...VALUES, groupId: 'Dairy' })],
    ['a due date that is not a date', JSON.stringify({ ...VALUES, purchaseDueDate: 'soon' })],
    ['a due date that is not text', JSON.stringify({ ...VALUES, purchaseDueDate: 5 })],
    ['a price that is not a number', JSON.stringify({ ...VALUES, purchasePrice: '2.50' })],
  ])('ignores a stored draft with %s', (_, text) => {
    const { map, drafts } = setup();
    map.set(PRODUCT_DRAFT_KEY, text);
    expect(drafts.read()).toBeNull();
  });
});
