import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { OVERLAY_HANDLE, OVERLAY_DATA } from '../../ui/overlay/overlay-ref';
import { ButtonComponent } from '../../ui/button/button.component';
import type { MealPlanStore } from '../../core/recipes/meal-plan.store';
import { fulfillmentLabel } from './fulfillment';

@Component({
  selector: 'pv-meal-dialog',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>{{ data.label }}</h2>
    @if (choices().length) {
      <div class="sections">
        @for (s of choices(); track s.id) {
          <button
            type="button"
            [attr.aria-pressed]="section() === s.id"
            (click)="section.set(s.id)"
          >
            {{ s.name || 'Unsectioned' }}
          </button>
        }
      </div>
    }
    @for (r of store.list(); track r.id) {
      <button type="button" class="pick" [disabled]="store.busy()" (click)="save(r.id)">
        {{ r.name }}
        @if (store.statuses().get(r.id); as status) {
          <small
            [class.listed]="!status.need_fulfilled && status.need_fulfilled_with_shopping_list"
            [class.ready]="status.need_fulfilled"
            >{{ status.need_fulfilled ? '✓' : '⚠' }} {{ label(status) }}</small
          >
        }
      </button>
    }
    <div class="choices">
      <button type="button" pvButton="text" (click)="mode.set('product')">Product</button
      ><button type="button" pvButton="text" (click)="mode.set('note')">Note</button>
    </div>
    @if (mode() === 'note') {
      <form (submit)="$event.preventDefault(); save(null, null, note.value.trim())">
        <input #note required aria-label="Note" placeholder="Note" /><button
          pvButton
          type="submit"
          [disabled]="store.busy()"
        >
          Add
        </button>
      </form>
    } @else if (mode() === 'product') {
      <form (submit)="$event.preventDefault(); save(null, product.value, '', amount.valueAsNumber)">
        <select #product required aria-label="Product">
          @for (p of store.products(); track p.id) {
            <option [value]="p.id">{{ p.name }}</option>
          }</select
        ><input
          #amount
          type="number"
          step="any"
          min="0.001"
          value="1"
          required
          aria-label="Amount"
        /><button pvButton type="submit" [disabled]="store.busy()">Add</button>
      </form>
    }
    @if (failed()) {
      <p role="alert">Could not confirm the addition. Check the plan before retrying.</p>
    }
  `,
  styleUrl: './meal-dialog.scss',
})
export class MealDialog {
  protected readonly data = inject<{
    label: string;
    day: string;
    store: MealPlanStore;
    sectionId?: number;
  }>(OVERLAY_DATA);
  protected readonly store = this.data.store;
  protected readonly label = fulfillmentLabel;
  private readonly handle = inject(OVERLAY_HANDLE);

  protected choices(): { id: number; name: string | null }[] {
    return this.store.sections().filter((row) => row.name);
  }
  protected readonly section = signal(
    this.data.sectionId ??
      this.choices().find((s) => s.name?.toLowerCase() === 'dinner')?.id ??
      this.choices()[0]?.id ??
      -1,
  );
  protected readonly mode = signal('');
  protected readonly failed = signal(false);
  protected async save(
    recipeId: number | null,
    productId: string | null = null,
    note = '',
    amount = 1,
  ): Promise<void> {
    const saved = await this.store.add(
      this.data.day,
      this.section(),
      recipeId,
      productId,
      note,
      amount,
    );
    if (saved) this.handle.close();
    else this.failed.set(true);
  }
}
