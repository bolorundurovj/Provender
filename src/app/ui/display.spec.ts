import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../testing/axe';
import { ButtonComponent, type ButtonVariant } from './button/button.component';
import { ChipComponent } from './chip/chip.component';
import { EmptyStateComponent } from './empty-state/empty-state.component';
import { IconComponent } from './icon/icon.component';
import { ICONS } from './icon/icons';
import { ListRowComponent } from './list-row/list-row.component';
import { StatusChipComponent, type StatusKind } from './status-chip/status-chip.component';

@Component({
  imports: [
    ButtonComponent,
    ChipComponent,
    EmptyStateComponent,
    IconComponent,
    ListRowComponent,
    StatusChipComponent,
  ],
  template: `
    <button
      type="button"
      pvButton
      [pvButton]="variant()"
      [disabled]="disabled()"
      (click)="clicks.set(clicks() + 1)"
    >
      Purchase
    </button>
    <button type="button" pvButton>Default</button>
    <button
      type="button"
      pvChip
      [selected]="selected()"
      [count]="count()"
      (click)="selected.set(!selected())"
    >
      Expired
    </button>
    <pv-status-chip [status]="status()" [detail]="detail()" />
    <pv-list-row title="Greek yoghurt" [supporting]="supporting()" (activate)="opened.set(true)">
      <pv-icon pvLeading name="stock" />
      <pv-status-chip status="dueSoon" detail="tomorrow" />
      <button type="button" pvTrailing pvButton="text">Consume 1</button>
    </pv-list-row>
    <pv-empty-state message="No products match these filters." [icon]="emptyIcon()">
      <button type="button" pvButton="tonal">Clear filters</button>
    </pv-empty-state>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly variant = signal<ButtonVariant>('filled');
  readonly disabled = signal(false);
  readonly clicks = signal(0);
  readonly selected = signal(false);
  readonly count = signal<number | null>(3);
  readonly status = signal<StatusKind>('expired');
  readonly detail = signal<string | null>(null);
  readonly supporting = signal<string | null>('2 Pots · Fridge');
  readonly opened = signal(false);
  readonly emptyIcon = signal<'search' | null>('search');
}

describe('display primitives', () => {
  async function render(): Promise<{
    host: HostComponent;
    element: HTMLElement;
    detect: () => Promise<void>;
  }> {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    return {
      host: fixture.componentInstance,
      element: fixture.nativeElement as HTMLElement,
      detect: () => fixture.whenStable(),
    };
  }

  it('renders button variants, clicks and the disabled state', async () => {
    const { host, element, detect } = await render();
    const [button, fallback] = [...element.querySelectorAll<HTMLButtonElement>('button[pvButton]')];
    expect(button?.className).toContain('pv-button--filled');
    expect(fallback?.className).toContain('pv-button--filled');
    button?.click();
    expect(host.clicks()).toBe(1);
    host.variant.set('outlined');
    host.disabled.set(true);
    await detect();
    expect(button?.className).toContain('pv-button--outlined');
    expect(button?.disabled).toBe(true);
    button?.click();
    expect(host.clicks()).toBe(1);
  });

  it('keeps native buttons so the keyboard activates them', async () => {
    const { element } = await render();
    for (const button of element.querySelectorAll('[pvButton], [pvChip]')) {
      expect(button.tagName).toBe('BUTTON');
    }
    expect(element.querySelector('pv-list-row button.list-row__main')).not.toBeNull();
  });

  it('toggles a filter chip with pressed state, check icon and count', async () => {
    const { host, element, detect } = await render();
    const chip = element.querySelector<HTMLButtonElement>('button[pvChip]');
    expect(chip?.getAttribute('aria-pressed')).toBe('false');
    expect(chip?.getAttribute('type')).toBe('button');
    expect(chip?.querySelector('pv-icon')).toBeNull();
    expect(chip?.querySelector('.chip__count')?.textContent).toBe('3');
    chip?.click();
    await detect();
    expect(host.selected()).toBe(true);
    expect(chip?.getAttribute('aria-pressed')).toBe('true');
    expect(chip?.className).toContain('pv-chip--selected');
    expect(chip?.querySelector('pv-icon')).not.toBeNull();
    host.count.set(null);
    await detect();
    expect(chip?.querySelector('.chip__count')).toBeNull();
  });

  it.each([
    ['expired', null, 'Expired', 'warn'],
    ['overdue', '2 days ago', 'Overdue by 2 days', 'hist'],
    ['overdue', 'yesterday', 'Overdue by 1 day', 'hist'],
    ['overdue', 'in 2 days', 'Overdue · in 2 days', 'hist'],
    ['dueSoon', 'today', 'Due today', 'clock'],
    ['dueSoon', 'tomorrow', 'Due tomorrow', 'clock'],
    ['dueSoon', 'in 3 days', 'Due soon · in 3 days', 'clock'],
    ['expired', '2 days ago', 'Expired · 2 days ago', 'warn'],
    ['belowMin', '2 of 6', 'Below min. stock · 2 of 6', 'low'],
  ] as const)('shows %s as icon, word and colour', async (status, detail, text, icon) => {
    const { host, element, detect } = await render();
    host.status.set(status);
    host.detail.set(detail);
    await detect();
    const chip = element.querySelector('pv-status-chip');
    expect(chip?.textContent.trim()).toBe(text);
    expect(chip?.className).toMatch(/status-chip--[a-z-]+/);
    expect(chip?.querySelector('path')?.getAttribute('d')).toBe(ICONS[icon]);
    expect(chip?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders a list row with leading, status and trailing slots and emits activate', async () => {
    const { host, element, detect } = await render();
    const row = element.querySelector('pv-list-row');
    expect(row?.querySelector('.list-row__title')?.textContent).toBe('Greek yoghurt');
    expect(row?.querySelector('.list-row__supporting')?.textContent).toBe('2 Pots · Fridge');
    expect(row?.querySelector('.list-row__main pv-icon')).not.toBeNull();
    expect(row?.querySelector('.list-row__main pv-status-chip')).not.toBeNull();
    expect(row?.querySelector('.list-row__trailing button')?.textContent.trim()).toBe('Consume 1');
    row?.querySelector<HTMLButtonElement>('.list-row__main')?.click();
    expect(host.opened()).toBe(true);
    host.supporting.set(null);
    await detect();
    expect(row?.querySelector('.list-row__supporting')).toBeNull();
  });

  it('renders an empty state with an optional icon and actions', async () => {
    const { host, element, detect } = await render();
    const empty = element.querySelector('pv-empty-state');
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.textContent).toContain('No products match these filters.');
    expect(empty?.querySelector('pv-icon')).not.toBeNull();
    host.emptyIcon.set(null);
    await detect();
    expect(empty?.querySelector('pv-icon')).toBeNull();
  });

  it('sizes icons', async () => {
    const { element } = await render();
    expect(element.querySelector('pv-status-chip pv-icon')?.className).toContain('pv-icon--small');
    expect(element.querySelector('pv-empty-state pv-icon')?.className).toContain('pv-icon--large');
  });

  it('has no serious accessibility violations', async () => {
    const { element } = await render();
    await expectNoSeriousA11yViolations(element);
  });
});
