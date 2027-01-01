import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { type ProductResult, ProductSearch } from '../../core/search/product-search';
import { type RecipeResult, RecipeSearch } from '../../core/search/recipe-search';
import { ShoppingListActions } from '../../core/shopping/shopping-list-actions';
import { formatAmount } from '../../core/stock/format';
import { QuickActions } from '../../core/stock/quick-actions';
import { StockStore } from '../../core/stock/stock.store';
import { ButtonComponent } from '../button/button.component';
import { ChipComponent } from '../chip/chip.component';
import { IconComponent } from '../icon/icon.component';
import { type IconName } from '../icon/icons';
import { ProductFormDialogs } from '../product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../transaction/transaction-dialogs.service';

interface SearchAction {
  readonly label: string;
  readonly icon: IconName;
  readonly run: () => void;
}

const STATUS_LABELS: Readonly<Record<string, string>> = {
  expired: 'Expired',
  overdue: 'Overdue',
  dueSoon: 'Due soon',
  belowMin: 'Below min. stock',
};

function capitalised(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function trigger(event: Event): HTMLElement | null {
  return event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
}

// Android board a-search / a-search-none and web board w-palette: find a product and act on it
// from the result (R-NAV-5, P2, W3). Arrow keys move between the results and actions.
@Component({
  selector: 'pv-search-panel',
  imports: [ButtonComponent, ChipComponent, IconComponent],
  templateUrl: './search-panel.component.html',
  styleUrl: './search-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.search--palette]': 'palette()', '(keydown)': 'onKeydown($event)' },
})
export class SearchPanelComponent {
  readonly palette = input(false);
  // Emitted after a result or action took the user elsewhere, so a palette can close.
  readonly done = output();

  private readonly search = inject(ProductSearch);
  private readonly recipeSearch = inject(RecipeSearch);
  private readonly store = inject(StockStore);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly productForms = inject(ProductFormDialogs);
  private readonly dialogs = inject(TransactionDialogs);
  protected readonly quick = inject(QuickActions);
  protected readonly list = inject(ShoppingListActions);
  protected readonly statusLabels = STATUS_LABELS;

  protected readonly query = signal('');
  protected readonly text = computed(() => this.query().trim());
  protected readonly results = computed(() => this.search.results(this.query()));
  protected readonly recipes = computed(() => this.recipeSearch.results(this.query()));
  protected readonly noResults = computed(() => this.text() !== '' && this.results().length === 0);
  protected readonly actions = computed<readonly SearchAction[]>(() => {
    const text = this.text();
    const forQuery: SearchAction[] =
      text === '' || this.noResults()
        ? []
        : [
            { label: `Create product “${text}”`, icon: 'plus', run: () => void this.create() },
            {
              label: `Add “${text}” to the shopping list as a note`,
              icon: 'cart',
              run: () => void this.addNote(),
            },
          ];
    return [
      ...forQuery,
      { label: 'Scan a barcode', icon: 'scan', run: () => void this.go('/scan') },
      { label: 'Open the stock journal', icon: 'journal', run: () => void this.go('/journal') },
    ];
  });

  constructor() {
    void this.search.load();
    void this.recipeSearch.load();
  }

  protected setQuery(event: Event): void {
    if (event.target instanceof HTMLInputElement) {
      this.query.set(event.target.value);
    }
  }

  // Navigates before closing: a palette closes through history, which would undo a later
  // navigation.
  protected async open(result: ProductResult): Promise<void> {
    await this.router.navigate(['/stock', result.productId]);
    this.done.emit();
  }

  protected async openRecipe(recipe: RecipeResult): Promise<void> {
    await this.router.navigate(['/recipes', recipe.recipeId]);
    this.done.emit();
  }

  protected purchase(result: ProductResult, event: Event): void {
    void this.dialogs.purchase(result.productId, trigger(event));
  }

  protected addToList(result: ProductResult): void {
    const record = result.item?.product;
    const unit = record ? this.store.units().get(record.quantityUnitStockId) : undefined;
    void this.list.addWithUndo({
      productId: result.productId,
      amount: 1,
      label: `${formatAmount(1, unit)} of ${result.name}`,
    });
  }

  protected async create(): Promise<void> {
    const name = capitalised(this.text());
    this.done.emit();
    await this.productForms.create(null, { name });
  }

  protected async addNote(): Promise<void> {
    const note = this.text();
    this.done.emit();
    await this.list.addNoteWithUndo(note);
  }

  private async go(path: string): Promise<void> {
    await this.router.navigate([path]);
    this.done.emit();
  }

  // Up and Down move focus through the search field and the result and action buttons.
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops = [
      ...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-stop]:not([disabled])'),
    ];
    const at = stops.findIndex((stop) => stop === document.activeElement);
    const next =
      event.key === 'ArrowDown' ? Math.min(at + 1, stops.length - 1) : Math.max(at - 1, 0);
    event.preventDefault();
    stops[next]?.focus();
  }
}
