import { describe, expect, it } from 'vitest';
import { parseIngredientLine } from './ingredient-line';

describe('parseIngredientLine remaining branches', () => {
  it('rejects zero denominators', () => {
    expect(parseIngredientLine('1/0 cup flour').quantity).toEqual({ kind: 'none' });
  });

  it('reads comma decimals', () => {
    expect(parseIngredientLine('1,5 kg potatoes').quantity).toEqual({
      kind: 'exact',
      amount: 1.5,
    });
  });

  it('keeps a name with only a trailing note', () => {
    const line = parseIngredientLine('fresh basil, torn');
    expect(line.name).toBe('fresh basil');
    expect(line.note).toBe('torn');
  });

  it('handles an amount with nothing after it', () => {
    expect(parseIngredientLine('12').quantity).toEqual({ kind: 'none' });
    expect(parseIngredientLine('1 ').quantity).toEqual({ kind: 'none' });
  });

  it('parses a range with to and keeps the rest', () => {
    const line = parseIngredientLine('2 to 3 onions, sliced');
    expect(line.quantity).toEqual({ kind: 'range', from: 2, to: 3 });
    expect(line.name).toBe('onions');
    expect(line.note).toBe('sliced');
  });
});
