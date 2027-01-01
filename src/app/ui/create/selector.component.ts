import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../overlay/overlay-ref';
import { OverlayService } from '../overlay/overlay.service';
import { type CreateAdapter, type CreatedItem, type SelectorOption } from './create-adapter';
import { CreateDialogComponent, type CreateDialogData } from './create-dialog.component';

export interface SelectorData {
  readonly title: string;
  readonly placeholder: string;
  readonly options: readonly SelectorOption[];
  readonly selectedId: number | null;
  readonly adapter?: CreateAdapter;
}

export interface SelectorResult extends CreatedItem {
  readonly created: boolean;
}

@Component({
  selector: 'pv-selector',
  imports: [IconComponent],
  templateUrl: './selector.component.html',
  styleUrl: './selector.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SelectorComponent {
  protected readonly handle = inject<OverlayHandle<SelectorResult>>(OVERLAY_HANDLE);
  protected readonly data = inject<SelectorData>(OVERLAY_DATA);
  private readonly overlays = inject(OverlayService);
  protected readonly query = signal('');
  protected readonly creating = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly options = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    return this.data.options.filter((option) => option.label.toLocaleLowerCase().includes(query));
  });

  protected readonly createName = computed(() => {
    const name = this.query().trim();
    const exists = this.data.options.some(
      (option) => option.label.toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    return this.data.adapter && name !== '' && !exists ? name : null;
  });

  protected setQuery(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.query.set(event.target.value);
      this.error.set(null);
    }
  }

  protected pick(option: SelectorOption): void {
    this.handle.close({ id: option.id, name: option.label, created: false });
  }

  protected async createNew(): Promise<void> {
    const adapter = this.data.adapter;
    if (!adapter) return;
    const created = await this.overlays.open<CreatedItem, CreateDialogData>(CreateDialogComponent, {
      kind: 'dialog',
      label: adapter.title,
      data: { adapter },
    }).closed;
    if (created) this.handle.close({ ...created, created: true });
  }

  // Entities that only need a name are created straight from the search text, like the board's
  // product group picker; the others open the create dialog with the name filled in.
  protected async create(name: string): Promise<void> {
    const adapter = this.data.adapter;
    if (!adapter || this.creating()) {
      return;
    }
    if (adapter.plural || adapter.freezer) {
      const created = await this.overlays.open<CreatedItem, CreateDialogData>(
        CreateDialogComponent,
        { kind: 'dialog', label: adapter.title, data: { adapter, name } },
      ).closed;
      if (created) {
        this.handle.close({ ...created, created: true });
      }
      return;
    }
    this.creating.set(true);
    const result = await adapter.create({ name });
    this.creating.set(false);
    if (result.ok) {
      this.handle.close({ id: result.id, name: result.name, created: true });
    } else {
      this.error.set(result.message);
    }
  }
}
