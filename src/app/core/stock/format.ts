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
