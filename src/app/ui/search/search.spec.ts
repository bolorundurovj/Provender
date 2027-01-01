import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { Connectivity } from '../../core/connectivity/connectivity.service';
import { type ProductResult, ProductSearch } from '../../core/search/product-search';
import { RecipeSearch } from '../../core/search/recipe-search';
import { ShoppingListActions } from '../../core/shopping/shopping-list-actions';
import { QuickActions } from '../../core/stock/quick-actions';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { ProductFormDialogs } from '../product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../transaction/transaction-dialogs.service';
import { SearchPalette } from './search-palette';
import { SearchPanelComponent } from './search-panel.component';

const yoghurt = {
  productId: 3,
  amount: 2,
  product: { name: 'Greek yoghurt', quantityUnitStockId: 4 },
} as unknown as NonNullable<ProductResult['item']>;
const RESULT: ProductResult = {
  productId: 3,
  name: 'Greek yoghurt',
  summary: '2 Pots · Fridge',
  status: 'dueSoon',
  item: yoghurt,
};

function setup(platform: UiPlatform = 'web') {
  const spies = {
    navigate: vi.fn(() => Promise.resolve(true)),
    consume: vi.fn(() => Promise.resolve(null)),
    purchase: vi.fn(() => Promise.resolve(true)),
    addToList: vi.fn(() => Promise.resolve(true)),
    addNote: vi.fn(() => Promise.resolve(true)),
    create: vi.fn(() => Promise.resolve(null)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: platform },
      { provide: Connectivity, useValue: { online: signal(true) } },
      { provide: Router, useValue: { navigate: spies.navigate } },
      {
        provide: ProductSearch,
        useValue: {
          load: () => Promise.resolve(),
          results: (query: string) => (query.includes('yog') ? [RESULT] : []),
        },
      },
      {
        provide: RecipeSearch,
        useValue: {
          load: () => Promise.resolve(),
          results: (query: string) =>
            query.includes('bowl') ? [{ recipeId: 4, name: 'Yoghurt bowl', enough: false }] : [],
        },
      },
      {
        provide: QuickActions,
        useValue: { consumeAvailability: () => ({ enabled: true }), consumeOne: spies.consume },
      },
      { provide: TransactionDialogs, useValue: { purchase: spies.purchase } },
      {
        provide: ShoppingListActions,
        useValue: { available: true, addWithUndo: spies.addToList, addNoteWithUndo: spies.addNote },
      },
      { provide: ProductFormDialogs, useValue: { create: spies.create } },
      {
        provide: StockStore,
        useValue: { units: () => new Map([[4, { name: 'Pot', namePlural: 'Pots' }]]) },
      },
    ],
  });
  return spies;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const panel = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('pv-search-panel, .android-panel');
const input = (): HTMLInputElement | null | undefined =>
  panel()?.querySelector<HTMLInputElement>('input');
const button = (text: string): HTMLButtonElement | undefined =>
  [...(panel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) =>
    b.textContent.trim().startsWith(text),
  );

async function type(text: string): Promise<void> {
  const field = input();
  if (field) {
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  await settle();
}

function press(key: string): void {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
});

describe('Search palette', () => {
  it('opens once as the palette with the field focused and the default actions', async () => {
    setup();
    const palette = TestBed.inject(SearchPalette);
    palette.open();
    palette.open();
    await settle();
    expect(document.querySelectorAll('pv-overlay-panel')).toHaveLength(1);
    expect(document.querySelector('pv-overlay-panel')?.classList).toContain('panel--palette');
    expect(
      [...(panel()?.querySelectorAll('.search__action') ?? [])].map((a) => a.textContent.trim()),
    ).toEqual(['Scan a barcode', 'Open the stock journal']);
    await expectNoSeriousA11yViolations(panel() ?? document.body);
  });

  it('finds recipes with their stock state and opens one', async () => {
    const spies = setup();
    TestBed.inject(SearchPalette).open();
    await settle();
    await type('bowl');
    const recipes = panel()?.querySelector('[aria-label="Recipes"]');
    expect(recipes?.textContent).toContain('Yoghurt bowl');
    expect(recipes?.textContent).toContain('Not enough in stock');
    button('Yoghurt bowl')?.click();
    await settle();
    expect(spies.navigate).toHaveBeenCalledWith(['/recipes', 4]);
    expect(panel()).toBeNull();
  });

  it('moves through results and actions with the arrow keys and opens a product', async () => {
    const spies = setup();
    TestBed.inject(SearchPalette).open();
    await settle();
    await type('yog');
    expect(panel()?.querySelector('.result__meta')?.textContent).toContain('Due soon');
    input()?.focus();
    press('ArrowDown');
    expect(document.activeElement?.classList).toContain('result__main');
    press('ArrowDown');
    expect(document.activeElement?.textContent).toContain('Create product “yog”');
    press('ArrowUp');
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(input());
    press('Enter');
    button('Greek yoghurt')?.click();
    await settle();
    expect(spies.navigate).toHaveBeenCalledWith(['/stock', 3]);
    expect(document.querySelector('pv-overlay-panel')).toBeNull();
  });

  it('books from the result without closing', async () => {
    const spies = setup();
    TestBed.inject(SearchPalette).open();
    await settle();
    await type('yog');
    button('Consume 1')?.click();
    button('Purchase')?.click();
    button('Add to list')?.click();
    expect(spies.consume).toHaveBeenCalledWith(yoghurt);
    expect(spies.purchase).toHaveBeenCalledWith(3, expect.any(HTMLButtonElement));
    expect(spies.addToList).toHaveBeenCalledWith({
      productId: 3,
      amount: 1,
      label: '1 Pot of Greek yoghurt',
    });
    expect(panel()).not.toBeNull();
  });

  it('offers Create and the note for an unknown name, then closes', async () => {
    const spies = setup();
    const palette = TestBed.inject(SearchPalette);
    palette.open();
    await settle();
    await type('tahini');
    expect(panel()?.querySelector('.search__none')?.textContent).toContain(
      'No product named “tahini”.',
    );
    button('Create “tahini”')?.click();
    await settle();
    expect(spies.create).toHaveBeenCalledWith(null, { name: 'Tahini' });
    expect(panel()).toBeNull();
    palette.open();
    await settle();
    await type('tahini');
    button('Add to shopping list as a note')?.click();
    await settle();
    expect(spies.addNote).toHaveBeenCalledWith('tahini');
  });

  it('runs the query actions and the page actions', async () => {
    const spies = setup();
    const palette = TestBed.inject(SearchPalette);
    for (const [label, check] of [
      ['Create product “yog”', [spies.create, null, { name: 'Yog' }]],
      ['Add “yog” to the shopping list', [spies.addNote, 'yog']],
      ['Scan a barcode', [spies.navigate, ['/scan']]],
      ['Open the stock journal', [spies.navigate, ['/journal']]],
    ] as const) {
      palette.open();
      await settle();
      await type('yog');
      button(label)?.click();
      await settle();
      const [spy, ...args] = check;
      expect(spy).toHaveBeenCalledWith(...args);
      expect(panel()).toBeNull();
    }
  });
});

describe('Android search page', () => {
  it('shows products with action chips and the Actions list with icons', async () => {
    setup('android');
    const fixture = TestBed.createComponent(SearchPanelComponent);
    const root = fixture.nativeElement as HTMLElement;
    root.classList.add('android-panel');
    document.body.append(root);
    await settle();
    await type('yog');
    fixture.detectChanges();
    expect(panel()?.querySelector('.search__heading')?.textContent).toBe('Products');
    expect(button('Add to list')).toBeDefined();
    expect(panel()?.querySelectorAll('.search__action pv-icon')).toHaveLength(4);
    await expectNoSeriousA11yViolations(panel() ?? document.body);
    fixture.destroy();
  });
});

describe('Web search palette', () => {
  it('shows the search icon, outlined result controls and an icon for each action', async () => {
    setup();
    const palette = TestBed.inject(SearchPalette);
    palette.open();
    await settle();
    await type('yog');
    const result = panel()?.querySelector('.result');
    expect(result?.querySelectorAll('.result__actions [pvButton=outlined]')).toHaveLength(3);
    expect(panel()?.querySelector('.search__field pv-icon')).not.toBeNull();
    expect(panel()?.querySelectorAll('.search__action pv-icon')).toHaveLength(4);
  });
});
