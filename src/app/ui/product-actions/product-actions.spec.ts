import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { type ProductActionsModel } from '../../core/stock/product-actions';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { Connectivity } from '../../core/connectivity/connectivity.service';
import { ProductFormDialogs } from '../product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../transaction/transaction-dialogs.service';
import { ProductActionsSheet } from './product-actions-sheet';

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const purchaseDialog = vi.fn(() => Promise.resolve(true));
const consumeDialog = vi.fn(() => Promise.resolve(true));
const editDialog = vi.fn(() => Promise.resolve(null));

const panel = (): HTMLElement | null => document.querySelector('pv-overlay-panel');

function model(run: () => void): ProductActionsModel {
  return {
    productId: 3,
    name: 'Greek yoghurt',
    summary: '0 Pots · Fridge',
    actions: [
      { kind: 'consumeOne', label: 'Consume 1 Pot', disabledReason: 'Not in stock', run },
      { kind: 'addToList', label: 'Add to shopping list', disabledReason: null, run },
      { kind: 'details', label: 'Product details', disabledReason: null, run },
    ],
  };
}

function open(platform: UiPlatform, run: () => void = vi.fn()): void {
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: platform },
      {
        provide: TransactionDialogs,
        useValue: { purchase: purchaseDialog, consume: consumeDialog },
      },
      { provide: ProductFormDialogs, useValue: { edit: editDialog } },
      { provide: Connectivity, useValue: { online: () => true } },
    ],
  });
  TestBed.inject(ProductActionsSheet).open(model(run));
}

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
});

describe('ProductActionsSheet', () => {
  it('shows a sheet on Android that closes before the chosen action runs', async () => {
    const run = vi.fn(() => {
      expect(panel()).toBeNull();
    });
    open('android', run);
    await settle();
    expect(panel()?.classList).toContain('panel--sheet');
    expect(panel()?.querySelector('.actions__summary')?.textContent).toBe('0 Pots · Fridge');
    const items = [...(panel()?.querySelectorAll<HTMLButtonElement>('.actions__item') ?? [])];
    const [consume, details] = [items[0], items.at(-2)];
    expect(consume?.disabled).toBe(true);
    const reason = panel()?.querySelector(`#${consume?.getAttribute('aria-describedby') ?? ''}`);
    expect(reason?.textContent).toBe('Not in stock');
    await expectNoSeriousA11yViolations(panel() ?? document.body);
    details?.click();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('adds Purchase before Add to shopping list and opens the purchase dialog', async () => {
    open('web');
    await settle();
    const labels = [...(panel()?.querySelectorAll('.actions__item') ?? [])].map((item) =>
      item.textContent.trim(),
    );
    expect(labels).toEqual([
      'Consume 1 Pot Not in stock',
      'Purchase',
      'Consume Not in stock',
      'Transfer Not in stock',
      'Inventory',
      'Add to shopping list',
      'Product details',
      'Edit product',
    ]);
    [...(panel()?.querySelectorAll<HTMLButtonElement>('.actions__item') ?? [])][1]?.click();
    expect(purchaseDialog).toHaveBeenCalledWith(3, null);
  });

  it('ends with Edit product, which opens the product form', async () => {
    open('web');
    await settle();
    [...(panel()?.querySelectorAll<HTMLButtonElement>('.actions__item') ?? [])].at(-1)?.click();
    expect(editDialog).toHaveBeenCalledWith(3, null);
  });

  it('shows a dialog on the web', async () => {
    open('web');
    await settle();
    expect(panel()?.classList).toContain('panel--dialog');
    expect(panel()?.getAttribute('aria-label')).toBe('Actions for Greek yoghurt');
  });
});
