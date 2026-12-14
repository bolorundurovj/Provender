import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import {
  getChores,
  getSchedules,
  getTasks,
  getBatteries,
  type HouseholdKind,
} from '../../api/grocy/household';
import { CLOCK, localIsoDate } from '../clock/clock';
import { formatDueDate } from '../stock/format';
import { NOTIFIER } from '../notifications/notifier';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';
import { StockStore } from '../stock/stock.store';

export interface HouseholdRow {
  id: number;
  name: string;
  due: string | null;
  when: string;
  meta: string;
  overdue: boolean;
  who?: string;
  last?: string;
  period?: string;
  consumes?: boolean;
}
function schedule(type: string, count: number): string {
  if (type === 'manually') return 'Manual';
  const unit: Record<string, string> = {
    daily: 'day',
    weekly: 'week',
    monthly: 'month',
    yearly: 'year',
  };
  return unit[type]
    ? 'Every ' + (count === 1 ? '' : String(count) + ' ') + unit[type] + (count === 1 ? '' : 's')
    : type.replaceAll('_', ' ');
}
function timing(time: string | null, now: Date): Pick<HouseholdRow, 'due' | 'when' | 'overdue'> {
  const due = time?.slice(0, 10) ?? null;
  const today = localIsoDate(now);
  const overdue = due !== null && due < today;
  return {
    due,
    overdue,
    when: !due
      ? 'Not scheduled'
      : due === today
        ? 'Due today'
        : (overdue ? 'Overdue since ' : 'Due ') + formatDueDate(due, now),
  };
}
@Injectable({ providedIn: 'root' })
export class HouseholdStore {
  private readonly api = inject(Api);
  private readonly now = inject(CLOCK);
  private readonly coordinator = inject(TransactionCoordinator);
  private readonly stock = inject(StockStore);
  private readonly notify = inject(NOTIFIER);
  readonly chores = signal<HouseholdRow[]>([]);
  readonly tasks = signal<HouseholdRow[]>([]);
  readonly batteries = signal<HouseholdRow[]>([]);
  readonly error = signal<Partial<Record<HouseholdKind, boolean>>>({});
  readonly loading = signal<Partial<Record<HouseholdKind, boolean>>>({});
  readonly busy = signal(false);
  readonly due = computed(() =>
    this.chores().filter((row) => row.due !== null && row.due <= localIsoDate(this.now())),
  );
  private epoch = 0;
  reset(): void {
    this.epoch++;
    this.chores.set([]);
    this.tasks.set([]);
    this.batteries.set([]);
    this.error.set({});
    this.loading.set({});
  }
  async load(kind: HouseholdKind): Promise<void> {
    if (this.loading()[kind]) return;
    const epoch = this.epoch;
    this.loading.update((state) => ({ ...state, [kind]: true }));
    try {
      const rows = await this.fetchRows(kind);
      if (epoch !== this.epoch) return;
      this.error.update((state) => ({ ...state, [kind]: rows === null }));
      this[kind].set(rows?.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999')) ?? []);
    } finally {
      if (epoch === this.epoch) this.loading.update((state) => ({ ...state, [kind]: false }));
    }
  }
  private async fetchRows(kind: HouseholdKind): Promise<HouseholdRow[] | null> {
    const now = this.now();
    if (kind === 'chores') {
      const [rows, periods] = await Promise.all([
        this.api.request(getChores()),
        this.api.request(getSchedules()),
      ]);
      if (!rows.ok || !periods.ok) return null;
      const byId = new Map(periods.value.map((c) => [c.id, c]));
      return rows.value.map((c) => {
        const info = byId.get(c.chore_id);
        const period = info ? schedule(info.period_type, info.period_interval ?? 1) : '';
        const user = c.next_execution_assigned_user;
        const who = user?.display_name ?? user?.username ?? 'Unassigned';
        const last = c.last_tracked_time
          ? formatDueDate(c.last_tracked_time.slice(0, 10), now)
          : 'Never';
        return {
          id: c.chore_id,
          name: c.chore_name,
          ...timing(c.next_estimated_execution_time, now),
          period,
          who,
          last,
          consumes: info?.consume_product_on_execution ?? true,
          meta: [period, 'last tracked ' + last, who].filter(Boolean).join(' · '),
        };
      });
    }
    if (kind === 'tasks') {
      const rows = await this.api.request(getTasks());
      return rows.ok
        ? rows.value
            .filter((t) => !t.done)
            .map((t) => {
              const date = timing(t.due_date, now);
              return {
                id: t.id,
                name: t.name,
                ...date,
                meta: [
                  t.category?.name,
                  date.due ? date.when : 'No due date',
                  t.assigned_to_user?.display_name ?? t.assigned_to_user?.username,
                ]
                  .filter(Boolean)
                  .join(' · '),
              };
            })
        : null;
    }
    const rows = await this.api.request(getBatteries());
    return rows.ok
      ? rows.value.map((b) => {
          const date = timing(b.next_estimated_charge_time, now);
          const interval = b.battery.charge_interval_days;
          return {
            id: b.battery_id,
            name: b.battery.name,
            ...date,
            meta:
              (interval ? 'Charge cycle every ' + String(interval) + ' days · ' : '') +
              (date.due && !date.overdue ? 'next ' + formatDueDate(date.due, now) : date.when),
          };
        })
      : null;
  }
  async track(kind: HouseholdKind, row: HouseholdRow, undoId?: number): Promise<void> {
    if (this.busy() || this.loading()[kind]) return;
    const epoch = this.epoch;
    this.busy.set(true);
    try {
      const result = await this.coordinator.household(kind, undoId ?? row.id, undoId !== undefined);
      if (epoch !== this.epoch) return;
      if (row.consumes) void this.stock.refresh();
      await this.load(kind);
      if (epoch !== this.epoch) return;
      if (!result.ok) {
        this.notify.show({
          message:
            'Could not confirm the change for ' + row.name + '. Check its status before retrying.',
        });
      } else {
        const id = result.value?.id ?? row.id;
        this.notify.show(
          undoId !== undefined
            ? { message: 'Undone: ' + row.name }
            : {
                message:
                  row.name +
                  { chores: ' tracked', tasks: ' completed', batteries: ' charged' }[kind],
                undo: () => {
                  if (this.epoch === epoch) void this.track(kind, row, id);
                },
              },
        );
      }
    } finally {
      this.busy.set(false);
    }
  }
}
