import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api } from '../../api/core/api.service';
import { locations, productGroups } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { ButtonComponent } from '../../ui/button/button.component';
import { ChipComponent } from '../../ui/chip/chip.component';
import { type SelectorOption } from '../../ui/create/create-adapter';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { TextFieldComponent } from '../../ui/forms/text-field.component';
import { IconComponent } from '../../ui/icon/icon.component';

// Development page for the create-in-place pattern until the product form and the booking
// dialogs use it (W5: product group, W6: location).
@Component({
  selector: 'pv-create-gallery',
  imports: [ButtonComponent, ChipComponent, IconComponent, ReactiveFormsModule, TextFieldComponent],
  template: `<form class="gallery" [formGroup]="form">
    <pv-text-field label="Name" formControlName="name" />
    <div class="gallery__field">
      <span class="gallery__label" id="group-label">Product group</span>
      <button
        type="button"
        pvButton="outlined"
        aria-describedby="group-label"
        (click)="pickGroup($event)"
      >
        {{ groupName() }}
      </button>
    </div>
    <div class="gallery__field" role="group" aria-label="Default location">
      <span class="gallery__label">Default location</span>
      <div class="gallery__chips">
        @for (location of locationList(); track location.id) {
          <button
            type="button"
            pvChip
            [selected]="form.controls.locationId.value === location.id"
            (click)="form.controls.locationId.setValue(location.id)"
          >
            {{ location.label }}
          </button>
        }
        <button type="button" pvChip (click)="newLocation($event)">
          <pv-icon name="plus" size="small" />New location
        </button>
      </div>
    </div>
    <pv-text-field label="Note" formControlName="note" />
  </form>`,
  styleUrl: './create-gallery.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateGalleryPage {
  private readonly api = inject(Api);
  private readonly adapters = inject(CreateAdapters);
  private readonly createInPlace = inject(CreateInPlace);
  protected readonly groups = signal<readonly SelectorOption[]>([]);
  protected readonly locationList = signal<readonly SelectorOption[]>([]);
  protected readonly form = new FormGroup({
    name: new FormControl('Oat drink', { nonNullable: true }),
    groupId: new FormControl<number | null>(null),
    locationId: new FormControl<number | null>(null),
    note: new FormControl('Keep cold', { nonNullable: true }),
  });
  private readonly groupId = signal<number | null>(null);
  protected readonly groupName = computed(
    () => this.groups().find((group) => group.id === this.groupId())?.label ?? 'Choose a group',
  );

  constructor() {
    void this.load();
  }

  protected async pickGroup(event: Event): Promise<void> {
    const result = await this.createInPlace.select(
      {
        title: 'Product group',
        placeholder: 'Search or type a new group',
        options: this.groups(),
        selectedId: this.form.controls.groupId.value,
        adapter: this.adapters.for('group'),
      },
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
    if (result) {
      if (result.created) {
        this.groups.update((list) => [...list, { id: result.id, label: result.name }]);
      }
      this.form.controls.groupId.setValue(result.id);
      this.groupId.set(result.id);
    }
  }

  protected async newLocation(event: Event): Promise<void> {
    const created = await this.createInPlace.create(
      this.adapters.for('location'),
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
    if (created) {
      this.locationList.update((list) => [...list, { id: created.id, label: created.name }]);
      this.form.controls.locationId.setValue(created.id);
    }
  }

  private async load(): Promise<void> {
    const [groups, places] = await Promise.all([
      this.api.request(listObjects(productGroups)),
      this.api.request(listObjects(locations)),
    ]);
    if (groups.ok) {
      this.groups.set(groups.value.map((group) => ({ id: group.id, label: group.name })));
    }
    if (places.ok) {
      this.locationList.set(places.value.map((place) => ({ id: place.id, label: place.name })));
    }
  }
}
