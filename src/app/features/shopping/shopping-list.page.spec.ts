import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { expect, it, vi } from 'vitest';
import { renderPageActions } from '../../../testing/page-actions';
import { StockStore } from '../../core/stock/stock.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ShoppingListPage } from './shopping-list.page';
import { ShoppingListStore } from './shopping-list.store';

it('switches between Android list and action menus and closes on a second tap', () => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: HTTP_PORT, useValue: {} },
      { provide: CONNECTION_SOURCE, useValue: { current: () => Promise.resolve(null) } },
      { provide: NOTIFIER, useValue: { show: vi.fn() } },
      { provide: UI_PLATFORM, useValue: 'android' },
    ],
  });
  vi.spyOn(TestBed.inject(StockStore), 'refresh').mockResolvedValue();
  vi.spyOn(TestBed.inject(ShoppingListStore), 'loadLists').mockResolvedValue();
  const fixture = TestBed.createComponent(ShoppingListPage);
  fixture.detectChanges();
  const header = renderPageActions();
  const root = fixture.nativeElement as HTMLElement;
  const tap = (label: string) => {
    header.root.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')?.click();
    fixture.detectChanges();
    return root.querySelector('.shopping__mobile-menu')?.textContent;
  };
  expect(tap('Switch shopping list')).toContain('New list');
  expect(tap('Shopping list options')).toContain('Clear list');
  expect(tap('Shopping list options')).toBeUndefined();
  header.destroy();
});
