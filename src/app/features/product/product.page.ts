import { ProductActions } from '../../core/stock/product-actions';
import { ProductActionsSheet } from '../../ui/product-actions/product-actions-sheet';
import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type TemplateRef,
  computed,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { type ApiError } from '../../api/core/api-error';
import { type ProductDetails, type StockEntry } from '../../api/grocy/stock.models';
import { CLOCK, localIsoDate } from '../../core/clock/clock';
import { ShoppingListActions, errorReason } from '../../core/shopping/shopping-list-actions';
import { formatAmount, formatMoney } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import { statusDetail } from '../../core/stock/stock-selectors';
import { PageActions } from '../../core/navigation/page-actions.service';
import { UI_PLATFORM } from '../../platform/platform';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { ButtonComponent } from '../../ui/button/button.component';
import { ChipComponent } from '../../ui/chip/chip.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { StatusChipComponent } from '../../ui/status-chip/status-chip.component';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import {
  type ViewContext,
  barcodeNote,
  entryViews,
  openedText,
  productFacts,
} from './product-view';
import { ProductStore } from './product.store';

@Component({
  selector: 'pv-product-page',
  imports: [
    ProductPictureComponent,
    ButtonComponent,
    ChipComponent,
    IconComponent,
    RouterLink,
    StatusChipComponent,
  ],
  templateUrl: './product.page.html',
  styleUrl: './product.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ProductStore],
})
export class ProductPage {
  protected readonly store = inject(ProductStore);
  protected readonly actions = inject(QuickActions);
  protected readonly list = inject(ShoppingListActions);
  private readonly dialogs = inject(TransactionDialogs);
  private readonly productForms = inject(ProductFormDialogs);
  private readonly sheet = inject(ProductActionsSheet);
  private readonly productActions = inject(ProductActions);
  protected moreActions(event: Event): void {
    const item = this.item();
    if (item)
      this.sheet.open(
        this.productActions.model(item),
        event.currentTarget instanceof HTMLElement ? event.currentTarget : null,
      );
  }
  private readonly headActions = viewChild.required<TemplateRef<unknown>>('headActions');
  private readonly webHeader = viewChild.required<TemplateRef<unknown>>('webHeader');
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly now = inject(CLOCK);
  private readonly productId = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => Number(params.get('productId')))),
    { initialValue: Number.NaN },
  );

  private readonly context = computed<ViewContext>(() => {
    const stock = this.store.stock;
    const now = this.now();
    return {
      units: stock.units(),
      locations: stock.locations(),
      groups: stock.productGroups(),
      stores: this.store.stores(),
      money: (value) => formatMoney(value, stock.currency()),
      now,
      today: localIsoDate(now),
      dueSoonDays: stock.dueSoonDays(),
    };
  });

  protected readonly chip = computed(() => {
    const row = this.store.row();
    return row && row.status !== 'ok'
      ? { status: row.status, detail: statusDetail(row, this.context().today) }
      : null;
  });

  protected readonly entries = computed(() => {
    const details = this.store.details();
    return details ? entryViews(this.store.entries(), details, this.context()) : [];
  });

  protected readonly facts = computed(() => {
    const details = this.store.details();
    return details ? productFacts(details, this.context()) : [];
  });

  protected readonly barcodes = computed(() => {
    const details = this.store.details();
    return details
      ? this.store.barcodes().map((barcode) => ({
          code: barcode.barcode,
          note: barcodeNote(barcode, this.context(), details),
        }))
      : [];
  });

  protected readonly item = computed(() => this.store.row()?.item ?? null);

  constructor() {
    effect(() => {
      const id = this.productId();
      if (Number.isInteger(id) && id > 0) {
        void this.store.load(id);
      }
    });
    const pageActions = inject(PageActions);
    const destroyRef = inject(DestroyRef);
    effect(() => {
      pageActions.show(this.headActions(), destroyRef);
      if (!this.android) pageActions.showHeader(this.webHeader(), destroyRef);
    });
  }

  protected async editProduct(event: Event): Promise<void> {
    const id = this.store.productId();
    if (id !== null && (await this.productForms.edit(id, this.trigger(event)))) {
      await this.store.load(id);
    }
  }

  protected amount(details: ProductDetails): string {
    return formatAmount(details.stockAmount, details.quantityUnitStock);
  }

  protected opened(details: ProductDetails): string {
    return openedText(details, this.context());
  }

  protected consumeText(details: ProductDetails): string {
    return `Consume ${formatAmount(details.product.quickConsumeAmount, details.quantityUnitStock)}`;
  }

  protected canConsume(): boolean {
    const item = this.item();
    return item !== null && this.actions.consumeAvailability(item).enabled;
  }

  protected canOpen(): boolean {
    const item = this.item();
    return item !== null && this.actions.openAvailability(item).enabled;
  }

  protected consumeOne(): void {
    const item = this.item();
    if (item) {
      void this.actions.consumeOne(item);
    }
  }

  protected openOne(event: Event): void {
    const id = this.store.productId();
    if (id !== null) {
      void this.dialogs.open(id, this.trigger(event));
    }
  }

  protected consume(event: Event): void {
    const id = this.store.productId();
    if (id !== null) {
      void this.dialogs.consume(id, this.trigger(event));
    }
  }

  protected transfer(event: Event): void {
    const id = this.store.productId();
    if (id !== null) {
      void this.dialogs.transfer(id, this.trigger(event));
    }
  }

  protected inventory(event: Event): void {
    const id = this.store.productId();
    if (id !== null) {
      void this.dialogs.inventory(id, this.trigger(event));
    }
  }

  private trigger(event: Event): HTMLElement | null {
    return event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  }

  protected consumeEntry(entry: StockEntry): void {
    const item = this.item();
    if (item) {
      void this.actions.consumeEntry(item, entry);
    }
  }

  protected addToList(details: ProductDetails): void {
    void this.list.addWithUndo({
      productId: details.product.id,
      amount: 1,
      label: `${formatAmount(1, details.quantityUnitStock)} of ${details.product.name}`,
    });
  }

  protected purchase(event: Event): void {
    const id = this.store.productId();
    if (id !== null) {
      void this.dialogs.purchase(id, this.trigger(event));
    }
  }

  protected retry(): void {
    const id = this.productId();
    void this.store.load(id);
  }

  protected errorText(error: ApiError): string {
    return error.kind === 'NotFound'
      ? 'This product does not exist in Grocy.'
      : `This product could not be loaded: ${errorReason(error)}`;
  }
}
