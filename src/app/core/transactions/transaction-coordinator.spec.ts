import { TestBed } from '@angular/core/testing';
import { Api } from '../../api/core/api.service';
import { BookingCoordinator } from './booking-coordinator';
import { TransactionCoordinator } from './transaction-coordinator';

describe('TransactionCoordinator', () => {
  it('is one shared coordinator using the app API client', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { request: vi.fn() } }],
    });
    const coordinator = TestBed.inject(TransactionCoordinator);
    expect(coordinator).toBeInstanceOf(BookingCoordinator);
    expect(TestBed.inject(TransactionCoordinator)).toBe(coordinator);
  });
});
