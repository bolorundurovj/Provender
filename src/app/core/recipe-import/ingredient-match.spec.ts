import { describe, expect, it } from 'vitest';
import { parseIngredientLine } from '../../api/recipe-import/ingredient-line';
import {
  findConversion,
  lineKey,
  matchAll,
  matchIngredientLine,
  type MatchConversion,
  type MatchProduct,
  type MatchUnit,
  type RememberedMapping,
} from './ingredient-match';

const products: MatchProduct[] = [
  { id: 1, name: 'Olive oil', quantityUnitStockId: 10 },
  { id: 2, name: 'Baby spinach', quantityUnitStockId: 11 },
  { id: 3, name: 'Garlic', quantityUnitStockId: 12 },
  { id: 4, name: 'Eggs', quantityUnitStockId: 12 },
];

const units: MatchUnit[] = [
  { id: 10, name: 'milliliter' },
  { id: 11, name: 'bag' },
  { id: 12, name: 'piece' },
  { id: 13, name: 'tablespoon' },
];

const conversions: MatchConversion[] = [{ fromUnitId: 13, toUnitId: 10, factor: 15, productId: 1 }];

const options = { products, units, conversions, remembered: [] as RememberedMapping[] };

describe('matchIngredientLine', () => {
  it('prefers a remembered mapping', () => {
    const line = parseIngredientLine('1½ tbsp olive oil, divided');
    const match = matchIngredientLine(line, {
      ...options,
      remembered: [{ lineKey: lineKey('olive oil'), productId: 2, unitId: 11 }],
    });
    expect(match.productId).toBe(2);
    expect(match.unitId).toBe(11);
  });

  it('matches an exact name and confirms a convertible unit', () => {
    const match = matchIngredientLine(parseIngredientLine('1½ tbsp olive oil, divided'), options);
    expect(match.status).toBe('unit-confirmed');
    expect(match).toMatchObject({
      productId: 1,
      productName: 'Olive oil',
      unitId: 13,
      amount: 1.5,
      note: 'divided',
      issue: null,
    });
  });

  it('flags a missing conversion', () => {
    const match = matchIngredientLine(parseIngredientLine('2 tbsp baby spinach'), options);
    expect(match.status).toBe('needs-attention');
    expect(match.issue).toBe('unit-incompatible');
  });

  it('treats a missing unit as the stock unit', () => {
    const match = matchIngredientLine(parseIngredientLine('2 large eggs, beaten'), options);
    expect(match.status).toBe('matched');
    expect(match.productId).toBe(4);
    expect(match.unitId).toBe(12);
    expect(match.note).toBe('beaten');
  });

  it('asks for an amount on ranges', () => {
    const match = matchIngredientLine(parseIngredientLine('2–3 onions'), options);
    expect(match.issue).toBe('amount-missing');
    expect(match.amount).toBeNull();
  });

  it('keeps to-taste lines as notes without a product', () => {
    const match = matchIngredientLine(parseIngredientLine('salt to taste'), options);
    expect(match.action).toBe('note');
    expect(match.issue).toBe('no-product');
  });

  it('offers approximate suggestions when there is no exact match', () => {
    const match = matchIngredientLine(parseIngredientLine('200 g baby leaf'), options);
    expect(match.productId).toBeNull();
    expect(match.issue).toBe('no-product');
    expect(match.suggestions.map((row) => row.id)).toContain(2);
  });

  it('matches every line', () => {
    const matches = matchAll(
      [parseIngredientLine('1½ tbsp olive oil, divided'), parseIngredientLine('salt to taste')],
      options,
    );
    expect(matches).toHaveLength(2);
    expect(matches[0]?.status).toBe('unit-confirmed');
    expect(matches[1]?.action).toBe('note');
  });

  it('finds product-specific and global conversions', () => {
    expect(findConversion(conversions, 13, 10, 1)?.factor).toBe(15);
    expect(findConversion(conversions, 13, 10, 9)).toBeNull();
    expect(findConversion(conversions, 10, 10, 1)?.factor).toBe(1);
    expect(findConversion([], 13, 10, 1)).toBeNull();
  });
});
