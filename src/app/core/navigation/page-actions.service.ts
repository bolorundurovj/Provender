import { type DestroyRef, Injectable, type TemplateRef, signal } from '@angular/core';

// Routed pages cannot project into the shell, so a page hands its app bar or page header
// actions to the shell as a template while it is shown.
@Injectable({ providedIn: 'root' })
export class PageActions {
  private readonly templateState = signal<TemplateRef<unknown> | null>(null);
  private readonly headerState = signal<TemplateRef<unknown> | null>(null);

  readonly template = this.templateState.asReadonly();
  readonly header = this.headerState.asReadonly();

  show(template: TemplateRef<unknown>, destroyRef: DestroyRef): void {
    this.templateState.set(template);
    destroyRef.onDestroy(() => {
      if (this.templateState() === template) {
        this.templateState.set(null);
      }
    });
  }

  showHeader(template: TemplateRef<unknown>, destroyRef: DestroyRef): void {
    this.headerState.set(template);
    destroyRef.onDestroy(() => {
      if (this.headerState() === template) this.headerState.set(null);
    });
  }
}
