import { CdkDrag, type CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../../api/core/api.service';
import { getSystemConfig, lookupPluginName } from '../../api/grocy/system';
import type { LookupProviderId } from '../../api/lookup/lookup-providers';
import {
  type BarcodeLookupOutcome,
  BarcodeLookupService,
} from '../../core/lookup/barcode-lookup.service';
import {
  type BarcodeLookupMode,
  type ConfiguredLookupProvider,
  LookupProvidersStore,
} from '../../core/lookup/lookup-providers.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';

@Component({
  selector: 'pv-barcode-lookup-page',
  imports: [CdkDropList, CdkDrag, CdkDragHandle, RouterLink, ButtonComponent, IconComponent],
  templateUrl: './barcode-lookup.page.html',
  styleUrl: './barcode-lookup.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarcodeLookupPage {
  protected readonly store = inject(LookupProvidersStore);
  private readonly lookup = inject(BarcodeLookupService);
  private readonly api = inject(Api);
  protected readonly android = inject(UI_PLATFORM) === 'android';

  protected readonly grocyPlugin = signal<string | null>(null);
  protected readonly loadingConfig = signal(true);
  protected readonly testing = signal(false);
  protected readonly testStatus = signal('');
  protected readonly testOutcome = signal<BarcodeLookupOutcome | null>(null);
  protected readonly testedCode = signal('');
  private controller: AbortController | null = null;

  protected readonly lookupModes: readonly {
    readonly id: BarcodeLookupMode;
    readonly label: string;
    readonly detail: string;
  }[] = [
    {
      id: 'provender',
      label: 'Provender (recommended)',
      detail: 'Checks Grocy first, then falls back through the enabled providers below in order.',
    },
    {
      id: 'grocy',
      label: 'Grocy only',
      detail:
        'Uses only Grocy’s server-side lookup plugin; no direct external lookups from this app.',
    },
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    void this.loadConfig();
  }

  private async loadConfig(): Promise<void> {
    try {
      const result = await this.api.request(getSystemConfig());
      if (result.ok) {
        this.grocyPlugin.set(lookupPluginName(result.value.barcodeLookupPlugin));
      }
    } finally {
      this.loadingConfig.set(false);
    }
  }

  protected toggle(id: LookupProviderId, event: Event): void {
    const input = event.target;
    if (input instanceof HTMLInputElement) {
      this.store.setEnabled(id, input.checked);
    }
  }

  protected move(fromIndex: number, toIndex: number): void {
    this.store.move(fromIndex, toIndex);
  }

  protected dropped(event: CdkDragDrop<readonly ConfiguredLookupProvider[]>): void {
    this.store.move(event.previousIndex, event.currentIndex);
  }

  protected async runTest(raw: string): Promise<void> {
    const code = raw.trim();
    if (!code || this.testing()) return;
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.testing.set(true);
    this.testedCode.set(code);
    this.testStatus.set('Checking Grocy…');
    this.testOutcome.set(null);
    try {
      const outcome = await this.lookup.lookup(code, {
        signal: controller.signal,
        onProgress: (provider) => {
          this.testStatus.set(`Checking ${provider}…`);
        },
      });
      if (!controller.signal.aborted) {
        this.testOutcome.set(outcome);
      }
    } finally {
      if (this.controller === controller) {
        this.testing.set(false);
        this.testStatus.set('');
      }
    }
  }

  protected attemptLabel(status: 'matched' | 'not-found' | 'error' | 'skipped'): string {
    return {
      matched: 'Matched',
      'not-found': 'No match',
      error: 'Unavailable',
      skipped: 'Skipped',
    }[status];
  }
}
