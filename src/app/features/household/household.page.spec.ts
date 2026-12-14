import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { vi } from 'vitest';
import { HouseholdStore } from '../../core/household/household.store';
import { UI_PLATFORM } from '../../platform/platform';
import { HouseholdPage } from './household.page';

describe('Household page', () => {
  for (const path of ['chores', 'tasks', 'batteries']) {
    it('loads and retries ' + path, () => {
      const load = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          { provide: UI_PLATFORM, useValue: 'web' },
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { queryParams: {}, routeConfig: { path } } },
          },
          { provide: HouseholdStore, useValue: { load, error: () => ({ [path]: true }) } },
        ],
      });
      const fixture = TestBed.createComponent(HouseholdPage);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(path);
      root.querySelector('button')?.click();
      expect(load.mock.calls).toEqual([[path], [path]]);
    });
  }
});
