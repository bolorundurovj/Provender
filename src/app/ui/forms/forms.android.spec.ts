import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { UI_PLATFORM } from '../../platform/platform';
import { SelectFieldComponent } from './select-field.component';
import { SwitchComponent } from './switch.component';
import { TextFieldComponent } from './text-field.component';

@Component({
  imports: [ReactiveFormsModule, SelectFieldComponent, SwitchComponent, TextFieldComponent],
  template: `
    <pv-text-field label="Server URL" [hint]="hint()" [error]="error()" [formControl]="url" />
    <pv-select-field
      label="Location"
      placeholder="Choose a location"
      [options]="locations"
      [formControl]="location"
    />
    <pv-switch label="Spoiled" supporting="Records the amount as wasted" [formControl]="spoiled" />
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
  ];
  readonly location = new FormControl<number | null>(null);
  readonly spoiled = new FormControl(false, { nonNullable: true });
}

describe('form primitives on Android (Material)', () => {
  let host: HostComponent;
  let element: HTMLElement;
  let loader: ReturnType<typeof TestbedHarnessEnvironment.loader>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [{ provide: UI_PLATFORM, useValue: 'android' }] });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    host = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    loader = TestbedHarnessEnvironment.loader(fixture);
  });

  it('uses an outlined Material form field for text with hint and error', async () => {
    expect(element.querySelector('pv-text-field mat-form-field')).not.toBeNull();
    const input = await loader.getHarness(MatInputHarness);
    await input.setValue('https://grocy.home');
    expect(host.url.value).toBe('https://grocy.home');
    await input.blur();
    expect(host.url.touched).toBe(true);
    expect(element.querySelector('pv-text-field mat-hint')?.textContent).toBe(
      'Include http or https',
    );
    host.error.set('Enter a valid URL');
    TestBed.tick();
    expect(element.querySelector('pv-text-field .field__error')?.textContent).toBe(
      'Enter a valid URL',
    );
    host.url.disable();
    TestBed.tick();
    expect(await input.isDisabled()).toBe(true);
  });

  it('uses a Material select for options', async () => {
    const select = await loader.getHarness(MatSelectHarness);
    await select.open();
    await select.clickOptions({ text: 'Freezer' });
    expect(host.location.value).toBe(3);
    expect(await select.getValueText()).toBe('Freezer');
    host.location.setValue(2);
    TestBed.tick();
    expect(await select.getValueText()).toBe('Fridge');
  });

  it('uses a Material slide toggle for the switch', async () => {
    const toggle = await loader.getHarness(MatSlideToggleHarness);
    expect(await toggle.getLabelText()).toContain('Records the amount as wasted');
    await toggle.toggle();
    expect(host.spoiled.value).toBe(true);
    expect(host.spoiled.touched).toBe(true);
    host.spoiled.disable();
    TestBed.tick();
    expect(await toggle.isDisabled()).toBe(true);
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(element);
  });
});
