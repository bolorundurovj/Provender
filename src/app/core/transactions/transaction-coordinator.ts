import { householdAction, type HouseholdKind } from '../../api/grocy/household';
import { type ApiResult } from '../../api/core/api-error';
import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { BookingCoordinator } from './booking-coordinator';

@Injectable({ providedIn: 'root' })
export class TransactionCoordinator extends BookingCoordinator {
  private readonly householdApi = inject(Api);
  household(
    kind: HouseholdKind,
    id: number,
    undo: boolean,
  ): Promise<ApiResult<{ id: number } | null>> {
    return this.householdApi.request(householdAction(kind, id, undo));
  }
  constructor() {
    super(inject(Api));
  }
}
