export interface UnitName {
  readonly name: string;
  readonly namePlural: string | null;
}

export function formatAmount(amount: number, unit: UnitName | undefined): string {
  const value = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 100) / 100);
  if (!unit) {
    return value;
  }
  const name = amount === 1 ? unit.name : (unit.namePlural ?? unit.name);
  return `${value} ${name}`;
}

const DAY_MS = 86_400_000;

// Board wording for how far a due date is from today; empty beyond two weeks.
export function relativeDue(date: string | null, today: string): string {
  if (!date) {
    return '';
  }
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS,
  );
  if (days < -1) return `${String(-days)} days ago`;
  if (days === -1) return 'yesterday';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return days <= 14 ? `in ${String(days)} days` : '';
}

export function formatDueDate(date: string | null, today: Date): string {
  if (!date) {
    return '—';
  }
  const value = new Date(`${date}T00:00:00`);
  const days = Math.abs(value.getTime() - today.getTime()) / 86_400_000;
  return days > 120
    ? value.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
    : value.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatMoney(value: number, currency: string | null): string {
  return currency
    ? new Intl.NumberFormat('en-GB', {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
      }).format(value)
    : value.toFixed(2);
}
