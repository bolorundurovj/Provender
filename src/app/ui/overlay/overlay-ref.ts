import { InjectionToken } from '@angular/core';

export type OverlayKind =
  'drawer' | 'wide-drawer' | 'nav-drawer' | 'sheet' | 'dialog' | 'palette' | 'fullscreen' | 'menu';

export interface OverlayOptions<D> {
  readonly kind: OverlayKind;
  readonly label: string;
  readonly dialogLayout?: 'compact' | 'editor';
  readonly data?: D;
  readonly role?: 'dialog' | 'alertdialog';
  readonly trigger?: HTMLElement | null;
}

export class OverlayHandle<R = unknown> {
  private resolveClosed: (result: R | undefined) => void = () => undefined;
  private isClosed = false;
  readonly closed = new Promise<R | undefined>((resolve) => {
    this.resolveClosed = resolve;
  });

  constructor(
    readonly id: number,
    readonly kind: OverlayKind,
    private readonly dispose: (handle: OverlayHandle<R>) => void,
  ) {}

  get open(): boolean {
    return !this.isClosed;
  }

  close(result?: R): void {
    if (this.isClosed) {
      return;
    }
    this.isClosed = true;
    this.dispose(this);
    this.resolveClosed(result);
  }
}

export const OVERLAY_HANDLE = new InjectionToken<OverlayHandle>('OverlayHandle');
export const OVERLAY_DATA = new InjectionToken<unknown>('OverlayData');
