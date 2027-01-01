import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { products, stores, type ProductRecord } from '../../api/grocy/master-data';
import { listObjects } from '../../api/grocy/objects';
import type { ExternalProduct } from '../../api/grocy/stock.models';
import { BarcodeLookupService } from '../../core/lookup/barcode-lookup.service';
import { IMPORT_PICTURE, type ProductPicture } from '../../platform/product-picture';

@Injectable()
export class ScanCatalog {
  private readonly api = inject(Api);
  private readonly barcodeLookup = inject(BarcodeLookupService);
  private readonly download = inject(IMPORT_PICTURE);
  readonly picture = signal<ProductPicture | null>(null);
  readonly shops = signal(new Map<number, string>());
  readonly choices = signal<readonly ProductRecord[]>([]);
  readonly source = signal<string | null>(null);
  readonly origin = signal<'grocy' | 'fallback' | null>(null);
  readonly matchNote = signal<string | null>(null);
  readonly status = signal('');
  readonly loading = signal(false);
  private generation = 0;
  private controller: AbortController | null = null;
  readonly match = signal<ExternalProduct | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
  }

  async load(): Promise<void> {
    const result = await this.api.request(listObjects(stores));
    if (result.ok) this.shops.set(new Map(result.value.map((s) => [s.id, s.name])));
  }

  addShop(id: number, name: string): void {
    this.shops.update((shops) => new Map(shops).set(id, name));
  }

  clear(): void {
    this.generation++;
    this.controller?.abort();
    this.controller = null;
    this.loading.set(false);
    this.status.set('');
    this.match.set(null);
    this.source.set(null);
    this.origin.set(null);
    this.matchNote.set(null);
    this.picture.set(null);
  }

  async lookup(code: string): Promise<void> {
    const generation = ++this.generation;
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.loading.set(true);
    this.status.set('Checking Grocy…');
    this.match.set(null);
    this.source.set(null);
    this.origin.set(null);
    this.matchNote.set(null);
    this.picture.set(null);
    try {
      const outcome = await this.barcodeLookup.lookup(code, {
        signal: controller.signal,
        onProgress: (provider) => {
          if (generation === this.generation) {
            this.status.set(`Checking ${provider}…`);
          }
        },
      });
      if (generation !== this.generation) return;
      this.source.set(outcome.source);
      this.origin.set(outcome.origin);
      this.matchNote.set(outcome.note);
      if (outcome.match?.barcode === code) this.match.set(outcome.match);
      const url = this.match()?.imageUrl;
      if (url) {
        const image = await this.download(url);
        if (generation !== this.generation) return;
        this.picture.set(image);
      }
    } finally {
      if (generation === this.generation) {
        this.loading.set(false);
        this.status.set('');
      }
    }
  }

  async select(): Promise<void> {
    const result = await this.api.request(listObjects(products));
    if (result.ok) this.choices.set(result.value.filter((p) => p.active));
  }
}
