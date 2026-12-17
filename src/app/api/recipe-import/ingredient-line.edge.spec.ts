import { describe, expect, it } from 'vitest';
import { parseIngredientLine, normalizeUnitName } from './ingredient-line';

describe('parseIngredientLine edge cases', () => {
  it('handles mixed unicode amounts', () => {
    expect(parseIngredientLine('¾ cup sugar').quantity).toEqual({ kind: 'exact', amount: 0.75 });
    expect(parseIngredientLine('1¼ tsp salt').quantity).toEqual({ kind: 'exact', amount: 1.25 });
    expect(parseIngredientLine('2½ kg flour').quantity).toEqual({ kind: 'exact', amount: 2.5 });
  });

  it('parses ranges with unicode fractions and to', () => {
    expect(parseIngredientLine('1–2 tsp yeast').quantity).toEqual({
      kind: 'range',
      from: 1,
      to: 2,
    });
    expect(parseIngredientLine('2 to 3 eggs').quantity).toEqual({ kind: 'range', from: 2, to: 3 });
  });

  it('keeps package counts and can names', () => {
    const line = parseIngredientLine('2 cans tomatoes');
    expect(line.quantity).toEqual({ kind: 'exact', amount: 2 });
    expect(line.unit).toBe('can');
    expect(line.name).toBe('tomatoes');
  });

  it('treats unknown tokens as part of the name', () => {
    const line = parseIngredientLine('3 wobbly gizmos');
    expect(line.quantity).toEqual({ kind: 'exact', amount: 3 });
    expect(line.unit).toBeNull();
    expect(line.name).toBe('wobbly gizmos');
  });

  it('returns none for empty and non-amount lines', () => {
    expect(parseIngredientLine('a pinch of salt').quantity).toEqual({ kind: 'none' });
    expect(parseIngredientLine('olive oil').name).toBe('olive oil');
    expect(parseIngredientLine('1').quantity).toEqual({ kind: 'none' });
  });

  it('normalizes dotted and plural units', () => {
    expect(normalizeUnitName('tbsps')).toBe('tablespoon');
    expect(normalizeUnitName('TSP')).toBe('teaspoon');
    expect(normalizeUnitName('cups')).toBe('cup');
  });
});
