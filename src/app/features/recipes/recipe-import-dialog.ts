import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonComponent } from '../../ui/button/button.component';
import { IconComponent } from '../../ui/icon/icon.component';
import { OVERLAY_DATA, OVERLAY_HANDLE, type OverlayHandle } from '../../ui/overlay/overlay-ref';
import { UI_PLATFORM } from '../../platform/platform';
import {
  RecipeImportService,
  type ImportOutcome,
  type RecipeDraft,
} from '../../core/recipe-import/recipe-import.service';
import type { IngredientMatch } from '../../core/recipe-import/ingredient-match';
import type { ParsedRecipe } from '../../api/recipe-import/schema-org';
import { sourceLabel } from '../../api/recipe-import/recipe-page-fetch';

export interface RecipeImportData {
  readonly manualOnly?: boolean;
}

export type RecipeImportResult =
  | { readonly kind: 'draft'; readonly draft: RecipeDraft }
  | { readonly kind: 'manual' }
  | { readonly kind: 'cancelled' };

type Step = 'url' | 'progress' | 'review';

type ProgressStage = 'reading' | 'finding' | 'matching' | 'cover';

const STAGES: readonly ProgressStage[] = ['reading', 'finding', 'matching', 'cover'];

const STAGE_LABEL: Readonly<Record<ProgressStage, string>> = {
  reading: 'Reading the page',
  finding: 'Finding the recipe',
  matching: 'Matching ingredients to your products',
  cover: 'Fetching the cover image',
};

@Component({
  selector: 'pv-recipe-import',
  imports: [FormsModule, ButtonComponent, IconComponent],
  templateUrl: './recipe-import-dialog.html',
  styleUrl: './recipe-import-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecipeImportDialog {
  protected readonly data = inject<RecipeImportData>(OVERLAY_DATA);
  protected readonly handle = inject<OverlayHandle<RecipeImportResult>>(OVERLAY_HANDLE);
  protected readonly android = inject(UI_PLATFORM) === 'android';
  private readonly importer = inject(RecipeImportService);

  protected readonly step = signal<Step>('url');
  protected readonly url = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly stageIndex = signal(0);
  protected readonly source = signal('');
  protected readonly draft = signal<RecipeDraft | null>(null);
  protected readonly recipeChoices = signal<readonly ParsedRecipe[]>([]);
  protected readonly filter = signal<'attention' | 'all'>('attention');
  protected readonly undoStack = signal<readonly IngredientMatch[]>([]);
  private abort: AbortController | null = null;

  protected readonly stages = STAGES;
  protected readonly stageLabel = STAGE_LABEL;

  protected readonly canImport = computed(() => this.url().trim().length > 0);

  protected readonly counts = computed(() => {
    const draft = this.draft();
    return draft
      ? this.importer.countForStock(draft)
      : { stock: 0, notes: 0, skipped: 0, attention: 0 };
  });

  protected readonly visibleMatches = computed(() => {
    const draft = this.draft();
    if (!draft) return [];
    return this.filter() === 'attention'
      ? draft.matches.filter((row) => row.issue !== null || row.action === 'note')
      : [...draft.matches];
  });

  protected readonly ready = computed(() => {
    const draft = this.draft();
    if (!draft) return false;
    return draft.matches.every(
      (row) => row.action !== 'match' || (row.issue === null && row.productId !== null),
    );
  });

  protected setUrl(value: string): void {
    this.url.set(value);
  }

  protected paste(): void {
    void navigator.clipboard
      .readText()
      .then((text) => {
        if (text) this.url.set(text.trim());
      })
      .catch(() => undefined);
  }

  protected useManual(): void {
    this.handle.close({ kind: 'manual' });
  }

  protected async start(): Promise<void> {
    if (!this.canImport() || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    this.step.set('progress');
    this.stageIndex.set(0);
    this.source.set(sourceLabel(this.url()));
    this.abort = new AbortController();
    try {
      const outcome = await this.importer.preview(this.url().trim(), undefined, this.abort.signal);
      this.showOutcome(outcome);
    } finally {
      this.busy.set(false);
      this.abort = null;
    }
  }

  private showOutcome(outcome: ImportOutcome): void {
    if (outcome.status === 'failed') {
      this.step.set('url');
      this.error.set(
        outcome.reason === 'blocked'
          ? 'That address cannot be fetched. Enter a public https recipe link.'
          : outcome.reason === 'no-recipe'
            ? 'No recipe data was found on that page. Create the recipe manually instead.'
            : 'The page could not be read. Try again or create the recipe manually.',
      );
      return;
    }
    if (outcome.status === 'needs-recipe-choice') {
      this.recipeChoices.set(outcome.recipes);
      this.stageIndex.set(1);
      return;
    }
    this.draft.set(outcome.draft);
    this.stageIndex.set(3);
    this.filter.set(outcome.draft.matches.some((row) => row.issue !== null) ? 'attention' : 'all');
    this.step.set('review');
  }

  protected async chooseRecipe(recipe: ParsedRecipe): Promise<void> {
    this.busy.set(true);
    this.stageIndex.set(2);
    try {
      const draft = await this.importer.buildDraft(recipe, this.url().trim());
      this.draft.set(draft);
      this.filter.set(draft.matches.some((row) => row.issue !== null) ? 'attention' : 'all');
      this.step.set('review');
    } finally {
      this.busy.set(false);
    }
  }

  protected cancel(): void {
    this.abort?.abort();
    this.handle.close({ kind: 'cancelled' });
  }

  protected setFilter(filter: 'attention' | 'all'): void {
    this.filter.set(filter);
  }

  protected removeCover(): void {
    const draft = this.draft();
    if (!draft) return;
    this.draft.set({ ...draft, cover: null, coverUrl: null });
  }

  protected resolve(match: IngredientMatch, action: 'note' | 'skip' | 'stock'): void {
    const draft = this.draft();
    if (!draft) return;
    const next = draft.matches.map((row) => {
      if (row.line.original !== match.line.original) return row;
      if (action === 'note') {
        return {
          ...row,
          action: 'note' as const,
          productId: null,
          amount: null,
          issue: null,
          note: row.note ?? row.line.name,
        };
      }
      if (action === 'skip') {
        return { ...row, action: 'skip' as const, issue: null };
      }
      return {
        ...row,
        action: 'match' as const,
        issue: null,
        status: 'unit-confirmed' as const,
      };
    });
    this.undoStack.set([...this.undoStack(), match]);
    this.draft.set({ ...draft, matches: next });
  }

  protected toggleConfirm(match: IngredientMatch): void {
    if (match.status === 'unit-confirmed') this.undo(match);
    else this.resolve(match, 'stock');
  }

  protected undo(match: IngredientMatch): void {
    const stack = this.undoStack();
    const index = stack.map((row) => row.line.original).lastIndexOf(match.line.original);
    const previous = index >= 0 ? stack[index] : undefined;
    const draft = this.draft();
    if (index < 0 || !previous || !draft) return;
    this.draft.set({
      ...draft,
      matches: draft.matches.map((row) =>
        row.line.original === previous.line.original ? previous : row,
      ),
    });
    this.undoStack.set([...stack.slice(0, index), ...stack.slice(index + 1)]);
  }

  protected pickProduct(match: IngredientMatch, productId: number, productName: string): void {
    const draft = this.draft();
    if (!draft) return;
    const stockUnit =
      match.suggestions.find((row) => row.id === productId)?.quantityUnitStockId ?? match.unitId;
    this.importer.remember(match, productId, stockUnit);
    this.undoStack.set([...this.undoStack(), match]);
    this.draft.set({
      ...draft,
      matches: draft.matches.map((row) =>
        row.line.original === match.line.original
          ? {
              ...row,
              action: 'match',
              productId,
              productName,
              unitId: stockUnit,
              issue: null,
              status: 'unit-confirmed',
            }
          : row,
      ),
    });
  }

  protected continueToEditor(): void {
    const draft = this.draft();
    if (!draft || !this.ready()) return;
    this.handle.close({ kind: 'draft', draft });
  }
}
