import { formatAmount } from './format';

describe('formatAmount', () => {
  const pot = { name: 'Pot', namePlural: 'Pots' };

  it.each([
    [1, pot, '1 Pot'],
    [2, pot, '2 Pots'],
    [0, pot, '0 Pots'],
    [0.5, pot, '0.5 Pots'],
    [1.2345, pot, '1.23 Pots'],
    [3, { name: 'Pack', namePlural: null }, '3 Pack'],
    [2, undefined, '2'],
  ])('formats %d with %j as %s', (amount, unit, text) => {
    expect(formatAmount(amount, unit)).toBe(text);
  });
});
