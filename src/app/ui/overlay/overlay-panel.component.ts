import { FocusTrapFactory, type FocusTrap } from '@angular/cdk/a11y';
import { NgComponentOutlet } from '@angular/common';
import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type Injector,
  type OnDestroy,
  type Type,
  inject,
  input,
} from '@angular/core';
import { type OverlayKind } from './overlay-ref';

@Component({
  selector: 'pv-overlay-panel',
  imports: [NgComponentOutlet],
  template: `@if (kind() === 'sheet') {
      <span class="panel__handle" aria-hidden="true"></span>
    }
    <ng-container *ngComponentOutlet="content(); injector: contentInjector()" />`,
  styleUrl: './overlay-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'panel panel--' + kind()",
    '[attr.role]': "kind() === 'menu' ? null : role()",
    '[attr.aria-modal]': "kind() === 'menu' ? null : 'true'",
    '[attr.aria-label]': 'label()',
  },
})
export class OverlayPanelComponent implements AfterViewInit, OnDestroy {
  readonly kind = input.required<OverlayKind>();
  readonly label = input.required<string>();
  readonly role = input<'dialog' | 'alertdialog'>('dialog');
  readonly content = input.required<Type<unknown>>();
  readonly contentInjector = input.required<Injector>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly focusTrap: FocusTrap = inject(FocusTrapFactory).create(
    this.element.nativeElement,
    true,
  );

  ngAfterViewInit(): void {
    this.focusTrap.attachAnchors();
    void this.focusTrap.focusInitialElementWhenReady().then((focused) => {
      if (!focused) {
        this.element.nativeElement.setAttribute('tabindex', '-1');
        this.element.nativeElement.focus();
      }
    });
  }

  ngOnDestroy(): void {
    this.focusTrap.destroy();
  }
}
