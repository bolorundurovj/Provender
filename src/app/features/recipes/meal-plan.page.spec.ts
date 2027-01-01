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
  function setup(platform: 'web' | 'android', sectionNames: (string | null)[]) {
    const offset = signal(0);
    const days = () => weekDays(new Date(2026, 11, 14), offset());
    const meals = [
      { id: 1, day: '2026-12-14', recipe_id: 4, recipe_servings: 2, section_id: 2, done: 0 },
      { id: 2, day: '2026-12-14', product_id: 7, section_id: -1, done: 1 },
      { id: 3, day: '2026-12-16', note: 'Out', section_id: 2, done: 0 },
    ];
    const sections = sectionNames.map((name, index) => ({ id: index + 1, name }));
    const store = {
      start: vi.fn(),
      totals: () => [],
      error: () => false,
      busy: () => false,
      onDay: (day: string) => meals.filter((m) => m.day === day),
      week: () => (offset() ? [] : meals),
      sections: () => sections,
      section: () => 'Dinner',
      name: (e: { id: number }) => ['Peas on toast', 'Bread', 'Out'][e.id - 1],
      shadow: (e: { id: number }) => (e.id === 1 ? 9 : undefined),
      statuses: () =>
        new Map([
          [
            9,
            { need_fulfilled: 0, need_fulfilled_with_shopping_list: 1, missing_products_count: 1 },
          ],
        ]),
      today: '2026-12-14',
      days,
      offset,
    };
    const open = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UI_PLATFORM, useValue: platform },
        { provide: OverlayService, useValue: { open } },
      ],
    });
    TestBed.overrideComponent(MealPlanPage, {
      set: { providers: [{ provide: MealPlanStore, useValue: store }] },
    });
    const fixture = TestBed.createComponent(MealPlanPage);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const text = (selector: string) =>
      [...root.querySelectorAll(selector)].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)?.click();
      fixture.detectChanges();
    };
    return { fixture, root, store, open, offset, text, click };
  }
  it('shows the week as a day strip with the meals of the chosen day by section on Android', () => {
    const { store, open, offset, text, click } = setup('android', ['Breakfast', 'Dinner', null]);
    expect(text('.strip b')).toEqual(['14', '15', '16', '17', '18', '19', '20']);
    expect(text('.strip .visually-hidden').slice(0, 3)).toEqual([
      'Monday 14 December, 2 meals',
      'Tuesday 15 December',
      'Wednesday 16 December, 1 meal',
    ]);
    expect(text('.strip [aria-pressed="true"] b')).toEqual(['14']);
    expect(text('h2.day')).toEqual(['Monday 14 December \u00b7 Today']);
    expect(text('h3')).toEqual(['Breakfast', 'Dinner', 'Other']);
    expect(text('.meal a, .meal b')).toEqual(['Peas on toast', 'Bread']);
    expect(text('.meal small')).toEqual([
      '2 servings \u00b7 Missing items are on the list',
      'Done',
    ]);
    expect(text('.caption')).toEqual(['3 meals planned this week']);

    click('[aria-label="Add to Dinner"]');
    expect(open).toHaveBeenCalledWith(
      MealDialog,
      expect.objectContaining({
        kind: 'sheet',
        data: { day: '2026-12-14', label: 'Add to Mon 14 Dec', store, sectionId: 2 },
      }),
    );
    click('[aria-label="Add to Other"]');
    expect(open).toHaveBeenLastCalledWith(
      MealDialog,
      expect.objectContaining({ data: { day: '2026-12-14', label: 'Add to Mon 14 Dec', store } }),
    );

    click('.strip button:nth-child(3)');
    expect(text('h2.day')).toEqual(['Wednesday 16 December']);
    expect(text('.meal')).toEqual(['Out']);
    expect(text('h3')).toEqual(['Breakfast', 'Dinner']);
    expect(text('.empty')).toEqual(['Nothing planned']);

    click('[aria-label="Next week"]');
    expect(offset()).toBe(1);
    expect(text('h2.day')).toEqual(['Monday 21 December']);
    expect(text('.caption')).toEqual(['No meals planned this week']);
  });
  it('groups every meal in one card when Grocy has no named sections', () => {
    const { text } = setup('android', [null]);
    expect(text('h3')).toEqual(['Meals']);
    expect(text('.meal')).toHaveLength(2);
  });
  it('lays out the whole week on the web and opens the picker for a day', () => {
    const { store, open, offset, root, text, click } = setup('web', ['Dinner']);
    expect(root.querySelectorAll('.days section')).toHaveLength(7);
    expect(root.querySelector('.strip')).toBeNull();
    expect(text('.days h2')[0]).toBe('Mon 14 Dec \u00b7 today');
    expect(text('.days article small')[0]).toBe('Dinner');
    click('[aria-label="Next week"]');
    expect(offset()).toBe(1);
    click('.days section button');
    expect(open).toHaveBeenCalledWith(
      MealDialog,
      expect.objectContaining({
        kind: 'dialog',
        data: { day: '2026-12-21', label: 'Add to Mon 21 Dec', store },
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
    expect(root.querySelector('.sections [aria-pressed="true"]')?.textContent.trim()).toBe(
      'Breakfast',
    );
    root.querySelector<HTMLButtonElement>('.sections button:nth-child(2)')?.click();
    root.querySelector<HTMLButtonElement>('.pick')?.click();
    expect(add).toHaveBeenCalledWith('2026-12-14', 3, 1, null, '', 1);
    root.querySelector<HTMLButtonElement>('.choices button')?.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('form button')?.click();
    await fixture.whenStable();
    expect(add).toHaveBeenCalledWith('2026-12-14', 3, null, '2', '', 1);
  });
  it('starts on the section the sheet was opened from', () => {
    const store = {
      sections: () => [
        { id: 1, name: 'Breakfast' },
        { id: 3, name: 'Dinner' },
      ],
      list: () => [],
      busy: () => false,
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: OVERLAY_DATA,
          useValue: { label: 'Add to Mon', day: '2026-12-14', store, sectionId: 1 },
        },
        { provide: OVERLAY_HANDLE, useValue: { close: vi.fn() } },
      ],
    });
    const fixture = TestBed.createComponent(MealDialog);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.sections [aria-pressed="true"]')?.textContent.trim()).toBe(
      'Breakfast',
    );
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
