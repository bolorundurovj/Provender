import { formatAmount, formatDueDate, formatMoney, relativeDue } from './format';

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

describe('relativeDue', () => {
  it.each([
    ['2026-12-10', '2 days ago'],
    ['2026-12-11', 'yesterday'],
    ['2026-12-12', 'today'],
    ['2026-12-13', 'tomorrow'],
    ['2026-12-20', 'in 8 days'],
    ['2026-12-26', 'in 14 days'],
    ['2027-01-30', ''],
    [null, ''],
  ])('describes %s', (date, text) => {
    expect(relativeDue(date, '2026-12-12')).toBe(text);
  });
});

describe('formatDueDate', () => {
  it('formats due dates near and far and missing ones', () => {
    const today = new Date(2026, 11, 12);
    expect(formatDueDate('2026-12-14', today)).toBe('Mon 14 Dec');
    expect(formatDueDate('2027-06-01', today)).toBe('Jun 2027');
    expect(formatDueDate(null, today)).toBe('—');
  });
});

describe('formatMoney', () => {
  it('formats values in the Grocy currency with tabular-friendly digits', () => {
    expect(formatMoney(1.5, 'USD')).toBe('$1.50');
    expect(formatMoney(3, 'EUR')).toBe('€3.00');
    expect(formatMoney(3, null)).toBe('3.00');
  });
});
