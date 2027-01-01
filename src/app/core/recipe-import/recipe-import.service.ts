import { Injectable, inject } from '@angular/core';
import type { ApiResult } from '../../api/core/api-error';
import { Api } from '../../api/core/api.service';
import { createObject, listObjects, updateObject } from '../../api/grocy/objects';
import {
  products,
  quantityUnitConversions,
  quantityUnits,
  type ProductRecord,
  type QuantityUnitConversion,
  type QuantityUnitRecord,
} from '../../api/grocy/master-data';
import {
  positions,
  recipes,
  type IngredientInput,
  type RecipeInput,
} from '../../api/grocy/recipes';
import { uploadRecipePicture } from '../../api/grocy/pictures';
import { extractSchemaOrgRecipes, type ParsedRecipe } from '../../api/recipe-import/schema-org';
import { parseIngredientLine } from '../../api/recipe-import/ingredient-line';
import {
  buildPreparationHtml,
  parseServingsFromYield,
} from '../../api/recipe-import/recipe-rich-text';
import {
  fetchPublicImage,
  fetchRecipePage,
  sourceLabel,
  type PublicFetchMode,
  type RecipePageFetchResult,
} from '../../api/recipe-import/recipe-page-fetch';
import { readPicture, type ProductPicture } from '../../platform/product-picture';
import { IS_NATIVE_PLATFORM } from '../../platform/platform';
import { Workflow, type WorkflowStep } from '../transactions/workflow';
import {
  matchAll,
  type IngredientMatch,
  type MatchConversion,
  type MatchProduct,
  type MatchUnit,
  type RememberedMapping,
} from './ingredient-match';
import { RecipeMappingsStore } from './recipe-mappings.store';

export type ImportStage =
  'idle' | 'reading' | 'matching' | 'cover' | 'review' | 'saving' | 'failed';

export interface RecipeDraft {
  readonly sourceUrl: string;
  readonly source: string;
  readonly name: string;
  readonly baseServings: number | null;
  readonly description: string;
  readonly stepCount: number;
  readonly matches: readonly IngredientMatch[];
  readonly cover: ProductPicture | null;
  readonly coverUrl: string | null;
}

export type ImportOutcome =
  | {
      readonly status: 'review';
      readonly draft: RecipeDraft;
      readonly recipes: readonly ParsedRecipe[];
    }
  | { readonly status: 'needs-recipe-choice'; readonly recipes: readonly ParsedRecipe[] }
  | {
      readonly status: 'failed';
      readonly reason: 'blocked' | 'no-recipe' | 'error';
      readonly sourceUrl: string;
    };

interface SaveContext extends Record<string, unknown> {
  readonly draft: RecipeDraft;
  recipeId: number | null;
  readonly savedPositions: number[];
  coverFileName: string | null;
}

@Injectable({ providedIn: 'root' })
export class RecipeImportService {
  private readonly api = inject(Api);
  private readonly mappings = inject(RecipeMappingsStore);
  private readonly native = inject(IS_NATIVE_PLATFORM);

  private get fetchMode(): PublicFetchMode {
    return this.native ? 'direct' : 'proxy';
  }

  async preview(
    sourceUrl: string,
    chosen?: ParsedRecipe,
    signal?: AbortSignal,
  ): Promise<ImportOutcome> {
    const page = await fetchRecipePage(sourceUrl, {
      mode: this.fetchMode,
      ...(signal ? { signal } : {}),
    });
    if (page.status !== 'ok') {
      return {
        status: 'failed',
        reason: page.status === 'blocked' ? 'blocked' : 'error',
        sourceUrl,
      };
    }
    const parsed = extractSchemaOrgRecipes(page.html);
    if (parsed.length === 0) {
      return { status: 'failed', reason: 'no-recipe', sourceUrl };
    }
    const recipe = chosen ?? (parsed.length === 1 ? parsed[0] : null);
    if (!recipe) {
      return { status: 'needs-recipe-choice', recipes: parsed };
    }
    return { status: 'review', draft: await this.buildDraft(recipe, sourceUrl), recipes: parsed };
  }

  async buildDraft(recipe: ParsedRecipe, sourceUrl: string): Promise<RecipeDraft> {
    const [catalog, coverUrl] = await Promise.all([
      this.loadCatalog(),
      Promise.resolve(recipe.images[0] ?? null),
    ]);
    const lines = recipe.ingredients.map((line) => parseIngredientLine(line));
    const matches = matchAll(lines, {
      products: catalog.products,
      units: catalog.units,
      conversions: catalog.conversions,
      remembered: this.mappings.mappings(),
    });
    const cover = coverUrl ? await this.loadCover(coverUrl) : null;
    return {
      sourceUrl,
      source: sourceLabel(sourceUrl),
      name: recipe.name,
      baseServings: parseServingsFromYield(recipe.yieldText),
      description: buildPreparationHtml(recipe, sourceUrl),
      stepCount: recipe.instructions.reduce(
        (count, item) => count + (item.kind === 'step' ? 1 : item.steps.length),
        0,
      ),
      matches,
      cover,
      coverUrl,
    };
  }

  private async loadCover(coverUrl: string): Promise<ProductPicture | null> {
    const blob = await fetchPublicImage(coverUrl, { mode: this.fetchMode });
    return blob ? readPicture(blob) : null;
  }

  countForStock(draft: RecipeDraft): {
    readonly stock: number;
    readonly notes: number;
    readonly skipped: number;
    readonly attention: number;
  } {
    let stock = 0;
    let notes = 0;
    let skipped = 0;
    let attention = 0;
    for (const match of draft.matches) {
      if (match.action === 'skip') {
        skipped += 1;
        continue;
      }
      if (match.action === 'note') {
        notes += 1;
        continue;
      }
      if (match.productId !== null && match.amount !== null && match.issue === null) {
        stock += 1;
      } else {
        attention += 1;
      }
    }
    return { stock, notes, skipped, attention };
  }

  remember(match: IngredientMatch, productId: number, unitId: number | null): void {
    this.mappings.remember({
      lineKey: match.line.name.trim().toLowerCase().replace(/\s+/g, ' '),
      productId,
      unitId,
    });
  }

  forget(lineName: string): void {
    this.mappings.forget(lineName.trim().toLowerCase().replace(/\s+/g, ' '));
  }

  saveWorkflow(draft: RecipeDraft): Workflow<SaveContext> {
    const steps: WorkflowStep<SaveContext>[] = [
      {
        name: 'Create recipe',
        detail: 'POST /api/objects/recipes',
        run: async (context) => {
          const input: RecipeInput = {
            name: context.draft.name,
            description: context.draft.description,
            base_servings: context.draft.baseServings ?? 1,
            type: 'normal',
          };
          const result = await this.api.request(createObject(recipes, input));
          if (!result.ok) return result;
          return { ok: true, value: { recipeId: result.value } };
        },
        reconcile: async (context) => {
          const found = await this.api.request(
            listObjects(recipes, { where: { name: context.draft.name } }),
          );
          if (!found.ok) return null;
          const row = found.value.find((entry) => entry.name === context.draft.name);
          return row ? { recipeId: row.id } : null;
        },
      },
      ...draft.matches
        .filter(
          (match) => match.action === 'match' && match.productId !== null && match.amount !== null,
        )
        .map((match, index): WorkflowStep<SaveContext> => ({
          name: `Ingredient ${String(index + 1)}: ${match.line.name}`,
          detail: 'POST /api/objects/recipes_pos',
          run: async (context) => {
            const input: IngredientInput = {
              recipe_id: context.recipeId ?? 0,
              product_id: match.productId ?? 0,
              amount: match.amount ?? 0,
              qu_id: match.unitId,
              note: match.note,
            };
            const result = await this.api.request(createObject(positions, input));
            if (!result.ok) return result;
            return {
              ok: true,
              value: { savedPositions: [...context.savedPositions, result.value] },
            };
          },
          reconcile: async (context) => {
            const found = await this.api.request(
              listObjects(positions, { where: { recipe_id: context.recipeId ?? 0 } }),
            );
            if (!found.ok) return null;
            const row = found.value.find(
              (entry) => entry.product_id === match.productId && entry.amount === match.amount,
            );
            return row ? { savedPositions: [...context.savedPositions, row.id] } : null;
          },
        })),
    ];

    if (draft.cover) {
      steps.push({
        name: 'Upload cover image',
        detail: 'PUT /api/files/recipepictures',
        run: async (context) => {
          const cover = context.draft.cover;
          if (!cover) return { ok: true, value: {} };
          const result = await this.api.request(uploadRecipePicture(cover));
          if (!result.ok) return result;
          return { ok: true, value: { coverFileName: cover.filename } };
        },
      });
      steps.push({
        name: 'Attach cover to recipe',
        detail: 'PUT /api/objects/recipes',
        run: async (context) => {
          const recipeId = context.recipeId;
          const fileName = context.coverFileName;
          if (recipeId === null || !fileName) return { ok: true, value: {} };
          const result = await this.api.request(
            updateObject(recipes, recipeId, { picture_file_name: fileName }),
          );
          if (!result.ok) return result;
          return { ok: true, value: {} };
        },
      });
    }

    return new Workflow<SaveContext>(steps, {
      draft,
      recipeId: null,
      savedPositions: [],
      coverFileName: null,
    });
  }

  private async loadCatalog(): Promise<{
    products: MatchProduct[];
    units: MatchUnit[];
    conversions: MatchConversion[];
  }> {
    const [productResult, unitResult, conversionResult] = await Promise.all([
      this.api.request(listObjects(products)),
      this.api.request(listObjects(quantityUnits)),
      this.api.request(listObjects(quantityUnitConversions)),
    ]);
    return {
      products: (productResult.ok ? productResult.value : []).map(mapProduct),
      units: (unitResult.ok ? unitResult.value : []).map(mapUnit),
      conversions: (conversionResult.ok ? conversionResult.value : []).map(mapConversion),
    };
  }
}

function mapProduct(row: ProductRecord): MatchProduct {
  return { id: row.id, name: row.name, quantityUnitStockId: row.quantityUnitStockId };
}

function mapUnit(row: QuantityUnitRecord): MatchUnit {
  return { id: row.id, name: row.name };
}

function mapConversion(row: QuantityUnitConversion): MatchConversion {
  return {
    fromUnitId: row.fromUnitId,
    toUnitId: row.toUnitId,
    factor: row.factor,
    productId: row.productId,
  };
}

export type { RememberedMapping };
export type RecipePageOutcome = RecipePageFetchResult;
export type { ApiResult };
