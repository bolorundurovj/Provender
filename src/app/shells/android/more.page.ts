import { HouseholdStore } from '../../core/household/household.store';
import { LookupProvidersStore } from '../../core/lookup/lookup-providers.store';
import { StockStore } from '../../core/stock/stock.store';
import { AccountSession } from '../../core/account/account-session';
import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../ui/icon/icon.component';
import { ANDROID_MORE } from '../navigation';

@Component({
  selector: 'pv-more-page',
  imports: [IconComponent, RouterLink],
  template: `@for (section of sections; track section.heading) {
    <section class="more__section" [attr.aria-labelledby]="'more-' + $index">
      <h2 class="more__heading" [id]="'more-' + $index">
        {{ section.heading === 'Administration' && !admin() ? 'Account' : section.heading }}
      </h2>
      <ul class="more__list">
        @for (item of section.items; track item.path) {
          @if (admin() || (item.path !== '/users' && item.path !== '/master-data')) {
            <li>
              <a class="more__item" [routerLink]="item.path">
                <span class="more__icon"><pv-icon [name]="item.icon" /></span>
                <span class="more__text">
                  <span class="more__label">{{ item.label }}</span>
                  @if (descriptions()[item.path] ?? item.description; as description) {
                    <span class="more__description">{{ description }}</span>
                  }
                </span>
                @if (item.path === '/chores' && household.due().length) {
                  <span class="more__badge" aria-hidden="true">{{ household.due().length }}</span>
                }
                <pv-icon name="chevron" />
              </a>
            </li>
          }
        }
      </ul>
    </section>
  }`,
  styleUrl: './more.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MorePage {
  private readonly account = inject(AccountSession);
  private readonly stock = inject(StockStore);
  private readonly lookups = inject(LookupProvidersStore);
  protected readonly household = inject(HouseholdStore);
  protected readonly admin = this.account.admin;
  protected readonly descriptions = computed<Record<string, string | null>>(() => {
    const places = this.stock.locations().size;
    const people = this.account.userCount();
    const lookups = this.lookups.enabledProviders().length;
    const name = this.account.user()?.displayName;
    const h = this.household;
    const errors = h.error(),
      loading = h.loading();
    return {
      '/locations': String(places) + ' location' + (places === 1 ? '' : 's'),
      '/chores':
        errors.chores || loading.chores ? null : String(h.due().length) + ' due today or overdue',
      '/tasks': errors.tasks || loading.tasks ? null : String(h.tasks().length) + ' open',
      '/batteries':
        errors.batteries || loading.batteries ? null : String(h.charging()) + ' due for charging',
      '/users':
        people === null
          ? null
          : String(people) + ' user' + (people === 1 ? '' : 's') + ' and their permissions',
      '/account': name ? name + ' \u00b7 profile, password, API keys' : null,
      '/barcode-lookup': `Grocy, then ${String(lookups)} provider${lookups === 1 ? '' : 's'}`,
    };
  });
  constructor() {
    effect(() => {
      if (this.admin()) void this.account.refreshUserCount();
    });
  }
  protected readonly sections = ANDROID_MORE;
}
