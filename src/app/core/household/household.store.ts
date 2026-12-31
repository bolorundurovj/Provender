import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { profile, users as listUsers, type Person } from '../../api/grocy/accounts';
import {
  batteryEntity,
  CHORE_ASSIGNMENT_TYPES,
  CHORE_PERIOD_TYPES,
  choreEntity,
  getBatteries,
  getChores,
  getSchedules,
  getTasks,
  taskCategoryEntity,
  taskEntity,
  type BatteryInput,
  type ChoreAssignmentType,
  type ChoreInput,
  type ChorePeriodType,
  type HouseholdKind,
  type TaskCategory,
  type TaskInput,
} from '../../api/grocy/household';
import {
  createObject,
  deleteObject,
  listObjects,
  updateObject,
  type EntityDefinition,
} from '../../api/grocy/objects';
import { CLOCK, localIsoDate } from '../clock/clock';
import { NOTIFIER } from '../notifications/notifier';
import { formatDueDate } from '../stock/format';
import { StockStore } from '../stock/stock.store';
import { TransactionCoordinator } from '../transactions/transaction-coordinator';

export interface HouseholdRow {
  id: number;
  name: string;
  due: string | null;
  when: string;
  meta: string;
  overdue: boolean;
  description?: string | null;
  who?: string;
  last?: string;
  period?: string;
  consumes?: boolean;
  categoryId?: number | null;
  assignedToUserId?: number | null;
  periodType?: ChorePeriodType;
  periodInterval?: number;
  rollover?: boolean;
  trackDateOnly?: boolean;
  assignmentType?: ChoreAssignmentType;
  assignmentUserIds?: readonly number[];
  usedIn?: string | null;
  chargeIntervalDays?: number;
}

const PERIOD_VALUES = new Set<string>(CHORE_PERIOD_TYPES.map((p) => p.value));
const ASSIGNMENT_VALUES = new Set<string>(CHORE_ASSIGNMENT_TYPES.map((a) => a.value));

function asPeriodType(value: string | undefined): ChorePeriodType {
  return value && PERIOD_VALUES.has(value) ? (value as ChorePeriodType) : 'manually';
}

function asAssignmentType(value: string | null | undefined): ChoreAssignmentType {
  return value && ASSIGNMENT_VALUES.has(value) ? (value as ChoreAssignmentType) : 'no-assignment';
}

function parseUserIds(config: string | null | undefined): number[] {
  if (!config) return [];
  return config
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

function schedule(type: string, count: number): string {
  if (type === 'manually') return 'Manual';
  const unit: Record<string, string> = {
    hourly: 'hour',
    daily: 'day',
    weekly: 'week',
    monthly: 'month',
    yearly: 'year',
  };
  return unit[type]
    ? 'Every ' + (count === 1 ? '' : String(count) + ' ') + unit[type] + (count === 1 ? '' : 's')
    : type.replaceAll('_', ' ');
}

export function taskSummary(
  category: string | undefined,
  due: string,
  assignee: string | undefined,
): string {
  return [category, due, assignee].filter(Boolean).join(' \u00b7 ');
}

function timing(time: string | null, now: Date): Pick<HouseholdRow, 'due' | 'when' | 'overdue'> {
  const due = time?.slice(0, 10) ?? null;
  const today = localIsoDate(now);
  const overdue = due !== null && due < today;
  const days = due ? (Date.parse(today) - Date.parse(due)) / 86400000 : 0;
  return {
    due,
    overdue,
    when: !due
      ? 'Not scheduled'
      : due === today
        ? 'Due today'
        : overdue
          ? 'Overdue by ' + String(days) + (days === 1 ? ' day' : ' days')
          : days === -1
            ? 'Due tomorrow'
            : 'Due ' + formatDueDate(due, now),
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
  readonly users = signal<readonly Person[]>([]);
  readonly taskCategories = signal<readonly TaskCategory[]>([]);
  readonly error = signal<Partial<Record<HouseholdKind, boolean>>>({});
  readonly loading = signal<Partial<Record<HouseholdKind, boolean>>>({});
  readonly busy = signal(false);
  readonly due = computed(() =>
    this.chores().filter((row) => row.due !== null && row.due <= localIsoDate(this.now())),
  );
  readonly charging = computed(
    () =>
      this.batteries().filter((row) => row.due !== null && row.due <= localIsoDate(this.now()))
        .length,
  );
  private epoch = 0;

  reset(): void {
    this.epoch++;
    this.chores.set([]);
    this.tasks.set([]);
    this.batteries.set([]);
    this.users.set([]);
    this.taskCategories.set([]);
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

  async loadEditorData(kind: HouseholdKind): Promise<void> {
    const epoch = this.epoch;
    if (kind === 'tasks' || kind === 'chores') {
      const all = await this.api.request(listUsers());
      if (epoch !== this.epoch) return;
      if (all.ok) {
        this.users.set(all.value);
      } else {
        const self = await this.api.request(profile());
        if (epoch !== this.epoch) return;
        this.users.set(self.ok ? [self.value] : []);
      }
    }
    if (kind === 'tasks') {
      const categories = await this.api.request(listObjects(taskCategoryEntity));
      if (epoch !== this.epoch) return;
      if (categories.ok) {
        this.taskCategories.set([...categories.value].sort((a, b) => a.name.localeCompare(b.name)));
      }
    }
  }

  async createTaskCategory(name: string): Promise<TaskCategory | null> {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const res = await this.api.request(createObject(taskCategoryEntity, { name: trimmed }));
    if (!res.ok) return null;
    const created: TaskCategory = { id: res.value, name: trimmed };
    this.taskCategories.update((list) =>
      [...list, created].sort((a, b) => a.name.localeCompare(b.name)),
    );
    return created;
  }

  async saveTask(id: number | null, input: TaskInput): Promise<string | null> {
    return this.saveEntity('tasks', id, taskEntity, input, 'task');
  }

  async saveChore(id: number | null, input: ChoreInput): Promise<string | null> {
    return this.saveEntity('chores', id, choreEntity, input, 'chore');
  }

  async saveBattery(id: number | null, input: BatteryInput): Promise<string | null> {
    return this.saveEntity('batteries', id, batteryEntity, input, 'battery');
  }

  async remove(kind: HouseholdKind, row: HouseholdRow): Promise<string | null> {
    const req =
      kind === 'tasks'
        ? deleteObject(taskEntity, row.id)
        : kind === 'chores'
          ? deleteObject(choreEntity, row.id)
          : deleteObject(batteryEntity, row.id);
    const res = await this.api.request(req);
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not delete ' + row.name + '.';
    }
    await this.load(kind);
    this.notify.show({ message: row.name + ' deleted' });
    return null;
  }

  private async saveEntity<TInput extends { readonly name: string }>(
    kind: HouseholdKind,
    id: number | null,
    entity: EntityDefinition<{ id: number; name: string }, TInput>,
    input: TInput,
    noun: string,
  ): Promise<string | null> {
    const res = await (id === null
      ? this.api.request(createObject(entity, input))
      : this.api.request(updateObject(entity, id, input)));
    if (!res.ok) {
      return 'message' in res.error && res.error.message
        ? res.error.message
        : 'Could not save ' + noun + '.';
    }
    await this.load(kind);
    this.notify.show({ message: input.name + (id === null ? ' added' : ' saved') });
    return null;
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
          description: info?.description ?? null,
          ...timing(c.next_estimated_execution_time, now),
          period,
          who,
          last,
          consumes: info?.consume_product_on_execution ?? true,
          periodType: asPeriodType(info?.period_type),
          periodInterval: info?.period_interval ?? 1,
          rollover: info?.rollover ?? false,
          trackDateOnly: info?.track_date_only ?? false,
          assignmentType: asAssignmentType(info?.assignment_type),
          assignmentUserIds: parseUserIds(info?.assignment_config),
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
                description: t.description ?? null,
                categoryId: t.category_id ?? null,
                assignedToUserId: t.assigned_to_user_id ?? null,
                ...date,
                meta: taskSummary(
                  t.category?.name,
                  date.due ? 'due ' + formatDueDate(date.due, now) : 'no due date',
                  t.assigned_to_user?.display_name ?? t.assigned_to_user?.username ?? 'Unassigned',
                ),
              };
            })
        : null;
    }
    const rows = await this.api.request(getBatteries());
    return rows.ok
      ? rows.value.map((b) => {
          const date = timing(b.next_estimated_charge_time, now);
          const interval = b.battery.charge_interval_days;
          const trimmedUsedIn = b.battery.used_in?.trim() ?? '';
          const usedIn = trimmedUsedIn !== '' ? trimmedUsedIn : null;
          return {
            id: b.battery_id,
            name: b.battery.name,
            description: b.battery.description ?? null,
            usedIn,
            chargeIntervalDays: interval ?? 0,
            ...date,
            meta: [
              usedIn,
              interval ? 'Charge cycle every ' + String(interval) + ' days' : null,
              date.due
                ? (date.overdue ? 'overdue since ' : 'next ') + formatDueDate(date.due, now)
                : date.when,
            ]
              .filter(Boolean)
              .join(' · '),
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
