import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import configFixture from '../../../../test/fixtures/grocy/4.7.1/system-config.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import unitsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-quantity-units.json';
import stockFixture from '../../../../test/fixtures/grocy/4.7.1/stock.json';
import volatileFixture from '../../../../test/fixtures/grocy/4.7.1/stock-volatile.json';
import dueSoon from '../../../../test/fixtures/grocy/4.7.1/user-setting-due-soon-days.json';
import detailsFixture from '../../../../test/fixtures/grocy/4.7.1/stock-product-details.json';
import stockLogFixture from '../../../../test/fixtures/grocy/4.7.1/stock-log-query.json';
import restrictedFixture from '../../../../test/fixtures/grocy/4.7.1/restricted-consume.json';
import { bookingCommand } from '../../api/grocy/bookings';
import { TransactionCoordinator } from '../../core/transactions/transaction-coordinator';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';
import { QuickActions } from '../../core/stock/quick-actions';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { PageActions } from '../../core/navigation/page-actions.service';
import { UI_PLATFORM } from '../../platform/platform';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { StockOverviewPage } from './stock-overview.page';

describe('Android stock overview', () => {
  let element: HTMLElement;
  let settle: () => Promise<void>;

  beforeEach(async () => {
    const http = new FakeHttpPort().respond(
      recordedOutcome(dueSoon),
      recordedOutcome(stockFixture),
      recordedOutcome(volatileFixture),
      recordedOutcome(groupsFixture),
      recordedOutcome(locationsFixture),
      recordedOutcome(unitsFixture),
      recordedOutcome(configFixture),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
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
      ],
    });
    const fixture = TestBed.createComponent(StockOverviewPage);
    element = fixture.nativeElement as HTMLElement;
    settle = async () => {
      for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
      }
    };
    await settle();
  });

  const names = (): string[] =>
    [...element.querySelectorAll('.row__name')].map((n) => n.textContent.trim());
  const chip = (label: string): HTMLButtonElement | undefined =>
    [...element.querySelectorAll<HTMLButtonElement>('button[pvChip]')].find((c) =>
      c.textContent.trim().startsWith(label),
    );

  it('lists products most urgent first with amount, location and one status chip', () => {
    expect(element.querySelector('table')).toBeNull();
    expect(names()).toEqual(['Milk', 'Bread', 'Greek yoghurt', 'Eggs', 'Frozen peas']);
    const rows = [...element.querySelectorAll('.row')];
    expect(rows[0]?.querySelector('.row__meta')?.textContent).toBe('1 Pack · Fridge');
    expect(rows[0]?.querySelector('pv-status-chip')?.textContent).toContain('Expired · 2 days ago');
    expect(rows[3]?.querySelector('pv-status-chip')?.textContent).toContain(
      'Below min. stock · 2 of 6',
    );
    expect(rows[4]?.querySelector('pv-status-chip')).toBeNull();
    expect(element.querySelector('.summary')?.textContent).toMatch(/^5 products · stock value /);
  });

  it('combines the status, location and text filters', async () => {
    chip('Due soon')?.click();
    await settle();
    expect(names()).toEqual(['Greek yoghurt']);
    chip('All')?.click();
    chip('Freezer')?.click();
    await settle();
    expect(names()).toEqual(['Frozen peas']);
    expect(chip('Freezer')?.getAttribute('aria-pressed')).toBe('true');
    const input = element.querySelector<HTMLInputElement>('#android-stock-filter');
    if (input) {
      input.value = 'milk';
      input.dispatchEvent(new Event('input'));
    }
    await settle();
    expect(names()).toEqual([]);
    expect(element.querySelector('.empty')?.textContent).toBe('No products match these filters.');
    chip('All locations')?.click();
    await settle();
    expect(names()).toEqual(['Milk']);
  });

  it('books Consume 1 from the row and opens the product actions sheet from More', async () => {
    const consume = vi.spyOn(TestBed.inject(QuickActions), 'consumeOne').mockResolvedValue(null);
    element.querySelector<HTMLButtonElement>('[aria-label="Consume 1 Pack of Milk"]')?.click();
    expect(consume).toHaveBeenCalledWith(expect.objectContaining({ productId: 1 }));
    element.querySelector<HTMLButtonElement>('[aria-label="More actions for Milk"]')?.click();
    await settle();
    const sheet = document.querySelector('pv-overlay-panel');
    expect(sheet?.classList).toContain('panel--sheet');
    expect(sheet?.getAttribute('aria-label')).toBe('Actions for Milk');
    TestBed.inject(OverlayService).closeTop();
  });

  it('hands the group and journal actions to the app bar and groups by product group', async () => {
    const template = TestBed.inject(PageActions).template();
    expect(template).not.toBeNull();
    const toggle = document.createElement('div');
    const view = template?.createEmbeddedView({});
    view?.detectChanges();
    toggle.append(...((view?.rootNodes ?? []) as Node[]));
    const button = toggle.querySelector<HTMLButtonElement>('button');
    expect(button?.getAttribute('aria-label')).toBe('Group by product group');
    expect(toggle.querySelector('a')?.getAttribute('aria-label')).toBe('Stock journal');
    button?.click();
    await settle();
    expect([...element.querySelectorAll('.group')].map((g) => g.textContent)).toEqual([
      'Bakery',
      'Dairy',
      'Frozen',
    ]);
    view?.detectChanges();
    expect(button?.getAttribute('aria-label')).toBe('Show as one list');
    view?.destroy();
  });

  it('shows a refused consume in place of the row with Retry and Discard (S3)', async () => {
    const port = TestBed.inject(HTTP_PORT);
    if (!(port instanceof FakeHttpPort)) throw new Error('expected the fake port');
    port.respond(
      recordedOutcome(detailsFixture),
      recordedOutcome(stockLogFixture),
      recordedOutcome(restrictedFixture),
    );
    await TestBed.inject(TransactionCoordinator).book({
      command: bookingCommand('consume', 1, { amount: 1 }),
      label: 'Consume 1',
    });
    await settle();
    const row = element.querySelector<HTMLElement>('pv-failed-booking');
    expect(row?.textContent).toContain('Milk');
    expect(row?.textContent).toContain('“Consume 1” was not saved');
    const quick = TestBed.inject(QuickActions);
    const retry = vi.spyOn(quick, 'retry').mockResolvedValue();
    const discard = vi.spyOn(quick, 'discard');
    const buttons = [...(row?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    buttons[0]?.click();
    buttons[1]?.click();
    expect(retry.mock.calls[0]?.[0].productId).toBe(1);
    expect(retry.mock.calls[0]?.[1].request.label).toBe('Consume 1');
    expect(discard).toHaveBeenCalledTimes(1);
    await expectNoSeriousA11yViolations(row ?? element);
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(element);
  });
});
