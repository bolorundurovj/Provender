import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '../../ui/button/button.component';
import { ChipComponent } from '../../ui/chip/chip.component';
import { EmptyStateComponent } from '../../ui/empty-state/empty-state.component';
import { SegmentedComponent } from '../../ui/forms/segmented.component';
import { SelectFieldComponent } from '../../ui/forms/select-field.component';
import { StepperComponent } from '../../ui/forms/stepper.component';
import { SwitchComponent } from '../../ui/forms/switch.component';
import { TextFieldComponent } from '../../ui/forms/text-field.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ListRowComponent } from '../../ui/list-row/list-row.component';
import { StatusChipComponent } from '../../ui/status-chip/status-chip.component';

@Component({
  selector: 'pv-component-gallery',
  imports: [
    ReactiveFormsModule,
    ButtonComponent,
    ChipComponent,
    EmptyStateComponent,
    IconComponent,
    ListRowComponent,
    SegmentedComponent,
    SelectFieldComponent,
    StatusChipComponent,
    StepperComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  templateUrl: './component-gallery.page.html',
  styleUrl: './component-gallery.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComponentGalleryPage {
  protected readonly chips = signal({ expired: true, overdue: false });
  protected readonly url = new FormControl('http://grocy.lan', { nonNullable: true });
  protected readonly locations = [
    { value: 2, label: 'Fridge' },
    { value: 3, label: 'Freezer' },
  ];
  protected readonly location = new FormControl<number | null>(2);
  protected readonly amount = new FormControl(1, { nonNullable: true });
  protected readonly spoiled = new FormControl(false, { nonNullable: true });
  protected readonly views = [
    { value: 'list', label: 'List' },
    { value: 'groups', label: 'Groups' },
  ];
  protected readonly view = new FormControl<string | null>('list');

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    const platform = new URLSearchParams(inject(DOCUMENT).location.search).get('platform');
    if (platform === 'android' || platform === 'web') {
      root.dataset['platform'] = platform;
    }
  }

  protected toggle(chip: 'expired' | 'overdue'): void {
    this.chips.update((state) => ({ ...state, [chip]: !state[chip] }));
  }
}
