import permissions from '../../../../test/fixtures/grocy/4.7.1/user-permissions-admin.json';
import { HouseholdStore } from '../../core/household/household.store';
import { StockStore } from '../../core/stock/stock.store';
import { ShoppingCount } from '../../core/shopping/shopping-count';
import { OverlayContainer } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type TemplateRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import user from '../../../../test/fixtures/grocy/4.7.1/user.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { FakeHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { CredentialStore } from '../../core/credentials/credential-store';
import { PageActions } from '../../core/navigation/page-actions.service';
import { ThemeService } from '../../core/theme/theme.service';
import { PlaceholderPage } from '../../features/placeholder/placeholder.page';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UpdateService } from '../../platform/system/app-updates';
import { SECRET_STORE } from '../../platform/secure-storage/secret-store';
import { WEB_NAVIGATION } from '../navigation';
import { ShellStore } from '../shell.store';
import { WebShellComponent } from './web-shell.component';
import { SearchPalette } from '../../ui/search/search-palette';

@Component({
  imports: [RouterOutlet, WebShellComponent],
  template: `<ng-template #pageActions><button type="button">New product</button></ng-template>
    <pv-web-shell>
      <router-outlet />
    </pv-web-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly actions = signal(false);
  private readonly template = viewChild.required<TemplateRef<unknown>>('pageActions');

  constructor() {
    const pageActions = inject(PageActions);
    const destroyRef = inject(DestroyRef);
    effect(() => {
      if (this.actions()) {
        pageActions.show(this.template(), destroyRef);
      }
    });
  }
}

const paths = WEB_NAVIGATION.flatMap((group) => group.items);

describe('WebShellComponent', () => {
  const counts = signal({ expired: 0, overdue: 0 });
  const pending = signal(0);
  let element: HTMLElement;
  let settle: () => Promise<void>;
  let router: Router;

  beforeEach(async () => {
    counts.set({ expired: 0, overdue: 0 });
    pending.set(0);
    const http = new FakeHttpPort();
    for (let i = 0; i < 5; i += 1)
      http.respond(recordedOutcome(user), recordedOutcome(permissions));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: HouseholdStore,
          useValue: { load: vi.fn(), due: () => [], tasks: () => [], reset: vi.fn() },
        },
        { provide: StockStore, useValue: { counts, refresh: vi.fn(), lastUpdated: signal(null) } },
        {
          provide: ShoppingCount,
          useValue: { pending, changed: signal(0), refresh: vi.fn(), accept: vi.fn() },
        },
        provideRouter([
          ...paths.map((item) => ({
            path: item.path.slice(1),
            title: item.label,
            component: PlaceholderPage,
            ...(item.path === '/' ? { pathMatch: 'full' as const } : {}),
          })),
          { path: 'account', title: 'My account', component: PlaceholderPage },
          { path: 'connect', title: 'Grocy server', component: PlaceholderPage },
        ]),
        { provide: HTTP_PORT, useValue: http },
        { provide: CONNECTION_SOURCE, useExisting: CredentialStore },
        {
          provide: SECRET_STORE,
          useValue: {
            get: () =>
              Promise.resolve(
                JSON.stringify({
                  grocy: { baseUrl: 'https://grocy.home.lan', apiKey: 'key-0123456789' },
                  barcodeBuddy: null,
                }),
              ),
            set: () => Promise.resolve(),
            remove: () => Promise.resolve(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    router = TestBed.inject(Router);
    element = fixture.nativeElement as HTMLElement;
    settle = async () => {
      for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
      }
    };
    await router.navigateByUrl('/');
    await settle();
  });

  afterEach(() => {
    localStorage.clear();
  });

  const links = (): HTMLAnchorElement[] => [
    ...element.querySelectorAll<HTMLAnchorElement>('.sidebar nav a'),
  ];

  it('lists every navigation group and entry in order', () => {
    expect(
      [...element.querySelectorAll('.sidebar .nav__heading')].map((h) => h.textContent),
    ).toEqual(['Stock', 'Household', 'Scanning', 'Administration']);
    expect(links().map((link) => link.textContent.trim())).toEqual(paths.map((item) => item.label));
  });

  it.each(paths)('routes $label and marks it as the current page', async (item) => {
    links()
      .find((link) => link.textContent.trim() === item.label)
      ?.click();
    await settle();
    expect(router.url).toBe(item.path);
    const current = links().filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent.trim())).toEqual([item.label]);
    expect(element.querySelector('h1')?.textContent).toBe(item.label);
  });

  it('shows an update pill linking to Settings when an update is available', async () => {
    const updates = TestBed.inject(UpdateService);
    updates.current.set('1.0.0');
    updates.latest.set({ version: '1.1.0', notes: [], prerelease: false });
    await settle();
    const pill = element.querySelector<HTMLAnchorElement>('.update-pill');
    expect(pill?.textContent).toContain('Update 1.1.0 available');
    expect(pill?.getAttribute('href')).toBe('/settings');
  });

  it('offers a skip link to the main content', () => {
    const skip = element.querySelector<HTMLAnchorElement>('.skip-link');
    expect(skip?.getAttribute('href')).toBe('#main-content');
    expect(element.querySelector('main#main-content')).not.toBeNull();
  });

  it('shows the account, the Grocy host and the Ctrl K search placeholder', () => {
    expect(element.querySelector('.account')?.textContent).toContain('admin');
    expect(element.querySelector('.account__avatar')?.textContent).toBe('AD');
    expect(element.querySelector('.brand__name')?.textContent).toBe('Provender');
    expect(element.querySelector('.brand__home')?.textContent).toBe('A Grocy client');
    expect(element.querySelector('.status')?.textContent).toContain('Grocy at grocy.home.lan');
    expect(element.querySelector('.search__button')?.getAttribute('aria-keyshortcuts')).toBe(
      'Control+K Meta+K',
    );
  });

  it('opens the search palette from the button and with Ctrl K or Cmd K', () => {
    const open = vi.spyOn(TestBed.inject(SearchPalette), 'open').mockReturnValue();
    const button = element.querySelector<HTMLButtonElement>('.search__button');
    button?.click();
    expect(open).toHaveBeenLastCalledWith(button);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'K', metaKey: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(open).toHaveBeenCalledTimes(3);
  });

  it('shows positive stock alerts and shopping counts and clears them when resolved', async () => {
    counts.set({ expired: 2, overdue: 1 });
    pending.set(4);
    await settle();
    expect(element.querySelector('a[href="/stock"] .nav__badge--alert')?.textContent).toBe('3');
    expect(element.querySelector('a[href="/shopping-list"] .nav__badge')?.textContent).toBe('4');
    counts.set({ expired: 0, overdue: 0 });
    pending.set(0);
    await settle();
    expect(element.querySelector('.nav__badge')).toBeNull();
  });

  it('switches the theme from the sidebar', async () => {
    const dark = [...element.querySelectorAll<HTMLButtonElement>('.footer [role="radio"]')].find(
      (radio) => radio.textContent.trim() === 'Dark',
    );
    dark?.click();
    await settle();
    expect(TestBed.inject(ThemeService).preference()).toBe('dark');
  });

  it('opens the account menu and follows its choices', async () => {
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const signOut = vi.spyOn(TestBed.inject(ShellStore), 'signOut').mockResolvedValue();
    const choose = async (label: string): Promise<void> => {
      element.querySelector<HTMLButtonElement>('.account')?.click();
      await settle();
      const item = [...overlay.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
        (candidate) => candidate.textContent.trim() === label,
      );
      item?.click();
      await settle();
    };
    await choose('Users and permissions');
    expect(router.url).toBe('/users');
    await choose('My account');
    expect(router.url).toBe('/account');
    await choose('Settings');
    expect(router.url).toBe('/settings');
    await choose('Sign out');
    expect(signOut).toHaveBeenCalledOnce();
    element.querySelector<HTMLButtonElement>('.account')?.click();
    await settle();
    overlay.querySelector<HTMLElement>('.pv-backdrop-clear')?.click();
    await settle();
    expect(router.url).toBe('/settings');
  });

  it('moves through the account menu with arrow keys', async () => {
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    element.querySelector<HTMLButtonElement>('.account')?.click();
    await settle();
    const items = [...overlay.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
    const press = (key: string): void => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    };
    items[0]?.focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(items.at(-1));
    press('Home');
    expect(document.activeElement).toBe(items[0]);
    press('End');
    expect(document.activeElement).toBe(items.at(-1));
    press('a');
    expect(document.activeElement).toBe(items.at(-1));
  });

  it('opens the menu drawer and closes it after navigating', async () => {
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    element.querySelector<HTMLButtonElement>('.topbar__button[aria-label="Menu"]')?.click();
    await settle();
    const drawer = overlay.querySelector('pv-overlay-panel');
    expect(drawer?.className).toContain('panel--nav-drawer');
    drawer?.querySelector<HTMLAnchorElement>('a[href="/stock"]')?.click();
    await settle();
    expect(router.url).toBe('/stock');
    expect(overlay.querySelector('pv-overlay-panel')).toBeNull();
  });

  it('shows the page actions in the header and passes axe', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.actions.set(true);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.page-header__actions button')?.textContent).toBe('New product');
    await expectNoSeriousA11yViolations(host);
  });
});
