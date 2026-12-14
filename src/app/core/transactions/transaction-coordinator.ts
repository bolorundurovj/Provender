import { recipeAction, recipeLog } from '../../api/grocy/recipes';
import { householdAction, type HouseholdKind } from '../../api/grocy/household';
import { type ApiResult } from '../../api/core/api-error';
import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { BookingCoordinator } from './booking-coordinator';

@Injectable({ providedIn: 'root' })
export class TransactionCoordinator extends BookingCoordinator {
  private readonly client = inject(Api);
  household(
    kind: HouseholdKind,
    id: number,
    undo: boolean,
  ): Promise<ApiResult<{ id: number } | null>> {
    return this.client.request(householdAction(kind, id, undo));
  }

  async cook(
    recipeId: number,
  ): Promise<{ saved: boolean; transaction?: string; product?: number }> {
    const before = await this.client.request(recipeLog(recipeId));
    if (!before.ok) return { saved: false } as const;
    const result = await this.client.request(recipeAction(recipeId, 'consume'));
    if (!result.ok) return { saved: false } as const;
    // Grocy returns 204. Only offer Undo for a single new, unambiguous transaction.
    const after = await this.client.request(recipeLog(recipeId, before.value[0]?.id ?? 0));
    const rows = after.ok ? after.value : [];
    const first = rows[0];
    if (
      !first?.transaction_id ||
      !rows.every(
        (r) =>
          !r.undone &&
          r.recipe_id === recipeId &&
          r.transaction_type === 'consume' &&
          r.transaction_id === first.transaction_id,
      )
    )
      return { saved: true } as const;
    return { saved: true, transaction: first.transaction_id, product: first.product_id } as const;
  }
  constructor() {
    super(inject(Api));
  }
}
