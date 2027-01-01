import { ProductPictureComponent } from '../../ui/product-picture/product-picture.component';
import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  type TemplateRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CLOCK } from '../../core/clock/clock';
import {
  type BarcodeLookupMode,
  LookupProvidersStore,
} from '../../core/lookup/lookup-providers.store';
import { formatAmount, formatDueDate, formatMoney } from '../../core/stock/format';
import { StockStore } from '../../core/stock/stock.store';
import { NEVER_DUE_DATE } from '../../api/grocy/stock.models';
import { UI_PLATFORM } from '../../platform/platform';
import { PageActions } from '../../core/navigation/page-actions.service';
import {
  type CameraDevice,
  CAMERA_LIST,
  type Torch,
  WEB_CAMERA,
} from '../../platform/scanner/web-camera';
import { ScanPreferences } from '../../platform/scanner/scan-preferences';
import { ButtonComponent } from '../../ui/button/button.component';
import { CreateAdapters } from '../../core/master-data/create-adapters';
import { CreateInPlace } from '../../ui/create/create-in-place.service';
import { ChipComponent } from '../../ui/chip/chip.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { ProductFormDialogs } from '../../ui/product-form/product-form-dialogs.service';
import { TransactionDialogs } from '../../ui/transaction/transaction-dialogs.service';
import { ScanCatalog } from './scan-catalog';
import { modes, ScanSession } from './scan-session';

@Component({
  selector: 'pv-scan',
  imports: [ProductPictureComponent, RouterLink, ButtonComponent, ChipComponent, IconComponent],
  providers: [ScanSession, ScanCatalog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './scan.page.html',
  styleUrl: './scan.page.scss',
})
export class ScanPage implements AfterViewInit {
  protected readonly session = inject(ScanSession);
  protected readonly catalog = inject(ScanCatalog);
  protected readonly stock = inject(StockStore);
  protected readonly lookupProviders = inject(LookupProvidersStore);
  private readonly clock = inject(CLOCK);
  private readonly forms = inject(ProductFormDialogs);
  private readonly dialogs = inject(TransactionDialogs);
  private readonly camera = inject(WEB_CAMERA);
  private readonly cameraList = inject(CAMERA_LIST);
  private readonly preferences = inject(ScanPreferences);
  private readonly createInPlace = inject(CreateInPlace);
  private readonly adapters = inject(CreateAdapters);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('barcode');
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly appBar = viewChild.required<TemplateRef<unknown>>('appBar');
  private stop: (() => void) | undefined;
  protected readonly active = signal(false);
  protected readonly torch = signal<Torch | null>(null);
  protected readonly torchOn = signal(false);
  protected readonly unavailable = signal(false);
  protected readonly linking = signal(false);
  protected readonly cameras = signal<readonly CameraDevice[]>([]);
  protected readonly modes = modes;
  protected readonly never = NEVER_DUE_DATE;
  protected readonly hint = computed(() => modes.find((m) => m[0] === this.session.mode())?.[2]);
  protected readonly lookupSummary = computed(() => {
    if (this.lookupProviders.lookupMode() === 'grocy') {
      return 'Grocy server lookup plugin only';
    }
    const count = this.lookupProviders.enabledProviders().length;
    if (count === 0) return 'Grocy only (no fallback providers enabled)';
    return `Grocy first, then ${String(count)} fallback ${count === 1 ? 'provider' : 'providers'}`;
  });
  protected readonly cameraMessage = computed(() => {
    if (!this.unavailable()) return this.hint();
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      return 'Camera requires HTTPS or the Android app. Type a barcode below.';
    }
    return 'Camera unavailable. Tap to retry, or enter a barcode below.';
  });
  protected readonly amount = formatAmount;
  protected readonly price = formatMoney;
  protected readonly action = computed(() => {
    const p = this.session.pending();
    if (!p) return '';
    const mode = this.session.mode();
    if (mode === 'info') return 'Done';
    if (mode === 'inventory') return 'Enter the stock amount';
    return (
      {
        purchase: 'Purchase ',
        consume: 'Consume ',
        spoiled: 'Consume (spoiled) ',
        open: 'Mark as opened: ',
        list: 'Add to shopping list: ',
      }[mode] + formatAmount(p.amount, p.details.quantityUnitStock)
    );
  });
  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.stop?.());
    if (this.android) {
      const actions = inject(PageActions);
      effect(() => {
        actions.show(this.appBar(), destroyRef);
      });
    }
    void this.catalog.load();
    void this.refreshCameras();
  }
  ngAfterViewInit(): void {
    if (this.android) this.toggle();
    else this.focus();
  }
  protected focus(): void {
    if (!this.android) this.field().nativeElement.focus({ preventScroll: true });
  }
  protected due(value: string): string {
    return value === NEVER_DUE_DATE ? 'Never overdue' : formatDueDate(value, this.clock());
  }
  protected setPrice(text: string): void {
    const value = Number.parseFloat(text);
    this.session.setPrice(Number.isFinite(value) && value >= 0 ? value : null);
  }
  protected async pickStore(event: Event): Promise<void> {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const result = await this.createInPlace.select(
      {
        title: 'Store',
        placeholder: 'Search or type a new store',
        options: [...this.catalog.shops()].map(([id, label]) => ({ id, label })),
        selectedId: this.session.pending()?.storeId ?? null,
        adapter: this.adapters.for('store'),
      },
      trigger,
    );
    if (!result) return;
    if (result.created) this.catalog.addShop(result.id, result.name);
    this.session.setStore(result.id);
  }
  protected setLookupMode(mode: BarcodeLookupMode): void {
    if (this.lookupProviders.lookupMode() === mode) return;
    this.lookupProviders.setLookupMode(mode);
    const unknown = this.session.unknown();
    if (unknown) void this.catalog.lookup(unknown);
  }
  protected manual(): void {
    this.field().nativeElement.focus();
  }
  protected async switchTorch(): Promise<void> {
    const torch = this.torch();
    if (!torch) return;
    const on = !this.torchOn();
    try {
      await torch(on);
      this.torchOn.set(on);
    } catch {
      this.torch.set(null);
      this.torchOn.set(false);
    }
  }
  private stopCamera(): void {
    this.stop?.();
    this.torch.set(null);
    this.torchOn.set(false);
  }
  protected toggle(): void {
    if (this.active()) {
      this.stopCamera();
      this.active.set(false);
      return;
    }
    this.unavailable.set(false);
    this.active.set(true);
    this.startCamera();
  }
  protected selectCamera(deviceId: string): void {
    this.preferences.setCamera(deviceId);
    if (!this.active()) return;
    this.stopCamera();
    this.startCamera();
  }
  private async refreshCameras(): Promise<void> {
    const cameras = await this.cameraList();
    this.cameras.set(cameras);
    if (cameras.length && !cameras.some((c) => c.deviceId === this.preferences.camera()))
      this.preferences.setCamera('');
  }
  private startCamera(): void {
    this.stop = this.camera(
      this.video().nativeElement,
      (code) => {
        if (!this.session.unknown() && !this.session.reading() && !this.session.saving()) {
          this.preferences.feedback(this.android);
          void this.scan(code);
        }
      },
      () => {
        this.torch.set(null);
        this.torchOn.set(false);
        this.unavailable.set(true);
        this.active.set(false);
        this.focus();
      },
      {
        cameraId: this.preferences.camera(),
        opened: (torch) => {
          this.torch.set(torch);
          void this.refreshCameras();
        },
      },
    );
  }
  protected async scan(code: string): Promise<void> {
    this.linking.set(false);
    this.focus();
    await this.session.scan(code);
    const unknown = this.session.unknown();
    if (unknown) void this.catalog.lookup(unknown);
  }
  protected cancel(): void {
    this.catalog.clear();
    this.session.reset();
    this.focus();
  }
  private complete(): void {
    if (this.active() && !this.session.continuous()) this.toggle();
    this.cancel();
  }
  protected async confirm(): Promise<void> {
    const p = this.session.pending();
    if (!p) return;
    const mode = this.session.mode();
    if (mode === 'info') {
      this.cancel();
      return;
    }
    if (mode === 'inventory') {
      if (this.active()) this.toggle();
      if (await this.dialogs.inventory(p.details.product.id)) this.complete();
    } else if (await this.session.confirm()) this.complete();
  }
  protected async create(trigger: EventTarget | null, productId?: number): Promise<void> {
    if (!(trigger instanceof HTMLElement)) return;
    const code = this.session.unknown();
    const match = this.catalog.match();
    const matchNote = match?.barcode === code ? this.catalog.matchNote() : null;
    const saved = productId
      ? await this.forms.linkBarcode(productId, code, trigger, matchNote)
      : await this.forms.create(
          trigger,
          {
            barcodes: [code],
            ...(match?.barcode === code
              ? {
                  name: match.name,
                  locationId: match.locationId ?? 0,
                  unitId: match.quantityUnitStockId ?? 0,
                  purchaseUnitId: match.quantityUnitPurchaseId,
                }
              : {}),
          },
          this.catalog.picture(),
          matchNote ? { [code]: matchNote } : {},
        );
    if (!saved) return;
    if (saved.purchase)
      this.session.recordPurchase(
        saved.productId,
        saved.name,
        saved.purchase.amount,
        saved.purchase.transactionId,
      );
    this.complete();
  }
}
