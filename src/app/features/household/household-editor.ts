import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  CHORE_ASSIGNMENT_TYPES,
  CHORE_PERIOD_TYPES,
  type ChoreAssignmentType,
  type ChorePeriodType,
  type HouseholdKind,
} from '../../api/grocy/household';
import { HouseholdStore, type HouseholdRow } from '../../core/household/household.store';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';

export interface HouseholdEditorData {
  readonly kind: HouseholdKind;
  readonly row: HouseholdRow | null;
}

const NOUN: Record<HouseholdKind, string> = {
  tasks: 'task',
  chores: 'chore',
  batteries: 'battery',
};

const DELETE_BODY: Record<HouseholdKind, string> = {
  tasks: 'The task is removed from Grocy. This cannot be undone.',
  chores: 'The chore and its tracked executions are removed from Grocy. This cannot be undone.',
  batteries:
    'The battery and its charge cycle history are removed from Grocy. This cannot be undone.',
};

@Component({
  selector: 'pv-household-editor',
  imports: [FormsModule, ButtonComponent, IconComponent],
  templateUrl: './household-editor.html',
  styleUrl: './household-editor.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseholdEditor {
  protected readonly data = inject<HouseholdEditorData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  protected readonly store = inject(HouseholdStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly confirm = inject(CONFIRMER);

  protected readonly periods = CHORE_PERIOD_TYPES;
  protected readonly assignments = CHORE_ASSIGNMENT_TYPES;
  protected readonly noun = NOUN[this.data.kind];
  protected readonly title = (this.data.row ? 'Edit ' : 'New ') + this.noun;

  protected readonly name = signal(this.data.row?.name ?? '');
  protected readonly description = signal(this.data.row?.description ?? '');

  // Task fields
  protected readonly dueDate = signal(this.data.row?.due ?? '');
  protected readonly categoryId = signal<number | null>(this.data.row?.categoryId ?? null);
  protected readonly assignedToUserId = signal<number | null>(
    this.data.row?.assignedToUserId ?? null,
  );
  protected readonly creatingCategory = signal(false);
  protected readonly newCategoryName = signal('');
  protected readonly categoryBusy = signal(false);

  // Chore fields
  protected readonly periodType = signal<ChorePeriodType>(this.data.row?.periodType ?? 'manually');
  protected readonly periodInterval = signal(this.data.row?.periodInterval ?? 1);
  protected readonly rollover = signal(this.data.row?.rollover ?? false);
  protected readonly trackDateOnly = signal(this.data.row?.trackDateOnly ?? false);
  protected readonly assignmentType = signal<ChoreAssignmentType>(
    this.data.row?.assignmentType ?? 'no-assignment',
  );
  protected readonly assignmentUserIds = signal<number[]>([
    ...(this.data.row?.assignmentUserIds ?? []),
  ]);

  // Battery fields
  protected readonly usedIn = signal(this.data.row?.usedIn ?? '');
  protected readonly chargeIntervalDays = signal(this.data.row?.chargeIntervalDays ?? 0);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly needsInterval = computed(
    () => this.periodType() !== 'manually' && this.periodType() !== 'adaptive',
  );

  protected readonly valid = computed(() => {
    if (this.name().trim() === '') return false;
    if (this.data.kind === 'chores' && this.needsInterval()) {
      const n = this.periodInterval();
      if (!Number.isInteger(n) || n < 1) return false;
    }
    if (this.data.kind === 'batteries') {
      const days = this.chargeIntervalDays();
      if (!Number.isInteger(days) || days < 0) return false;
    }
    return true;
  });

  constructor() {
    void this.store.loadEditorData(this.data.kind);
  }

  protected toggleUser(userId: number): void {
    this.assignmentUserIds.update((ids) =>
      ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId],
    );
  }

  protected async addCategory(): Promise<void> {
    const trimmed = this.newCategoryName().trim();
    if (!trimmed || this.categoryBusy()) return;
    this.categoryBusy.set(true);
    this.error.set(null);
    try {
      const created = await this.store.createTaskCategory(trimmed);
      if (created) {
        this.categoryId.set(created.id);
        this.newCategoryName.set('');
        this.creatingCategory.set(false);
      } else {
        this.error.set('Could not create task category.');
      }
    } finally {
      this.categoryBusy.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const id = this.data.row?.id ?? null;
    const name = this.name().trim();
    const description = this.description().trim() || null;
    let message: string | null;
    try {
      if (this.data.kind === 'tasks') {
        message = await this.store.saveTask(id, {
          name,
          description,
          due_date: this.dueDate().trim() || null,
          category_id: this.categoryId(),
          assigned_to_user_id: this.assignedToUserId(),
        });
      } else if (this.data.kind === 'chores') {
        const assignment = this.assignmentType();
        const userIds = this.assignmentUserIds();
        message = await this.store.saveChore(id, {
          name,
          description,
          period_type: this.periodType(),
          period_interval: this.needsInterval()
            ? Math.max(1, Math.round(this.periodInterval()))
            : 1,
          rollover: this.rollover() ? 1 : 0,
          track_date_only: this.trackDateOnly() ? 1 : 0,
          assignment_type: assignment,
          assignment_config:
            assignment !== 'no-assignment' && userIds.length > 0 ? userIds.join(',') : null,
        });
      } else {
        message = await this.store.saveBattery(id, {
          name,
          description,
          used_in: this.usedIn().trim() || null,
          charge_interval_days: Math.max(0, Math.round(this.chargeIntervalDays())),
        });
      }
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close(true);
  }

  protected async remove(): Promise<void> {
    const row = this.data.row;
    if (!row || this.busy()) return;
    const ok = await this.confirm.confirm({
      title: 'Delete ' + row.name + '?',
      body: DELETE_BODY[this.data.kind],
      confirmLabel: 'Delete',
    });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    let message: string | null;
    try {
      message = await this.store.remove(this.data.kind, row);
    } finally {
      this.busy.set(false);
    }
    this.error.set(message);
    if (message === null) this.handle.close(true);
  }
}
