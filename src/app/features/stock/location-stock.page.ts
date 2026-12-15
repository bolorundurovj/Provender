import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { StockStore } from '../../core/stock/stock.store';
import { StockOverviewPage } from './stock-overview.page';

@Component({
  selector: 'pv-location-stock-page',
  imports: [StockOverviewPage],
  templateUrl: './location-stock.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationStockPage {
  private readonly route = inject(ActivatedRoute);
  private readonly stock = inject(StockStore);
  private epoch = 0;
  protected readonly ready = signal(false);
  private readonly locationId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('locationId')))),
    { initialValue: Number(this.route.snapshot.paramMap.get('locationId')) },
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.epoch++;
    });
    effect(() => {
      void this.select(this.locationId());
    });
  }

  private async select(locationId: number): Promise<void> {
    const epoch = ++this.epoch;
    if (!Number.isSafeInteger(locationId) || locationId <= 0) {
      this.ready.set(false);
      return;
    }
    this.ready.set(false);
    await this.stock.refresh();
    const ids = await this.stock.productsAt(locationId);
    if (epoch !== this.epoch) return;
    this.stock.filters.set({
      text: '',
      status: null,
      locationId,
      ...(ids ? { productIdsAtLocation: ids } : {}),
    });
    this.ready.set(true);
  }
}
