import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  type TemplateRef,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { PageActions } from '../../core/navigation/page-actions.service';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { LocationsStore } from './locations.store';

@Component({
  selector: 'pv-locations-page',
  providers: [LocationsStore],
  imports: [ButtonComponent, IconComponent],
  templateUrl: './locations.page.html',
  styleUrl: './locations.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationsPage {
  protected readonly store = inject(LocationsStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly router = inject(Router);
  private readonly create = inject(CreateInPlace);
  private readonly adapters = inject(CreateAdapters);
  private readonly actions = viewChild.required<TemplateRef<unknown>>('actions');
  constructor() {
    const page = inject(PageActions);
    const destroy = inject(DestroyRef);
    if (!this.android)
      effect(() => {
        page.show(this.actions(), destroy);
      });
    void this.store.load();
  }
  protected open(id: number, ids: ReadonlySet<number>): void {
    if (this.android) {
      void this.router.navigate(['/locations', id]);
      return;
    }
    this.store.select(id, ids);
    void this.router.navigateByUrl('/stock');
  }
  protected async add(event: Event): Promise<void> {
    const created = await this.create.create(
      this.adapters.for('location'),
      event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
    );
    if (created) await this.store.load();
  }
}
