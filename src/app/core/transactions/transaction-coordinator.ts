import { Injectable, inject } from '@angular/core';
import { Api } from '../../api/core/api.service';
import { BookingCoordinator } from './booking-coordinator';

@Injectable({ providedIn: 'root' })
export class TransactionCoordinator extends BookingCoordinator {
  constructor() {
    super(inject(Api));
  }
}
