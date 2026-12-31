import { Component, ChangeDetectionStrategy, inject, computed } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { type HouseholdKind } from '../../api/grocy/household';
import { HouseholdStore, type HouseholdRow } from '../../core/household/household.store';
import { UI_PLATFORM } from '../../platform/platform';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { HouseholdEditor, type HouseholdEditorData } from './household-editor';

const NOUN: Record<HouseholdKind, string> = {
  tasks: 'task',
  chores: 'chore',
  batteries: 'battery',
};

@Component({
  selector: 'pv-household',
  imports: [ButtonComponent, IconComponent],
  templateUrl: './household.page.html',
  styleUrl: './household.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HouseholdPage {
  protected readonly store = inject(HouseholdStore);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly overlays = inject(OverlayService);
  private readonly path = inject(ActivatedRoute).snapshot.routeConfig?.path;
  protected readonly kind: HouseholdKind =
    this.path === 'chores' || this.path === 'tasks' ? this.path : 'batteries';
  protected readonly noun = NOUN[this.kind];
  protected readonly addLabel = 'Add ' + NOUN[this.kind];
  private readonly scanned = Number(inject(ActivatedRoute).snapshot.queryParams['scan']);
  protected readonly rows = computed(() => {
    const all = this.store[this.kind]();
    return this.scanned ? all.filter((row) => row.id === this.scanned) : all;
  });

  constructor() {
    void this.store.load(this.kind);
  }

  protected openEditor(row: HouseholdRow | null = null): void {
    const label = (row ? 'Edit ' : 'New ') + this.noun;
    this.overlays.open<boolean, HouseholdEditorData>(HouseholdEditor, {
      kind: this.android ? 'sheet' : 'drawer',
      label,
      data: { kind: this.kind, row },
    });
  }
}
