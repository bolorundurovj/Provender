import chores from '../../../../test/fixtures/grocy/4.7.1/objects-chores.json';
import batteries from '../../../../test/fixtures/grocy/4.7.1/objects-batteries.json';
import { provideRouter } from '@angular/router';
import f0 from '../../../../test/fixtures/grocy/4.7.1/objects-products.json';
import f1 from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import f2 from '../../../../test/fixtures/grocy/4.7.1/objects-shopping-locations.json';
import f3 from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import f4 from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-unit-conversions.json';
import f5 from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import f6 from '../../../../test/fixtures/grocy/4.7.1/object-update.json';
import f7 from '../../../../test/fixtures/grocy/4.7.1/object-delete.json';
import f8 from '../../../../test/fixtures/grocy/4.7.1/object-create.json';
import f9 from '../../../../test/fixtures/grocy/4.7.1/object-update-missing.json';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { StockStore } from '../../core/stock/stock.store';
import { MasterDataStore, type DataRow } from './master-data.store';
import { MasterDataPage } from './master-data.page';
import { MasterEditor } from './master-editor';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { OVERLAY_DATA, OVERLAY_HANDLE } from '../../ui/overlay/overlay-ref';

const catalog = [f0, f1, f2, f3, f4, f5].map(recordedOutcome);
const row: DataRow = { id: 1, label: 'Test', meta: '', references: [] };
function setup() {
  const http = new FakeHttpPort();
  const refresh = vi.fn();
  const forms = { create: vi.fn(), edit: vi.fn() };
  const create = vi.fn();
  const open = vi.fn().mockReturnValue({ closed: Promise.resolve(false) });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      MasterDataStore,
      { provide: StockStore, useValue: { refresh } },
      { provide: HTTP_PORT, useValue: http },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
      { provide: ProductFormDialogs, useValue: forms },
      { provide: CreateInPlace, useValue: { create } },
      { provide: OverlayService, useValue: { open } },
    ],
  });
  return { http, refresh, forms, create, open, store: TestBed.inject(MasterDataStore) };
}
describe('Master data', () => {
  it('maps recorded records, protects references and recovers from missing data', async () => {
    const { http, store } = setup();
    http.respond(recordedOutcome(f9), ...catalog.slice(1), ...catalog);
    await store.load();
    expect(store.failed()).toBe(true);
    await store.load();
    expect(store.failed()).toBe(false);
    expect(store.rows()[0]?.label).toBe('Bread');
    for (const key of ['unit', 'location', 'group', 'store'] as const) {
      store.selected.set(key);
      const referenced = store.rows().find((r) => r.references.length > 0);
      if (!referenced) throw new Error('Missing reference');
      expect(await store.remove(key, referenced)).toContain('Used by');
    }
    expect(http.requests).toHaveLength(12);
    store.selected.set('conversion');
    expect(store.rows()[0]?.label).toBe('1 Pack = 6 Pieces');
  });
  it('refreshes only after confirmed writes', async () => {
    const { store, http, refresh } = setup();
    const conversion = { fromUnitId: 3, toUnitId: 2, factor: 6 };
    for (const key of ['location', 'unit', 'group', 'store'] as const) {
      http.respond(recordedOutcome(f6));
      expect(await store.edit(key, 1, { name: 'Updated' })).toBeNull();
    }
    http.respond(...[f8, f6, f7, f7, f9].map(recordedOutcome));
    expect(await store.saveConversion(null, conversion)).toBeNull();
    expect(await store.saveConversion(1, conversion)).toBeNull();
    expect(await store.remove('conversion', row)).toBeNull();
    expect(await store.remove('location', row)).toBeNull();
    expect(await store.edit('unit', 1, { name: 'Moved' })).toBeTruthy();
    expect(refresh).toHaveBeenCalledTimes(8);
  });
  it('opens product and named editors from their own lists', async () => {
    const { http, forms, create, open } = setup();
    http.respond(
      recordedOutcome(chores),
      recordedOutcome(batteries),
      { kind: 'network' },
      { kind: 'network' },
      ...catalog,
    );
    const fixture = TestBed.createComponent(MasterDataPage);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.entry')).toBeTruthy();
    });
    el.querySelector<HTMLButtonElement>('.entry')?.click();
    el.querySelector<HTMLButtonElement>('.add')?.click();
    expect(forms.edit).toHaveBeenCalledWith(2, expect.any(HTMLElement));
    expect(forms.create).toHaveBeenCalled();
    el.querySelectorAll<HTMLButtonElement>('nav button')[1]?.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('.entry')?.click();
    el.querySelector<HTMLButtonElement>('.add')?.click();
    expect(create).toHaveBeenCalled();
    const list = el.querySelectorAll<HTMLButtonElement>('nav button');
    expect(list).toHaveLength(10);
    for (const link of Array.from(list)) {
      link.click();
      fixture.detectChanges();
      expect(el.querySelector('.add')?.textContent.trim()).toBe('Add');
    }
    list[7]?.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Kitchen scale');
    el.querySelector<HTMLButtonElement>('.entry')?.click();
    expect(open).toHaveBeenCalledWith(
      MasterEditor,
      expect.objectContaining({ label: 'Edit battery' }),
    );
    expect(open).toHaveBeenCalledWith(
      MasterEditor,
      expect.objectContaining({ label: 'Edit location' }),
    );
  });
  for (const key of ['conversion', 'unit'] as const) {
    it('allows retry on failed ' + key + ' save and confirms deletion', async () => {
      const save = vi.fn().mockResolvedValueOnce('Rejected').mockResolvedValueOnce(null);
      const remove = vi.fn().mockResolvedValue(null);
      const close = vi.fn();
      const confirm = vi.fn().mockResolvedValue(true);
      TestBed.configureTestingModule({
        providers: [
          {
            provide: OVERLAY_DATA,
            useValue: {
              title: 'Edit',
              key,
              row: {
                ...row,
                plural: 'Tests',
                conversion: { fromUnitId: 2, toUnitId: 3, factor: 2, productId: null },
              },
              store: {
                edit: save,
                remove,
                saveConversion: save,
                catalog: () => ({ unit: [], product: [] }),
              },
            },
          },
          { provide: OVERLAY_HANDLE, useValue: { close } },
          { provide: ConfirmService, useValue: { confirm } },
        ],
      });
      const fixture = TestBed.createComponent(MasterEditor);
      fixture.detectChanges();
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const submit = el.querySelector<HTMLButtonElement>('button[type=submit]');
      submit?.click();
      await fixture.whenStable();
      expect(el.textContent).toContain('Rejected');
      expect(close).not.toHaveBeenCalled();
      submit?.click();
      await fixture.whenStable();
      expect(close).toHaveBeenCalledWith(true);
      el.querySelector<HTMLButtonElement>('.delete')?.click();
      await fixture.whenStable();
      expect(confirm).toHaveBeenCalled();
      expect(remove).toHaveBeenCalled();
    });
  }
});
