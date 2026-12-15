import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { vi } from 'vitest';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import entriesFixture from '../../../../test/fixtures/grocy/4.7.1/stock-locations-entries.json';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';
import { StockStore } from '../../core/stock/stock.store';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import type { HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM } from '../../platform/platform';
import { LocationStockPage } from './location-stock.page';

function fullLoad(): HttpOutcome[] {
  return [
    recordedOutcome(dueSoon),
    recordedOutcome(stockFixture),
    recordedOutcome(volatileFixture),
    recordedOutcome(groupsFixture),
    recordedOutcome(locationsFixture),
    recordedOutcome(unitsFixture),
    recordedOutcome(configFixture),
  ];
}

function setup(locationId: string, entries: HttpOutcome) {
  const http = new FakeHttpPort().respond(...fullLoad(), entries, ...fullLoad(), entries);
  const params = new BehaviorSubject(convertToParamMap({ locationId }));
  TestBed.configureTestingModule({
    providers: [
      { provide: UI_PLATFORM, useValue: 'android' },
      { provide: HTTP_PORT, useValue: http },
      { provide: CLOCK, useValue: () => new Date(2026, 11, 12, 12) },
      { provide: NOTIFIER, useValue: { show: vi.fn() } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
      {
        provide: ActivatedRoute,
        useValue: { paramMap: params, snapshot: { paramMap: params.value } },
      },
    ],
  });
  return { http, store: TestBed.inject(StockStore) };
}

describe('LocationStockPage', () => {
  it('selects the route location before showing stock', async () => {
    const { store } = setup('2', recordedOutcome(entriesFixture));
    const fixture = TestBed.createComponent(LocationStockPage);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect([...element.querySelectorAll('.row__name')].map((n) => n.textContent.trim())).toEqual([
        'Milk',
        'Greek yoghurt',
        'Eggs',
      ]);
    });
    expect(store.filters()).toEqual({
      text: '',
      status: null,
      locationId: 2,
      productIdsAtLocation: new Set([1, 3, 4]),
    });
  });

  it('falls back to the product location when location entries cannot be loaded', async () => {
    const { store } = setup('2', { kind: 'network' });
    const fixture = TestBed.createComponent(LocationStockPage);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect([...element.querySelectorAll('.row__name')].map((n) => n.textContent.trim())).toEqual([
        'Milk',
        'Greek yoghurt',
        'Eggs',
      ]);
    });
    expect(store.filters()).toEqual({ text: '', status: null, locationId: 2 });
  });

  it('does not load stock for an invalid location id', async () => {
    const { http } = setup('0', recordedOutcome(entriesFixture));
    const fixture = TestBed.createComponent(LocationStockPage);
    const element = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(http.requests).toEqual([]);
    expect(element.textContent).toContain('Loading location');
  });
});
