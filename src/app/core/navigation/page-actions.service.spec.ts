import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
  type TemplateRef,
  createEnvironmentInjector,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PageActions } from './page-actions.service';

@Component({
  template: `<ng-template #first>First</ng-template><ng-template #second>Second</ng-template>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TemplatesComponent {
  readonly first = viewChild.required<TemplateRef<unknown>>('first');
  readonly second = viewChild.required<TemplateRef<unknown>>('second');
}

describe('PageActions', () => {
  it('shows the latest page template and clears only its own on destroy', () => {
    const fixture = TestBed.createComponent(TemplatesComponent);
    fixture.detectChanges();
    const actions = TestBed.inject(PageActions);
    const parent = TestBed.inject(EnvironmentInjector);
    const firstPage = createEnvironmentInjector([], parent);
    const secondPage = createEnvironmentInjector([], parent);
    const { first, second } = fixture.componentInstance;
    actions.show(first(), firstPage.get(DestroyRef));
    actions.show(second(), secondPage.get(DestroyRef));
    firstPage.destroy();
    expect(actions.template()).toBe(second());
    secondPage.destroy();
    expect(actions.template()).toBeNull();
  });
});
