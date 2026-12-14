import {
  Overlay,
  OverlayConfig,
  type OverlayRef,
  type PositionStrategy,
} from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, Injector, type Type, inject, signal } from '@angular/core';
import { OverlayPanelComponent } from './overlay-panel.component';
import {
  OVERLAY_DATA,
  OVERLAY_HANDLE,
  OverlayHandle,
  type OverlayKind,
  type OverlayOptions,
} from './overlay-ref';

interface OpenOverlay {
  readonly id: number;
  readonly close: () => void;
  readonly ref: OverlayRef;
  readonly restoreFocus: HTMLElement | null;
  readonly historyEntry: boolean;
}

const HISTORY_KEY = 'pvOverlay';

@Injectable({ providedIn: 'root' })
export class OverlayService {
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly stack: OpenOverlay[] = [];
  private readonly openCount = signal(0);
  private nextId = 0;
  private ignoredPops = 0;

  readonly count = this.openCount.asReadonly();

  constructor() {
    const view = this.document.defaultView;
    const onPop = (): void => {
      if (this.ignoredPops > 0) {
        this.ignoredPops -= 1;
        return;
      }
      const top = this.stack.at(-1);
      if (top?.historyEntry) {
        this.stack[this.stack.length - 1] = { ...top, historyEntry: false };
        top.close();
      }
    };
    view?.addEventListener('popstate', onPop);
    inject(DestroyRef).onDestroy(() => {
      view?.removeEventListener('popstate', onPop);
    });
  }

  open<R = unknown, D = unknown>(
    content: Type<unknown>,
    options: OverlayOptions<D>,
  ): OverlayHandle<R> {
    this.nextId += 1;
    const handle = new OverlayHandle<R>(this.nextId, options.kind, (closing) => {
      this.dispose(closing.id);
    });
    const active = this.document.activeElement;
    const restoreFocus =
      options.trigger ??
      (active instanceof HTMLElement && active !== this.document.body ? active : null);
    const config = new OverlayConfig();
    const layout = options.kind === 'dialog' ? options.dialogLayout : undefined;
    config.positionStrategy = layout
      ? this.overlay
          .position()
          .global()
          .centerHorizontally()
          .top(
            layout === 'editor'
              ? 'min(10vh, calc(var(--pv-space-8) * 2.5))'
              : 'min(15vh, calc(var(--pv-space-8) * 3.75))',
          )
      : this.position(options.kind, restoreFocus);
    config.scrollStrategy =
      options.kind === 'menu'
        ? this.overlay.scrollStrategies.reposition()
        : this.overlay.scrollStrategies.block();
    config.hasBackdrop = true;
    config.backdropClass = options.kind === 'menu' ? 'pv-backdrop-clear' : 'pv-scrim';
    config.panelClass = `pv-overlay--${options.kind}`;
    const ref = this.overlay.create(config);
    const contentInjector = Injector.create({
      parent: this.injector,
      providers: [
        { provide: OVERLAY_HANDLE, useValue: handle },
        { provide: OVERLAY_DATA, useValue: options.data },
      ],
    });
    const panel = ref.attach(new ComponentPortal(OverlayPanelComponent));
    panel.setInput('kind', options.kind);
    if (layout) (panel.location.nativeElement as HTMLElement).setAttribute('data-layout', layout);
    panel.setInput('label', options.label);
    panel.setInput('role', options.role ?? 'dialog');
    panel.setInput('content', content);
    panel.setInput('contentInjector', contentInjector);
    ref.backdropClick().subscribe(() => {
      handle.close();
    });
    ref.keydownEvents().subscribe((event) => {
      if (event.key === 'Escape' && this.stack.at(-1)?.id === handle.id) {
        event.preventDefault();
        handle.close();
      }
    });
    const history = this.document.defaultView?.history;
    history?.pushState({ [HISTORY_KEY]: handle.id }, '');
    this.stack.push({
      id: handle.id,
      close: () => {
        handle.close();
      },
      ref,
      restoreFocus,
      historyEntry: history !== undefined,
    });
    this.openCount.set(this.stack.length);
    return handle;
  }

  closeTop(): boolean {
    const top = this.stack.at(-1);
    if (!top) {
      return false;
    }
    top.close();
    return true;
  }

  private dispose(id: number): void {
    const index = this.stack.findIndex((entry) => entry.id === id);
    const entry = this.stack[index];
    if (!entry) {
      return;
    }
    this.stack.splice(index, 1);
    this.openCount.set(this.stack.length);
    entry.ref.dispose();
    entry.restoreFocus?.focus();
    const history = this.document.defaultView?.history;
    if (entry.historyEntry && this.isOwnEntry(history?.state, id)) {
      this.ignoredPops += 1;
      history?.back();
    }
  }

  private isOwnEntry(state: unknown, id: number): boolean {
    return typeof state === 'object' && state !== null && Reflect.get(state, HISTORY_KEY) === id;
  }

  private position(kind: OverlayKind, trigger: HTMLElement | null): PositionStrategy {
    const global = this.overlay.position().global();
    switch (kind) {
      case 'drawer':
      case 'wide-drawer':
        return global.top('0').right('0');
      case 'nav-drawer':
        return global.top('0').left('0');
      case 'sheet':
        return global.bottom('0').centerHorizontally();
      case 'fullscreen':
        return global.top('0').left('0');
      case 'menu':
        if (trigger) {
          return this.overlay
            .position()
            .flexibleConnectedTo(trigger)
            .withPositions([
              { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
              { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
            ]);
        }
        return global.centerHorizontally().centerVertically();
      case 'dialog':
        return global.centerHorizontally().centerVertically();
      case 'palette':
        return global.top('72px').centerHorizontally();
    }
  }
}
