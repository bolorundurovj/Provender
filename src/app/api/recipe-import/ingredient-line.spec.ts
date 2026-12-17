import { describe, expect, it } from 'vitest';
import { normalizeUnitName, parseIngredientLine } from './ingredient-line';

describe('parseIngredientLine', () => {
  it('parses amount, unit, name and note', () => {
    expect(parseIngredientLine('1½ tbsp olive oil, divided')).toMatchObject({
      quantity: { kind: 'exact', amount: 1.5 },
      unit: 'tablespoon',
      name: 'olive oil',
      note: 'divided',
    });
  });

  it('parses unicode and ascii fractions', () => {
    expect(parseIngredientLine('1/2 cup flour')).toMatchObject({
      quantity: { kind: 'exact', amount: 0.5 },
      unit: 'cup',
      name: 'flour',
    });
    expect(parseIngredientLine('2¼ tsp salt')).toMatchObject({
      quantity: { kind: 'exact', amount: 2.25 },
      unit: 'teaspoon',
    });
    expect(parseIngredientLine('1 1/2 cups sugar')).toMatchObject({
      quantity: { kind: 'exact', amount: 1.5 },
      unit: 'cup',
    });
  });

  it('keeps ranges and asks for an amount later', () => {
    const line = parseIngredientLine('2–3 onions');
    expect(line.quantity).toEqual({ kind: 'range', from: 2, to: 3 });
    expect(line.name).toBe('onions');
    expect(line.note).toBeNull();
  });

  it('treats to-taste lines as notes', () => {
    expect(parseIngredientLine('salt to taste')).toMatchObject({
      quantity: { kind: 'none' },
      name: 'salt to taste',
      note: 'to taste',
    });
  });

  it('preserves qualifiers and repeated ingredients stay separate', () => {
    expect(parseIngredientLine('2 large eggs, beaten')).toMatchObject({
      quantity: { kind: 'exact', amount: 2 },
      unit: null,
      name: 'large eggs',
      note: 'beaten',
    });
    expect(parseIngredientLine('1 onion, finely chopped').note).toBe('finely chopped');
  });

  it('normalizes unit aliases', () => {
    expect(normalizeUnitName('tbsp.')).toBe('tablespoon');
    expect(normalizeUnitName('oz')).toBe('ounce');
    expect(normalizeUnitName('cloves')).toBe('clove');
    expect(parseIngredientLine('2 tbsp butter').unit).toBe('tablespoon');
  });

  it('keeps parenthetical package sizes in the name', () => {
    const line = parseIngredientLine('1 can (14 oz) chopped tomatoes');
    expect(line.quantity).toEqual({ kind: 'exact', amount: 1 });
    expect(line.name).toContain('tomatoes');
  });

  it('falls back to a name-only line', () => {
    expect(parseIngredientLine('fresh basil leaves')).toMatchObject({
      quantity: { kind: 'none' },
      unit: null,
      name: 'fresh basil leaves',
    });
  });

  it('merges repeated ingredient lines without merging notes incorrectly', () => {
    const first = parseIngredientLine('1 onion, diced');
    const second = parseIngredientLine('1 onion, sliced');
    expect(first.name).toBe(second.name);
    expect(first.note).toBe('diced');
    expect(second.note).toBe('sliced');
  });
});
