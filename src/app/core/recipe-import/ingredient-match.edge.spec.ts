import { describe, expect, it } from 'vitest';
import { parseIngredientLine } from '../../api/recipe-import/ingredient-line';
import {
  findConversion,
  lineKey,
  matchIngredientLine,
  type MatchProduct,
  type MatchUnit,
} from './ingredient-match';

const products: MatchProduct[] = [
  { id: 1, name: 'Olive oil', quantityUnitStockId: 10 },
  { id: 2, name: 'Onion', quantityUnitStockId: 12 },
];
const units: MatchUnit[] = [
  { id: 10, name: 'milliliter' },
  { id: 11, name: 'tablespoon' },
  { id: 12, name: 'piece' },
];
const options = { products, units, conversions: [], remembered: [] };

describe('matchIngredientLine edge cases', () => {
  it('normalizes line keys', () => {
    expect(lineKey('  Olive   Oil ')).toBe('olive oil');
  });

  it('needs attention when a range has a product', () => {
    const match = matchIngredientLine(parseIngredientLine('2–3 onion'), options);
    expect(match.productId).toBe(2);
    expect(match.issue).toBe('amount-missing');
  });

  it('uses the stock unit when the parsed unit is unknown', () => {
    const match = matchIngredientLine(parseIngredientLine('1 glug olive oil'), options);
    expect(match.unitId).toBe(10);
    expect(match.status).toBe('matched');
  });

  it('flags incompatible units and suggests products', () => {
    const match = matchIngredientLine(parseIngredientLine('2 tbsp onion'), options);
    expect(match.issue).toBe('unit-incompatible');
    const unmatched = matchIngredientLine(parseIngredientLine('2 tbsp fried onion bits'), options);
    expect(unmatched.issue).toBe('no-product');
    expect(unmatched.suggestions.map((row) => row.id)).toContain(2);
  });

  it('treats same unit as a trivial conversion', () => {
    expect(findConversion([], 12, 12, null)?.factor).toBe(1);
  });

  it('matches product names that contain the line name', () => {
    const match = matchIngredientLine(parseIngredientLine('1 olive oil extra'), options);
    expect(match.productId).toBe(1);
  });

  it('keeps to-taste lines that match a product as amount-missing', () => {
    const match = matchIngredientLine(parseIngredientLine('salt to taste'), {
      ...options,
      products: [{ id: 9, name: 'salt to taste', quantityUnitStockId: 12 }],
    });
    expect(match.issue).toBe('amount-missing');
    expect(match.productId).toBe(9);
  });
});
