import { type DueType } from './stock.models';

export type StockStatus = 'expired' | 'overdue' | 'dueSoon' | 'belowMin' | 'ok';

export interface StatusInput {
  readonly nextDueDate: string | null;
  readonly dueType: DueType;
  readonly belowMin: boolean;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function stockStatus(input: StatusInput, today: string, dueSoonDays: number): StockStatus {
  const due = input.nextDueDate;
  if (due !== null && due < today) {
    return input.dueType === 'expiration' ? 'expired' : 'overdue';
  }
  if (due !== null && due <= addDays(today, dueSoonDays)) {
    return 'dueSoon';
  }
  return input.belowMin ? 'belowMin' : 'ok';
}
