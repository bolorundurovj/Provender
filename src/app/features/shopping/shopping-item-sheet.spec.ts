import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM } from '../../platform/platform';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ShoppingItemSheetComponent } from './shopping-item-sheet.component';
import { ShoppingListStore } from './shopping-list.store';

function editor(productId: number | null = 6, platform = 'web') {
  const item = {
    id: 1,
    productId,
    productName: productId ? 'Butter' : null,
    note: 'For dinner',
    amount: 1,
  };
  const updateItem = vi.fn().mockResolvedValue(true);
  const removeItem = vi.fn().mockResolvedValue(false);
  const close = vi.fn();
  const purchase = vi.fn().mockResolvedValue(false);
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: platform },
      { provide: OVERLAY_DATA, useValue: item },
      { provide: OVERLAY_HANDLE, useValue: { close } },
      {
        provide: ShoppingListStore,
        useValue: {
          updateItem,
          removeItem,
          products: () => [{ id: 6, quantityUnitStockId: 1 }],
          error: () => null,
        },
      },
      {
        provide: StockStore,
        useValue: { units: () => new Map([[1, { name: 'Pack', namePlural: 'Packs' }]]) },
      },
      { provide: TransactionDialogs, useValue: { purchase } },
      { provide: Router, useValue: { navigate: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ShoppingItemSheetComponent);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  function fill(id: string, value: string) {
    const field = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(id);
    if (!field) throw new Error(id);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }
  async function click(selector: string) {
    const button = root.querySelector<HTMLButtonElement>(selector);
    if (!button) throw new Error(selector);
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return { item, root, fill, click, close, updateItem, removeItem, purchase };
}

describe('shopping item editor', () => {
  it('keeps edited quantities and notes available after a failed save', async () => {
    const { item, root, fill, click, close, updateItem } = editor();
    expect(root.textContent).toContain('1 Pack');
    fill('#shopping-amount', '0');
    await click('.item-sheet__save');
    expect(root.textContent).toContain('greater than zero');
    expect(updateItem).not.toHaveBeenCalled();
    fill('#shopping-amount', '1.5');
    fill('#shopping-note', 'Weekend');
    expect(root.textContent).toContain('1.5 Packs');
    updateItem.mockResolvedValueOnce(false);
    await click('.item-sheet__save');
    expect(close).not.toHaveBeenCalled();
    expect(root.textContent).toContain('Could not save');
    await click('.item-sheet__save');
    expect(updateItem).toHaveBeenLastCalledWith(item, 1.5, 'Weekend');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes unchanged notes without a write and omits product actions', async () => {
    const { root, click, updateItem, close } = editor(null);
    expect(root.textContent).toContain('×1');
    expect(root.textContent).not.toContain('Purchase now');
    await click('.item-sheet__save');
    expect(updateItem).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('leaves the editor open after cancellation or a failed removal', async () => {
    const { click, removeItem, close, root } = editor();
    await click('.item-sheet__actions button');
    await click('.item-sheet__remove');
    expect(root.textContent).toContain('Could not remove');
    expect(close).not.toHaveBeenCalled();
    removeItem.mockResolvedValueOnce(true);
    await click('.item-sheet__remove');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('saves Android textarea edits with the adjusted amount', async () => {
    const { click, fill, updateItem, item } = editor(6, 'android');
    await click('[aria-label="Increase amount"]');
    fill('textarea', 'Milk');
    await click('.item-sheet__save');
    expect(updateItem).toHaveBeenCalledWith(item, 2, 'Milk');
  });
});
