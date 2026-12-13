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
import { renderPageActions } from '../../../testing/page-actions';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CLOCK } from '../../core/clock/clock';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { NOTIFIER } from '../../core/notifications/notifier';
import { QuickActions } from '../../core/stock/quick-actions';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { StockOverviewPage } from './stock-overview.page';

describe('StockOverviewPage', () => {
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

  const rowNames = (): string[] =>
    [...element.querySelectorAll('tbody th .product__name')].map((n) => n.textContent.trim());
  const chip = (label: string): HTMLButtonElement | undefined =>
    [...element.querySelectorAll<HTMLButtonElement>('button[pvChip]')].find((c) =>
      c.textContent.includes(label),
    );

  it('renders a semantic table with column headers and one row per product', () => {
    expect([...element.querySelectorAll('thead th')].map((th) => th.getAttribute('scope'))).toEqual(
      Array(7).fill('col'),
    );
    expect([...element.querySelectorAll('thead th')].map((th) => th.textContent.trim())).toEqual([
      'Product',
      'Amount',
      'Location',
      'Next due date',
      'Status',
      'Value',
      'Actions',
    ]);
    expect(rowNames()).toEqual(['Bread', 'Eggs', 'Frozen peas', 'Greek yoghurt', 'Milk']);
    const yoghurt = element.querySelectorAll('tbody tr')[3];
    expect(yoghurt?.textContent).toContain('2 Pots');
    expect(yoghurt?.textContent).toContain('Fridge');
    expect(yoghurt?.textContent).toContain('Mon 14 Dec');
    expect(yoghurt?.textContent).toContain('Due soon');
    expect(yoghurt?.textContent).toContain('$3.00');
    expect(element.querySelector('.summary')?.textContent).toBe('5 products · stock value $13.50');
  });

  it('announces the sort state on sortable columns', async () => {
    const header = (name: string): HTMLElement | undefined =>
      [...element.querySelectorAll<HTMLElement>('thead th')].find((th) =>
        th.textContent.includes(name),
      );
    expect(header('Product')?.getAttribute('aria-sort')).toBe('ascending');
    expect(header('Location')?.hasAttribute('aria-sort')).toBe(false);
    header('Amount')?.querySelector('button')?.click();
    await settle();
    expect(header('Amount')?.getAttribute('aria-sort')).toBe('ascending');
    expect(header('Product')?.getAttribute('aria-sort')).toBe('none');
    header('Amount')?.querySelector('button')?.click();
    await settle();
    expect(header('Amount')?.getAttribute('aria-sort')).toBe('descending');
    expect(rowNames()[0]).toBe('Frozen peas');
  });

  it('filters by status chip with counts, text and location together', async () => {
    expect(
      [...element.querySelectorAll('button[pvChip]')].map((c) =>
        c.textContent.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual(['All 5', 'Due soon 1', 'Overdue 1', 'Expired 1', 'Below min. stock 1']);
    chip('Expired')?.click();
    await settle();
    expect(rowNames()).toEqual(['Milk']);
    expect(chip('Expired')?.getAttribute('aria-pressed')).toBe('true');
    chip('All')?.click();
    const select = element.querySelector<HTMLSelectElement>('#stock-location');
    if (!select) throw new Error('No location select');
    select.value = '2';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(rowNames()).toEqual(['Eggs', 'Greek yoghurt', 'Milk']);
    const input = element.querySelector<HTMLInputElement>('#stock-filter');
    if (!input) throw new Error('No filter');
    input.value = 'egg';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rowNames()).toEqual(['Eggs']);
    input.value = 'tahini';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(element.querySelector('.empty')?.textContent).toBe('No products match these filters.');
    select.value = '';
    select.dispatchEvent(new Event('change'));
  });

  it('groups by product group', async () => {
    element.querySelector<HTMLButtonElement>('.toolbar__group')?.click();
    await settle();
    expect([...element.querySelectorAll('.group-heading')].map((h) => h.textContent)).toEqual([
      'Bakery',
      'Dairy',
      'Frozen',
    ]);
    expect(element.querySelectorAll('table')).toHaveLength(3);
    expect(element.querySelector('.toolbar__group')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('runs Consume 1 and Mark as opened from the row and opens the actions from More', async () => {
    const actions = TestBed.inject(QuickActions);
    const consume = vi.spyOn(actions, 'consumeOne').mockResolvedValue(null);
    const open = vi.spyOn(actions, 'openOne').mockResolvedValue(null);
    const row = element.querySelectorAll('tbody tr')[3];
    const consumeButton = row?.querySelector<HTMLButtonElement>(
      '[aria-label="Consume 1 Pot of Greek yoghurt"]',
    );
    consumeButton?.click();
    row
      ?.querySelector<HTMLButtonElement>('[aria-label="Mark 1 Pot of Greek yoghurt as opened"]')
      ?.click();
    expect(consume).toHaveBeenCalledWith(expect.objectContaining({ productId: 3 }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ productId: 3 }));
    row?.querySelector<HTMLButtonElement>('[aria-label="More actions for Greek yoghurt"]')?.click();
    await settle();
    const dialog = document.querySelector('pv-overlay-panel');
    expect(dialog?.classList).toContain('panel--dialog');
    expect(dialog?.getAttribute('aria-label')).toBe('Actions for Greek yoghurt');
    TestBed.inject(OverlayService).closeTop();
  });

  it('offers New product in the page header, which opens the product form', () => {
    const create = vi.spyOn(TestBed.inject(ProductFormDialogs), 'create').mockResolvedValue(null);
    const actions = renderPageActions();
    const button = actions.root.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent.trim()).toBe('New product');
    button?.click();
    expect(create).toHaveBeenCalledWith(button);
    actions.destroy();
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
