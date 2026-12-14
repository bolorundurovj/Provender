import { AccountSession } from '../../core/account/account-session';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { IconComponent } from '../../ui/icon/icon.component';
import { type NavGroup } from '../navigation';

export interface NavBadge {
  readonly count: number;
  readonly alert: boolean;
}

@Component({
  selector: 'pv-web-nav',
  imports: [IconComponent, RouterLink, RouterLinkActive],
  template: `<nav aria-label="Main" class="nav">
    @for (group of groups(); track group.heading) {
      @if (group.heading; as heading) {
        <span class="nav__heading">{{
          heading === 'Administration' && !admin() ? 'Account' : heading
        }}</span>
      }
      @for (item of group.items; track item.path) {
        @if (admin() || (item.path !== '/users' && item.path !== '/master-data')) {
          <a
            class="nav__item"
            [attr.aria-description]="badges()[item.path]?.count || null"
            [routerLink]="item.path"
            routerLinkActive="nav__item--active"
            [routerLinkActiveOptions]="{ exact: item.path === '/' }"
            [replaceUrl]="replaceUrl()"
            ariaCurrentWhenActive="page"
          >
            <pv-icon [name]="item.icon" size="small" />
            <span class="nav__label">{{ item.label }}</span>
            @if (badges()[item.path]; as badge) {
              @if (badge.count > 0) {
                <span
                  aria-hidden="true"
                  class="nav__badge"
                  [class.nav__badge--alert]="badge.alert"
                  >{{ badge.count }}</span
                >
              }
            }
          </a>
        }
      }
    }
  </nav>`,
  styleUrl: './web-nav.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebNavComponent {
  protected readonly admin = inject(AccountSession).admin;
  readonly groups = input.required<readonly NavGroup[]>();
  readonly badges = input<Readonly<Record<string, NavBadge>>>({});
  readonly replaceUrl = input(false);
}
