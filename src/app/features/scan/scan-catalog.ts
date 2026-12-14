import { IMPORT_PICTURE, type ProductPicture } from '../../platform/product-picture';
import { getSystemConfig, lookupPluginName } from '../../api/grocy/system';
import { Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { products, stores, type ProductRecord } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import { lookupExternalBarcode } from '../../api/grocy/stock';
import type { ExternalProduct } from '../../api/grocy/stock.models';

@Injectable()
export class ScanCatalog {
  private readonly api = inject(Api);
  private readonly download = inject(IMPORT_PICTURE);
  readonly picture = signal<ProductPicture | null>(null);
  readonly shops = signal(new Map<number, string>());
  readonly choices = signal<readonly ProductRecord[]>([]);
  readonly source = signal<string | null>(null);
  readonly loading = signal(false);
  private generation = 0;
  readonly match = signal<ExternalProduct | null>(null);
  async load(): Promise<void> {
    const result = await this.api.request(listObjects(stores));
    if (result.ok) this.shops.set(new Map(result.value.map((s) => [s.id, s.name])));
  }
  async lookup(code: string): Promise<void> {
    const generation = ++this.generation;
    this.loading.set(true);
    this.match.set(null);
    this.picture.set(null);
    const [result, config] = await Promise.all([
      this.api.request(lookupExternalBarcode(code)),
      this.api.request(getSystemConfig()),
    ]);
    if (generation !== this.generation) return;
    this.source.set(config.ok ? lookupPluginName(config.value.barcodeLookupPlugin) : null);
    if (result.ok && result.value?.barcode === code) this.match.set(result.value);
    const url = this.match()?.imageUrl;
    if (url) {
      const image = await this.download(url);
      if (generation !== this.generation) return;
      this.picture.set(image);
    }
    this.loading.set(false);
  }
  async select(): Promise<void> {
    const result = await this.api.request(listObjects(products));
    if (result.ok) this.choices.set(result.value.filter((p) => p.active));
  }
}
