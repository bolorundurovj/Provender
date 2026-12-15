import { NOTIFIER } from '../../core/notifications/notifier';
import { HouseholdStore } from '../../core/household/household.store';
import { StockStore } from '../../core/stock/stock.store';
import { AccountSession } from '../../core/account/account-session';
import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { FakeHttpPort } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { CredentialStore } from '../../core/credentials/credential-store';
import { PlaceholderPage } from '../../features/placeholder/placeholder.page';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { SECRET_STORE } from '../../platform/secure-storage/secret-store';
import { SYSTEM_BACK } from '../../platform/system/system-back';
import { UpdateService } from '../../platform/system/app-updates';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { ANDROID_MORE } from '../navigation';
import { type NavBadge } from '../web/web-nav.component';
import { AndroidShellComponent } from './android-shell.component';
import { MorePage } from './more.page';

@Component({
  imports: [AndroidShellComponent, RouterOutlet],
  template: `<pv-android-shell [badges]="badges()"><router-outlet /></pv-android-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class HostComponent {
  readonly badges = signal<Record<string, NavBadge>>({});
}

const page = (
  path: string,
  title: string,
): { path: string; title: string; component: typeof PlaceholderPage } => ({
  path,
  title,
  component: PlaceholderPage,
});

describe('AndroidShellComponent', () => {
  let element: HTMLElement;
  let host: HostComponent;
  let router: Router;
  let settle: () => Promise<void>;
  let pressBack: () => void;
  let minimize: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    pressBack = () => undefined;
    minimize = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        { provide: NOTIFIER, useValue: { show: vi.fn() } },
        {
          provide: SYSTEM_BACK,
          useValue: {
            listen: (handler: () => void) => {
              pressBack = handler;
              return () => undefined;
            },
            minimize,
          },
        },
        provideRouter([
          { ...page('', 'Dashboard'), pathMatch: 'full' },
          page('stock', 'Stock overview'),
          page('shopping-list', 'Shopping list'),
          page('recipes', 'Recipes'),
          { path: 'more', title: 'More', component: MorePage },
          page('locations', 'Locations'),
          page('locations/:locationId', 'Fridge'),
          page('settings', 'Settings'),
          page('scan', 'Scan'),
          page('connect', 'Grocy server'),
        ]),
        { provide: HTTP_PORT, useValue: new FakeHttpPort() },
        { provide: CONNECTION_SOURCE, useExisting: CredentialStore },
        {
          provide: SECRET_STORE,
          useValue: {
            get: () => Promise.resolve(null),
            set: () => Promise.resolve(),
            remove: () => Promise.resolve(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    element = fixture.nativeElement as HTMLElement;
    router = TestBed.inject(Router);
    settle = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await router.navigateByUrl('/');
    await settle();
  });

  const tabs = (): HTMLAnchorElement[] => [
    ...element.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a'),
  ];
  const current = (): string[] =>
    tabs()
      .filter((tab) => tab.getAttribute('aria-current') === 'page')
      .map((tab) => tab.textContent.trim());

  it('shows the five navigation bar tabs with Dashboard current', () => {
    expect(tabs().map((tab) => tab.textContent.trim())).toEqual([
      'Dashboard',
      'Stock',
      'Shopping',
      'Recipes',
      'More',
    ]);
    expect(current()).toEqual(['Dashboard']);
  });

  it('shows the search bar and Scan button on the Dashboard', () => {
    const search = element.querySelector('.search-bar__button');
    expect(search?.textContent).toContain('Search Provender');
    expect(search?.getAttribute('href')).toBe('/search');
    expect(element.querySelector('h1.visually-hidden')?.textContent).toBe('Dashboard');
    expect(element.querySelector('.fab')?.textContent).toContain('Scan');
    expect(element.querySelector('.app-bar')).toBeNull();
  });

  it('shows an update banner on the Dashboard and Later dismisses it', async () => {
    const updates = TestBed.inject(UpdateService);
    updates.current.set('1.0.0');
    updates.latest.set({ version: '1.1.0', notes: [], prerelease: false });
    await settle();
    const banner = element.querySelector('.update-banner');
    expect(banner?.textContent).toContain('App update available');
    expect(banner?.textContent).toContain('Version 1.1.0 · you have 1.0.0');
    expect(element.querySelector('.update-banner__view')?.getAttribute('href')).toBe('/settings');
    element.querySelector<HTMLButtonElement>('.update-banner__later')?.click();
    await settle();
    expect(element.querySelector('.update-banner')).toBeNull();
  });

  it.each([
    ['Stock', '/stock', 'Stock overview', true],
    ['Shopping', '/shopping-list', 'Shopping list', false],
    ['Recipes', '/recipes', 'Recipes', false],
    ['More', '/more', 'More', false],
  ])('opens the %s tab without a back button', async (label, path, title, fab) => {
    tabs()
      .find((tab) => tab.textContent.trim() === label)
      ?.click();
    await settle();
    expect(router.url).toBe(path);
    expect(current()).toEqual([label]);
    expect(element.querySelector('.app-bar__title')?.textContent).toBe(title);
    expect(element.querySelector('.app-bar [aria-label="Back"]')).toBeNull();
    expect(element.querySelector('.fab') !== null).toBe(fab);
  });

  it('lists the More sections and keeps More current on their pages with a back button', async () => {
    await router.navigateByUrl('/more');
    await settle();
    expect(
      [...element.querySelectorAll('.more__heading')].map((h) => h.textContent.trim()),
    ).toEqual(
      ANDROID_MORE.map((section) =>
        section.heading === 'Administration' ? 'Account' : section.heading,
      ),
    );
    expect(element.querySelectorAll('.more__item')).toHaveLength(
      ANDROID_MORE.flatMap((section) => section.items).filter(
        (i) => i.path !== '/users' && i.path !== '/master-data',
      ).length,
    );
    element.querySelector<HTMLAnchorElement>('.more__item[href="/locations"]')?.click();
    await settle();
    expect(router.url).toBe('/locations');
    expect(current()).toEqual(['More']);
    const back = vi.spyOn(TestBed.inject(Location), 'back');
    element.querySelector<HTMLButtonElement>('.app-bar [aria-label="Back"]')?.click();
    expect(back).toHaveBeenCalledOnce();
  });

  it('keeps More current with a back button and Scan on a location stock page', async () => {
    await router.navigateByUrl('/locations/2');
    await settle();
    expect(current()).toEqual(['More']);
    expect(element.querySelector('.app-bar__title')?.textContent).toBe('Fridge');
    expect(element.querySelector('.app-bar [aria-label="Back"]')).toBeTruthy();
    expect(element.querySelector('.fab')?.textContent).toContain('Scan');
  });

  it('uses live household, location and admin counts on More', async () => {
    const household = TestBed.inject(HouseholdStore);
    const account = TestBed.inject(AccountSession);
    vi.spyOn(account, 'refreshUserCount').mockResolvedValue(undefined);
    account.admin.set(true);
    account.userCount.set(3);
    const row = { id: 1, name: 'Test', when: '', due: '2000-01-01', overdue: true, meta: '' };
    household.chores.set([row]);
    household.tasks.set([row]);
    household.batteries.set([row, { ...row, id: 2, due: null }]);
    vi.spyOn(TestBed.inject(StockStore), 'locations').mockReturnValue(new Map([[1, 'Kitchen']]));
    await router.navigateByUrl('/more');
    await settle();
    for (const label of [
      '1 location',
      '1 due today or overdue',
      '1 open',
      '1 due for charging',
      '3 users and their permissions',
    ])
      expect(element.textContent).toContain(label);
    expect(element.querySelector('.more__badge')?.textContent).toBe('1');
    household.chores.set([]);
    await settle();
    expect(element.querySelector('.more__badge')).toBeNull();
    expect(element.textContent).toContain('0 due today or overdue');
  });

  it('announces badge counts with the tab name', async () => {
    host.badges.set({
      '/stock': { count: 3, alert: true },
      '/recipes': { count: 0, alert: false },
    });
    await settle();
    const stock = tabs().find((tab) => tab.textContent.includes('Stock'));
    expect(stock?.textContent.replace(/\s+/g, ' ').trim()).toBe('3 Stock , 3 need attention');
    expect(stock?.lastElementChild?.className).toBe('visually-hidden');
    expect(stock?.querySelector('.nav-bar__badge')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('.nav-bar__badge')).toHaveLength(1);
  });

  it('offers no back button on the first-run connect page', async () => {
    await router.navigateByUrl('/connect');
    await settle();
    expect(element.querySelector('.app-bar__title')?.textContent).toBe('Grocy server');
    expect(element.querySelector('.app-bar [aria-label="Back"]')).toBeNull();
  });

  it('shows the account initial or P in the search bar', () => {
    expect(element.querySelector('.search-bar__avatar')?.textContent.trim()).toBe('P');
  });

  it('sends system back to the page, then the Dashboard, then the background', async () => {
    const back = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    await router.navigateByUrl('/locations');
    await settle();
    pressBack();
    expect(back).toHaveBeenCalledTimes(1);
    await router.navigateByUrl('/stock');
    await settle();
    pressBack();
    await settle();
    expect(router.url).toBe('/');
    pressBack();
    expect(minimize).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('closes an open overlay with system back before anything else', () => {
    const back = vi.spyOn(TestBed.inject(Location), 'back').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(OverlayService), 'count').mockReturnValue(1);
    pressBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(minimize).not.toHaveBeenCalled();
  });

  it('has no serious accessibility violations', async () => {
    await expectNoSeriousA11yViolations(element);
    await router.navigateByUrl('/more');
    await settle();
    await expectNoSeriousA11yViolations(element);
  });
});
