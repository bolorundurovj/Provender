import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { SegmentedComponent } from './segmented.component';
import { SelectFieldComponent } from './select-field.component';
import { StepperComponent } from './stepper.component';
import { SwitchComponent } from './switch.component';
import { TextFieldComponent } from './text-field.component';

type Theme = 'light' | 'dark' | 'system';

@Component({
  imports: [
    ReactiveFormsModule,
    SegmentedComponent,
    SelectFieldComponent,
    StepperComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  template: `
    <pv-text-field
      label="Server URL"
      type="url"
      [hint]="hint()"
      [error]="error()"
      placeholder="https://grocy.example"
      [formControl]="url"
    />
    <pv-select-field
      label="Location"
      placeholder="Choose a location"
      [options]="locations"
      [formControl]="location"
    />
    <pv-stepper label="amount" unit="Pots" [min]="0" [max]="3" [step]="1" [formControl]="amount" />
    <pv-stepper label="price" [step]="0.1" [formControl]="price" />
    <pv-switch label="Spoiled" supporting="Records the amount as wasted" [formControl]="spoiled" />
    <pv-segmented label="Theme" [options]="themes" [formControl]="theme" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly hint = signal<string | null>('Include http or https');
  readonly error = signal<string | null>(null);
  readonly url = new FormControl('', { nonNullable: true });
  readonly locations = [
    { value: 2, label: 'Fridge' },
    { value: 3, label: 'Freezer' },
  ] as const;
  readonly location = new FormControl<number | null>(null);
  readonly amount = new FormControl(1, { nonNullable: true });
  readonly price = new FormControl(0.2, { nonNullable: true });
  readonly spoiled = new FormControl(false, { nonNullable: true });
  readonly themes = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
  ] as const satisfies readonly { value: Theme; label: string }[];
  readonly theme = new FormControl<Theme | null>(null);
}

describe('form primitives', () => {
  let host: HostComponent;
  let element: HTMLElement;
  let detect: () => Promise<void>;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    host = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    detect = () => fixture.whenStable();
  });

  const query = <T extends Element>(selector: string, type: abstract new () => T): T => {
    const found = element.querySelector(selector);
    if (!(found instanceof type)) throw new Error(`Missing ${selector}`);
    return found;
  };

  describe('text field', () => {
    it('labels the input, writes and reads values and marks touched', async () => {
      const input = query('pv-text-field input', HTMLInputElement);
      const label = query('pv-text-field label', HTMLLabelElement);
      expect(label.htmlFor).toBe(input.id);
      expect(input.type).toBe('url');
      expect(input.placeholder).toBe('https://grocy.example');
      host.url.setValue('http://grocy.lan');
      await detect();
      expect(input.value).toBe('http://grocy.lan');
      input.value = 'https://grocy.home';
      input.dispatchEvent(new Event('input'));
      expect(host.url.value).toBe('https://grocy.home');
      input.dispatchEvent(new Event('blur'));
      expect(host.url.touched).toBe(true);
      host.url.reset();
      await detect();
      expect(input.value).toBe('');
    });

    it('describes the input by its hint, then by its error', async () => {
      const input = query('pv-text-field input', HTMLInputElement);
      expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-hint`);
      expect(input.getAttribute('aria-invalid')).toBeNull();
      host.error.set('Enter a valid URL');
      await detect();
      expect(input.getAttribute('aria-describedby')).toBe(`${input.id}-error`);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(query('pv-text-field .field__error', HTMLElement).textContent).toBe(
        'Enter a valid URL',
      );
      host.error.set(null);
      host.hint.set(null);
      await detect();
      expect(input.getAttribute('aria-describedby')).toBeNull();
    });

    it('disables the input through the form control', async () => {
      host.url.disable();
      await detect();
      expect(query('pv-text-field input', HTMLInputElement).disabled).toBe(true);
      expect(query('pv-text-field', HTMLElement).className).toContain('field--disabled');
    });
  });

  describe('select field', () => {
    it('shows the placeholder until a value is chosen and emits the option value', async () => {
      const select = query('pv-select-field select', HTMLSelectElement);
      expect(select.selectedOptions[0]?.textContent.trim()).toBe('Choose a location');
      select.value = '1';
      select.dispatchEvent(new Event('change'));
      expect(host.location.value).toBe(3);
      host.location.setValue(2);
      await detect();
      expect(select.selectedOptions[0]?.textContent.trim()).toBe('Fridge');
      select.dispatchEvent(new Event('blur'));
      expect(host.location.touched).toBe(true);
      host.location.disable();
      await detect();
      expect(select.disabled).toBe(true);
    });

    it('ignores a change to an unknown option', () => {
      const select = query('pv-select-field select', HTMLSelectElement);
      select.value = '';
      select.dispatchEvent(new Event('change'));
      expect(host.location.value).toBeNull();
    });
  });

  describe('stepper', () => {
    it('steps within min and max and labels both buttons', async () => {
      const [decrease, increase] = [
        ...element.querySelectorAll<HTMLButtonElement>('pv-stepper:first-of-type button'),
      ];
      expect(decrease?.getAttribute('aria-label')).toBe('Decrease amount');
      expect(increase?.getAttribute('aria-label')).toBe('Increase amount');
      expect(query('pv-stepper output', HTMLElement).textContent).toBe('1 Pots');
      increase?.click();
      increase?.click();
      await detect();
      expect(host.amount.value).toBe(3);
      expect(increase?.disabled).toBe(true);
      decrease?.click();
      decrease?.click();
      decrease?.click();
      await detect();
      expect(host.amount.value).toBe(0);
      expect(decrease?.disabled).toBe(true);
      expect(host.amount.touched).toBe(true);
    });

    it('rounds decimal steps and shows values without a unit', async () => {
      const steppers = element.querySelectorAll('pv-stepper');
      const increase = steppers[1]?.querySelectorAll('button')[1];
      increase?.click();
      await detect();
      expect(host.price.value).toBe(0.3);
      expect(steppers[1]?.querySelector('output')?.textContent).toBe('0.3');
    });

    it('disables both buttons when the control is disabled and resets to zero', async () => {
      host.amount.disable();
      host.amount.reset();
      await detect();
      const buttons = element.querySelectorAll<HTMLButtonElement>(
        'pv-stepper:first-of-type button',
      );
      expect([...buttons].every((button) => button.disabled)).toBe(true);
    });
  });

  describe('switch', () => {
    it('toggles aria-checked and the form value', async () => {
      const toggle = query('pv-switch button', HTMLButtonElement);
      expect(toggle.getAttribute('role')).toBe('switch');
      expect(toggle.getAttribute('aria-checked')).toBe('false');
      expect(toggle.textContent).toContain('Records the amount as wasted');
      toggle.click();
      await detect();
      expect(host.spoiled.value).toBe(true);
      expect(toggle.getAttribute('aria-checked')).toBe('true');
      host.spoiled.disable();
      await detect();
      expect(toggle.disabled).toBe(true);
    });
  });

  describe('segmented control', () => {
    it('selects by click and moves with arrow keys using a roving tab stop', async () => {
      const group = query('pv-segmented', HTMLElement);
      expect(group.getAttribute('role')).toBe('radiogroup');
      expect(group.getAttribute('aria-label')).toBe('Theme');
      const radios = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
      expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
      radios[1]?.click();
      await detect();
      expect(host.theme.value).toBe('dark');
      expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual([
        'false',
        'true',
        'false',
      ]);
      radios[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await detect();
      expect(host.theme.value).toBe('system');
      expect(document.activeElement).toBe(radios[2]);
      radios[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await detect();
      expect(host.theme.value).toBe('light');
      radios[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await detect();
      expect(host.theme.value).toBe('system');
      radios[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      expect(host.theme.value).toBe('system');
      host.theme.disable();
      await detect();
      expect(radios.every((radio) => radio.disabled)).toBe(true);
    });
  });

  it('has no serious accessibility violations', async () => {
    host.error.set('Enter a valid URL');
    host.theme.setValue('dark');
    await detect();
    await expectNoSeriousA11yViolations(element);
  });
});
