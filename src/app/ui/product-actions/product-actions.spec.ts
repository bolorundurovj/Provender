import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { type ProductActionsModel } from '../../core/stock/product-actions';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { OverlayService } from '../overlay/overlay.service';
import { ProductActionsSheet } from './product-actions-sheet';

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

const panel = (): HTMLElement | null => document.querySelector('pv-overlay-panel');

function model(run: () => void): ProductActionsModel {
  return {
    name: 'Greek yoghurt',
    summary: '0 Pots · Fridge',
    actions: [
      { kind: 'consumeOne', label: 'Consume 1 Pot', disabledReason: 'Not in stock', run },
      { kind: 'details', label: 'Product details', disabledReason: null, run },
    ],
  };
}

function open(platform: UiPlatform, run: () => void = vi.fn()): void {
  TestBed.configureTestingModule({ providers: [{ provide: UI_PLATFORM, useValue: platform }] });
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
    const [consume, details] = [
      ...(panel()?.querySelectorAll<HTMLButtonElement>('.actions__item') ?? []),
    ];
    expect(consume?.disabled).toBe(true);
    const reason = panel()?.querySelector(`#${consume?.getAttribute('aria-describedby') ?? ''}`);
    expect(reason?.textContent).toBe('Not in stock');
    await expectNoSeriousA11yViolations(panel() ?? document.body);
    details?.click();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('shows a dialog on the web', async () => {
    open('web');
    await settle();
    expect(panel()?.classList).toContain('panel--dialog');
    expect(panel()?.getAttribute('aria-label')).toBe('Actions for Greek yoghurt');
  });
});
