import { PageActions } from '../../core/navigation/page-actions.service';
import { ActivatedRoute, Router } from '@angular/router';
import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  viewChild,
  DestroyRef,
  effect,
  type TemplateRef,
} from '@angular/core';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { OverlayService } from '../../ui/overlay/overlay.service';
import {
  extra,
  categories,
  MasterDataStore,
  type Category,
  type DataRow,
} from './master-data.store';
import { MasterEditor, type EditorData } from './master-editor';

@Component({
  selector: 'pv-master-data',
  providers: [MasterDataStore],
  imports: [ButtonComponent, IconComponent],
  templateUrl: './master-data.page.html',
  styleUrl: './master-data.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MasterDataPage {
  protected readonly store = inject(MasterDataStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  protected readonly categories = categories;
  protected readonly extra = extra;
  protected readonly index = signal(this.android);
  protected readonly current = computed(
    () => categories.find((c) => c.key === this.store.selected()) ?? categories[0],
  );
  private readonly forms = inject(ProductFormDialogs);
  private readonly create = inject(CreateInPlace);
  private readonly adapters = inject(CreateAdapters);
  private readonly overlays = inject(OverlayService);
  private readonly router = inject(Router);

  private readonly header = viewChild.required<TemplateRef<unknown>>('webHeader');
  constructor() {
    const actions = inject(PageActions);
    const destroy = inject(DestroyRef);
    if (!this.android)
      effect(() => {
        actions.showHeader(this.header(), destroy);
      });
    const key = inject(ActivatedRoute).snapshot.paramMap.get('category');
    const category = categories.find((c) => c.key === key);
    if (category) {
      this.store.selected.set(category.key);
      this.index.set(false);
    }
    void this.store.loadExtra();
    void this.store.load();
  }
  protected select(key: Category): void {
    if (this.android) {
      void this.router.navigate(['/master-data', key]);
      return;
    }
    this.store.selected.set(key);
    this.index.set(false);
  }
  protected async open(event: Event, row?: DataRow): Promise<void> {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const { key, noun } = this.current();
    if (key === 'product') {
      const saved = row ? await this.forms.edit(row.id, trigger) : await this.forms.create(trigger);
      if (saved) await this.store.load();
    } else if (!row && key !== 'conversion' && !extra(key)) {
      const added = await this.create.create(
        { ...this.adapters.for(key), description: '' },
        trigger,
      );
      if (added) await this.store.load();
    } else {
      const title = (row ? 'Edit ' : 'Add ') + noun;
      const saved = await this.overlays.open<boolean, EditorData>(MasterEditor, {
        kind: 'dialog',
        label: title,
        trigger,
        ...(this.android ? {} : { dialogLayout: 'compact' as const }),
        data: { key, title, row, store: this.store },
      }).closed;
      if (saved) {
        if (extra(key)) await this.store.loadExtra();
        else await this.store.load();
      }
    }
  }
}
