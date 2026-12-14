import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { vi } from 'vitest';
import { type HouseholdKind } from '../../api/grocy/household';
import { HouseholdStore, type HouseholdRow } from '../../core/household/household.store';
import { CONFIRMER } from '../../core/notifications/confirmer';
import { UI_PLATFORM } from '../../platform/platform';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { HouseholdEditor, type HouseholdEditorData } from './household-editor';
import { HouseholdPage } from './household.page';

describe('Household page', () => {
  for (const path of ['chores', 'tasks', 'batteries'] as const) {
    it('loads, retries and opens editor for ' + path, () => {
      const load = vi.fn();
      const open = vi.fn();
      const rows: HouseholdRow[] = [];
      TestBed.configureTestingModule({
        providers: [
          { provide: UI_PLATFORM, useValue: 'web' },
          { provide: OverlayService, useValue: { open } },
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { queryParams: {}, routeConfig: { path } } },
          },
          {
            provide: HouseholdStore,
            useValue: {
              load,
              error: () => ({ [path]: true }),
              loading: () => ({}),
              busy: () => false,
              chores: () => rows,
              tasks: () => rows,
              batteries: () => rows,
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(HouseholdPage);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(path);
      const buttons = [...root.querySelectorAll('button')];
      buttons.find((b) => b.textContent.includes('Retry'))?.click();
      expect(load.mock.calls).toEqual([[path], [path]]);
      buttons.find((b) => b.textContent.includes('New '))?.click();
      expect(open).toHaveBeenCalledTimes(1);
    });
  }
});

describe('HouseholdEditor', () => {
  function setupEditor(kind: HouseholdKind, row: HouseholdRow | null = null) {
    const close = vi.fn();
    const confirm = vi.fn().mockResolvedValue(true);
    const loadEditorData = vi.fn().mockResolvedValue(undefined);
    const saveTask = vi.fn().mockResolvedValue(null);
    const saveChore = vi.fn().mockResolvedValue(null);
    const saveBattery = vi.fn().mockResolvedValue(null);
    const remove = vi.fn().mockResolvedValue(null);
    const createTaskCategory = vi.fn().mockResolvedValue({ id: 9, name: 'Errands' });
    const users = signal([
      { id: 1, username: 'admin', first: 'Alex', last: 'Admin', displayName: 'Alex Admin' },
      { id: 2, username: 'sam', first: 'Sam', last: '', displayName: 'Sam' },
    ]);
    const taskCategories = signal([{ id: 1, name: 'Home' }]);

    TestBed.configureTestingModule({
      providers: [
        { provide: UI_PLATFORM, useValue: 'web' },
        { provide: OVERLAY_DATA, useValue: { kind, row } satisfies HouseholdEditorData },
        { provide: OVERLAY_HANDLE, useValue: { close } },
        { provide: CONFIRMER, useValue: { confirm } },
        {
          provide: HouseholdStore,
          useValue: {
            users,
            taskCategories,
            loadEditorData,
            saveTask,
            saveChore,
            saveBattery,
            remove,
            createTaskCategory,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HouseholdEditor);
    fixture.detectChanges();
    return {
      fixture,
      el: fixture.nativeElement as HTMLElement,
      close,
      confirm,
      saveTask,
      saveChore,
      saveBattery,
      remove,
      createTaskCategory,
    };
  }

  function setInput(el: HTMLElement, selector: string, value: string): void {
    const input = el.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    if (!input) throw new Error('Missing ' + selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function setSelect(el: HTMLElement, selector: string, value: string): void {
    const select = el.querySelector<HTMLSelectElement>(selector);
    if (!select) throw new Error('Missing ' + selector);
    select.value = value;
    select.dispatchEvent(new Event('change'));
  }

  it('creates a task with an inline-created category and assigned user', async () => {
    const { fixture, el, saveTask, createTaskCategory, close } = setupEditor('tasks');
    await fixture.whenStable();
    setInput(el, 'input[name=name]', 'Buy lightbulbs');
    setInput(el, 'input[name=dueDate]', '2026-12-20');
    setInput(el, 'textarea[name=description]', 'Warm white E27');
    el.querySelector<HTMLButtonElement>('.inline-btn')?.click();
    await fixture.whenStable();
    setInput(el, '#new-task-category', 'Errands');
    await fixture.whenStable();
    const addBtn = [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add');
    addBtn?.click();
    await fixture.whenStable();
    expect(createTaskCategory).toHaveBeenCalledWith('Errands');

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveTask).toHaveBeenCalledWith(null, {
      name: 'Buy lightbulbs',
      description: 'Warm white E27',
      due_date: '2026-12-20',
      category_id: 9,
      assigned_to_user_id: null,
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('edits and deletes a chore with schedule and user assignment', async () => {
    const row: HouseholdRow = {
      id: 2,
      name: 'Water the herbs',
      due: '2026-12-14',
      when: 'Due today',
      meta: '',
      overdue: false,
      periodType: 'daily',
      periodInterval: 2,
      rollover: false,
      trackDateOnly: false,
      assignmentType: 'no-assignment',
      assignmentUserIds: [],
    };
    const { fixture, el, saveChore, remove, confirm, close } = setupEditor('chores', row);
    await fixture.whenStable();
    setSelect(el, 'select[name=assignmentType]', 'who-least-did-first');
    fixture.detectChanges();
    const userChecks = el.querySelectorAll<HTMLInputElement>('fieldset.users input[type=checkbox]');
    userChecks[0]?.click();
    userChecks[1]?.click();
    userChecks[1]?.click();
    fixture.detectChanges();

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveChore).toHaveBeenCalledWith(2, {
      name: 'Water the herbs',
      description: null,
      period_type: 'daily',
      period_interval: 2,
      rollover: 0,
      track_date_only: 0,
      assignment_type: 'who-least-did-first',
      assignment_config: '1',
    });
    expect(close).toHaveBeenCalledWith(true);

    confirm.mockResolvedValueOnce(false);
    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(remove).not.toHaveBeenCalled();

    confirm.mockResolvedValueOnce(true);
    el.querySelector<HTMLButtonElement>('button.danger')?.click();
    await fixture.whenStable();
    expect(remove).toHaveBeenCalledWith('chores', row);
  });

  it('creates a battery and displays API errors when save fails', async () => {
    const { fixture, el, saveBattery, close } = setupEditor('batteries');
    await fixture.whenStable();
    saveBattery.mockResolvedValueOnce('Server rejected battery');
    setInput(el, 'input[name=name]', 'Doorbell');
    setInput(el, 'input[name=usedIn]', 'Front porch');
    setInput(el, 'input[name=chargeIntervalDays]', '45');
    await fixture.whenStable();

    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Server rejected battery');
    expect(close).not.toHaveBeenCalled();

    saveBattery.mockResolvedValueOnce(null);
    el.querySelector('form')?.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(saveBattery).toHaveBeenLastCalledWith(null, {
      name: 'Doorbell',
      description: null,
      used_in: 'Front porch',
      charge_interval_days: 45,
    });
    expect(close).toHaveBeenCalledWith(true);
  });
});
