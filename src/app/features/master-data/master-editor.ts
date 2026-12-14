import { extra } from './master-data.store';
import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonComponent } from '../../ui/button/button.component';
import { TextFieldComponent } from '../../ui/forms/text-field.component';
import { SwitchComponent } from '../../ui/forms/switch.component';
import { ConfirmService } from '../../ui/overlay/confirm.service';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { type MasterDataStore, type DataRow, type Category } from './master-data.store';

export interface EditorData {
  key: Exclude<Category, 'product'>;
  title: string;
  row: DataRow | undefined;
  store: MasterDataStore;
}
@Component({
  selector: 'pv-master-editor',
  imports: [FormsModule, ButtonComponent, TextFieldComponent, SwitchComponent],
  templateUrl: './master-editor.html',
  styleUrls: ['../../ui/create/create-dialog.component.scss', './master-editor.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MasterEditor {
  protected readonly data = inject<EditorData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<boolean>>(OVERLAY_HANDLE);
  private readonly confirm = inject(ConfirmService);
  protected readonly extra = extra;
  protected readonly original = this.data.row?.record;
  protected days = this.original?.charge_interval_days ?? null;
  protected entity = this.original?.entity ?? 'products';
  protected caption = this.original?.caption ?? '';
  protected name = this.original?.name ?? this.data.row?.label ?? '';
  protected plural = this.data.row?.plural ?? '';
  protected freezer = this.data.row?.freezer ?? false;
  protected from = this.data.row?.conversion?.fromUnitId ?? 0;
  protected to = this.data.row?.conversion?.toUnitId ?? 0;
  protected factor = this.data.row?.conversion?.factor ?? 1;
  protected product = this.data.row?.conversion?.productId ?? 0;
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected valid(): boolean {
    if (this.data.key === 'conversion')
      return (
        this.from > 0 &&
        this.to > 0 &&
        this.from !== this.to &&
        this.factor > 0 &&
        Number.isFinite(this.factor)
      );
    return this.name.trim() !== '' && (this.data.key !== 'unit' || this.plural.trim() !== '');
  }
  protected async save(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    const { store, key, row } = this.data;
    this.busy.set(true);
    if (key === 'conversion') {
      this.finish(
        await store.saveConversion(row?.id ?? null, {
          fromUnitId: this.from,
          toUnitId: this.to,
          factor: this.factor,
          ...(this.product ? { productId: this.product } : {}),
        }),
      );
    } else if (extra(key)) {
      this.finish(
        await store.saveRecord(key, row?.id, {
          name: this.name.trim(),
          ...(key === 'chores' && !row ? { period_type: 'manually' } : {}),
          ...(key === 'batteries' ? { charge_interval_days: this.days } : {}),
          ...(key === 'userfields'
            ? {
                caption: this.caption.trim() || this.name.trim(),
                ...(!row ? { type: 'text', entity: this.entity } : {}),
              }
            : {}),
        }),
      );
    } else if (row) {
      this.finish(
        await store.edit(key, row.id, {
          name: this.name.trim(),
          plural: this.plural.trim(),
          freezer: this.freezer,
        }),
      );
    }
  }
  protected async remove(): Promise<void> {
    const { row, store, key } = this.data;
    if (!row || this.busy() || row.references.length) return;
    if (
      await this.confirm.confirm({
        title: 'Delete ' + row.label + '?',
        body: 'This removes the record from Grocy. This cannot be undone.',
        confirmLabel: 'Delete',
      })
    ) {
      this.busy.set(true);
      this.finish(await store.remove(key, row));
    }
  }
  private finish(message: string | null): void {
    this.busy.set(false);
    this.error.set(message);
    if (message === null) this.handle.close(true);
  }
}
