import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { ConsumeOneComponent } from './consume-one.component';

@Component({
  imports: [ConsumeOneComponent],
  template: `<pv-consume-one
    productName="Greek yoghurt"
    [disabledReason]="reason()"
    [busy]="busy()"
    (consume)="taps.set(taps() + 1)"
  />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly reason = signal<string | null>(null);
  readonly busy = signal(false);
  readonly taps = signal(0);
}

describe('ConsumeOneComponent', () => {
  async function render(): Promise<{
    host: HostComponent;
    button: HTMLButtonElement;
    element: HTMLElement;
    detect: () => Promise<void>;
  }> {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector('button');
    if (!button) throw new Error('No button');
    return { host: fixture.componentInstance, button, element, detect: () => fixture.whenStable() };
  }

  it('names the product and emits a tap', async () => {
    const { host, button } = await render();
    expect(button.textContent.trim()).toBe('Consume 1');
    expect(button.getAttribute('aria-label')).toBe('Consume 1 of Greek yoghurt');
    button.click();
    expect(host.taps()).toBe(1);
  });

  it('is disabled with the reason announced', async () => {
    const { host, button, element, detect } = await render();
    host.reason.set('Not in stock');
    await detect();
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Not in stock');
    const reason = element.querySelector(`#${button.getAttribute('aria-describedby') ?? 'none'}`);
    expect(reason?.textContent).toBe('Not in stock');
    button.click();
    expect(host.taps()).toBe(0);
  });

  it('is disabled and busy while booking', async () => {
    const { host, button, detect } = await render();
    host.busy.set(true);
    await detect();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBeNull();
  });

  it('has no serious accessibility violations', async () => {
    const { element } = await render();
    await expectNoSeriousA11yViolations(element);
  });
});
