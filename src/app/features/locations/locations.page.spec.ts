import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { vi } from 'vitest';
import { StockStore } from '../../core/stock/stock.store';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { UI_PLATFORM } from '../../platform/platform';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { LocationsPage } from './locations.page';

describe('LocationsPage', () => {
  for (const platform of ['web', 'android']) {
    it('opens a freezer and refreshes after creation on ' + platform, async () => {
      const refresh = vi.fn().mockResolvedValue(undefined);
      const select = vi.fn();
      const navigateByUrl = vi.fn();
      const navigate = vi.fn();
      const create = vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 4, name: 'Pantry' });
      TestBed.configureTestingModule({
        providers: [
          { provide: UI_PLATFORM, useValue: platform },
          {
            provide: StockStore,
            useValue: {
              refresh,
              filters: { set: select },
              places: () => [{ id: 3, name: 'Cold', isFreezer: true }],
              error: () => null,
              productsAt: () => Promise.resolve(new Set<number>()),
              rows: () => [],
            },
          },
          { provide: Router, useValue: { navigateByUrl, navigate } },
          { provide: CreateAdapters, useValue: { for: () => ({}) } },
          { provide: CreateInPlace, useValue: { create } },
        ],
      });
      const fixture = TestBed.createComponent(LocationsPage);
      fixture.detectChanges();
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(el.textContent).toContain('Nothing due');
      });
      expect(
        el.querySelector(platform === 'web' ? '.freezer' : 'svg[aria-label="Freezer"]'),
      ).toBeTruthy();
      expect(el.textContent).toContain('Nothing due');
      const add = el.querySelector<HTMLButtonElement>('.new');
      add?.click();
      await fixture.whenStable();
      expect(refresh).toHaveBeenCalledTimes(1);
      add?.click();
      await fixture.whenStable();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(refresh).toHaveBeenCalledTimes(2);
        expect(el.textContent).toContain('Nothing due');
      });
      el.querySelector<HTMLButtonElement>('.place')?.click();
      if (platform === 'android') {
        expect(navigate).toHaveBeenCalledWith(['/locations', 3]);
        expect(navigateByUrl).not.toHaveBeenCalled();
        expect(select).not.toHaveBeenCalled();
      } else {
        expect(select).toHaveBeenCalledWith(expect.objectContaining({ locationId: 3 }));
        expect(navigateByUrl).toHaveBeenCalledWith('/stock');
        expect(navigate).not.toHaveBeenCalled();
      }
    });
  }
});
