import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { OVERLAY_HANDLE, OVERLAY_DATA } from '../../ui/overlay/overlay-ref';
import { MealPlanPage } from './meal-plan.page';
import { MealDialog } from './meal-dialog';
import { signal } from '@angular/core';
import { weekDays } from '../../core/recipes/recipes.store';

describe('Planning meals', () => {
  it('can change weeks and open the picker for a day', () => {
    const offset = signal(0);
    const days = () => weekDays(new Date(2026, 11, 14), offset());
    const store = {
      start: vi.fn(),
      totals: () => [],
      error: () => false,
      busy: () => false,
      onDay: (day: string) => (day === '2026-12-14' ? [{ id: 1, done: true }] : []),
      section: () => 'Dinner',
      name: () => 'Peas on toast',
      today: '2026-12-14',
      days,
      offset,
    };
    const open = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UI_PLATFORM, useValue: 'android' },
        { provide: OverlayService, useValue: { open } },
      ],
    });
    TestBed.overrideComponent(MealPlanPage, {
      set: { providers: [{ provide: MealPlanStore, useValue: store }] },
    });
    const fixture = TestBed.createComponent(MealPlanPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('section')).toHaveLength(7);
    expect(root.querySelector('article small')?.textContent).toBe('Dinner');
    expect(root.querySelector('h2')?.textContent).toContain('Monday 14 December \u00b7 Today');
    root.querySelector<HTMLButtonElement>('[aria-label="Next week"]')?.click();
    fixture.detectChanges();
    expect(offset()).toBe(1);
    root.querySelector<HTMLButtonElement>('section button')?.click();
    expect(open).toHaveBeenCalledWith(
      MealDialog,
      expect.objectContaining({
        kind: 'sheet',
        data: { day: '2026-12-21', label: 'Add to Monday 21 December', store },
      }),
    );
  });
  it('applies the selected section to recipe and product additions', async () => {
    const add = vi.fn().mockResolvedValue(true);
    const store = {
      sections: () => [
        { id: 1, name: 'Breakfast' },
        { id: 3, name: 'Lunch' },
      ],
      list: () => [{ name: 'Peas on toast', id: 1 }],
      statuses: () => new Map([[1, { need_fulfilled: true }]]),
      products: () => [{ id: 2, name: 'Bread' }],
      busy: () => false,
      add,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: OVERLAY_DATA, useValue: { label: 'Add to Monday', day: '2026-12-14', store } },
        { provide: OVERLAY_HANDLE, useValue: { close: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(MealDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.sections button:nth-child(2)')?.click();
    root.querySelector<HTMLButtonElement>('.pick')?.click();
    expect(add).toHaveBeenCalledWith('2026-12-14', 3, 1, null, '', 1);
    root.querySelector<HTMLButtonElement>('.choices button')?.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('form button')?.click();
    await fixture.whenStable();
    expect(add).toHaveBeenCalledWith('2026-12-14', 3, null, '2', '', 1);
  });
  it('keeps a failed note open until confirmed', async () => {
    const add = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const close = vi.fn();
    const store = { sections: () => [], list: () => [], busy: () => false, add };
    TestBed.configureTestingModule({
      providers: [
        { provide: OVERLAY_DATA, useValue: { label: 'Add to Monday', day: '2026-12-14', store } },
        { provide: OVERLAY_HANDLE, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(MealDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('.choices button:last-child')?.click();
    fixture.detectChanges();
    const note = root.querySelector('input');
    if (!note) throw new Error('Missing note');
    note.value = 'Lunch out';
    const submit = root.querySelector<HTMLButtonElement>('form button');
    submit?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeTruthy();
    expect(close).not.toHaveBeenCalled();
    submit?.click();
    await fixture.whenStable();
    expect(close).toHaveBeenCalled();
  });
});
