import { AccountSession } from '../../core/account/account-session';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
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
                  @if (item.description; as description) {
                    <span class="more__description">{{ description }}</span>
                  }
                </span>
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
  protected readonly admin = inject(AccountSession).admin;
  protected readonly sections = ANDROID_MORE;
}
