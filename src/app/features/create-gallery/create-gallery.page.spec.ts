import { TestBed } from '@angular/core/testing';
import duplicate from '../../../../test/fixtures/grocy/4.7.1/error-duplicate-name.json';
import locationsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-locations.json';
import groupsFixture from '../../../../test/fixtures/grocy/4.7.1/objects-product-groups.json';
import { expectNoSeriousA11yViolations } from '../../../testing/axe';
import { RoutedHttpPort, recordedOutcome } from '../../../testing/fixtures';
import { CONNECTION_SOURCE } from '../../core/connection/connection-config';
import { type Notification, NOTIFIER } from '../../core/notifications/notifier';
import { type HttpOutcome } from '../../platform/http/http-port';
import { HTTP_PORT } from '../../platform/http/provide-http';
import { UI_PLATFORM, type UiPlatform } from '../../platform/platform';
import { OverlayService } from '../../ui/overlay/overlay.service';
import { CreateGalleryPage } from './create-gallery.page';

const created = (id: number): HttpOutcome => ({
  kind: 'response',
  response: {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ created_object_id: String(id) }),
  },
});

async function settle(): Promise<void> {
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => setTimeout(resolve));
  }
}

interface FormView {
  readonly form: { getRawValue: () => Record<string, unknown> };
}

async function render(platform: UiPlatform = 'web') {
  const http = new RoutedHttpPort([
    [/GET .*product_groups/, () => recordedOutcome(groupsFixture)],
    [/GET .*locations/, () => recordedOutcome(locationsFixture)],
  ]);
  const notices: Notification[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: HTTP_PORT, useValue: http },
      { provide: UI_PLATFORM, useValue: platform },
      { provide: NOTIFIER, useValue: { show: (n: Notification) => notices.push(n) } },
      {
        provide: CONNECTION_SOURCE,
        useValue: {
          current: () =>
            Promise.resolve({ grocy: { baseUrl: '', apiKey: 'key' }, barcodeBuddy: null }),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(CreateGalleryPage);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  await settle();
  await fixture.whenStable();
  const view = fixture.componentInstance as unknown as FormView;
  return { http, notices, fixture, element, values: () => view.form.getRawValue() };
}

const panel = (): HTMLElement | null => document.querySelector('pv-overlay-panel');

function type(input: HTMLInputElement | null | undefined, value: string): void {
  if (input) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
}

afterEach(() => {
  while (TestBed.inject(OverlayService).closeTop()) {
    // close panels a failing test left open
  }
  document.querySelectorAll('pv-create-gallery').forEach((node) => {
    node.remove();
  });
});

describe('create in place', () => {
  it('creates a product group from the selector search and changes only that field', async () => {
    const { http, notices, element, values, fixture } = await render();
    const before = values();
    const trigger = element.querySelector<HTMLButtonElement>('button[aria-describedby]');
    trigger?.click();
    await settle();
    expect(panel()?.classList).toContain('panel--dialog');
    type(panel()?.querySelector('input'), 'Fermented foods');
    fixture.detectChanges();
    http.route(/POST .*product_groups/, () => created(7));
    panel()?.querySelector<HTMLButtonElement>('.selector__option--create')?.click();
    await settle();
    expect(panel()).toBeNull();
    expect(values()).toEqual({ ...before, groupId: 7 });
    expect(notices.at(-1)?.message).toBe('Product group “Fermented foods” created and selected');
    expect(document.activeElement).toBe(trigger);
  });

  it('picks an existing group and offers no Create row for an exact match', async () => {
    const { element, values, fixture } = await render();
    element.querySelector<HTMLButtonElement>('button[aria-describedby]')?.click();
    await settle();
    type(panel()?.querySelector('input'), 'dairy');
    fixture.detectChanges();
    expect(panel()?.querySelector('.selector__option--create')).toBeNull();
    const options = [...(panel()?.querySelectorAll<HTMLButtonElement>('.selector__option') ?? [])];
    expect(options.map((option) => option.textContent.trim())).toEqual(['Dairy']);
    options[0]?.click();
    await settle();
    expect(values()['groupId']).toBe(1);
  });

  it('keeps the selector open with the Grocy error and leaves the form untouched', async () => {
    const { http, element, values, fixture } = await render();
    const before = values();
    element.querySelector<HTMLButtonElement>('button[aria-describedby]')?.click();
    await settle();
    type(panel()?.querySelector('input'), 'Snacks');
    fixture.detectChanges();
    http.route(/POST .*product_groups/, () => recordedOutcome(duplicate));
    panel()?.querySelector<HTMLButtonElement>('.selector__option--create')?.click();
    await settle();
    fixture.detectChanges();
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toBe(
      'A product group named “Snacks” already exists.',
    );
    expect(values()).toEqual(before);
  });

  it('creates a freezer location in the dialog and selects it', async () => {
    const { http, element, values, fixture } = await render();
    const before = values();
    const trigger = [...element.querySelectorAll<HTMLButtonElement>('button[pvChip]')].at(-1);
    trigger?.click();
    await settle();
    fixture.detectChanges();
    expect(panel()?.querySelector('h2')?.textContent).toBe('New location');
    await expectNoSeriousA11yViolations(panel() ?? document.body);
    expect(panel()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
    type(panel()?.querySelector('input'), 'Garage freezer');
    panel()?.querySelector<HTMLElement>('pv-switch input, pv-switch button')?.click();
    await settle();
    http.route(/POST .*locations/, () => created(8));
    panel()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(panel()).toBeNull();
    expect(values()).toEqual({ ...before, locationId: 8 });
    const post = http.requests.find((request) => request.method === 'POST');
    expect(post?.body).toEqual({
      type: 'json',
      value: { name: 'Garage freezer', is_freezer: 1 },
    });
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps the dialog open on failure and closes without changes on Cancel', async () => {
    const { http, element, values } = await render();
    const before = values();
    [...element.querySelectorAll<HTMLButtonElement>('button[pvChip]')].at(-1)?.click();
    await settle();
    type(panel()?.querySelector('input'), 'Fridge');
    await settle();
    http.route(/POST .*locations/, () => recordedOutcome(duplicate));
    panel()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain('already exists');
    [...(panel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      .find((button) => button.textContent.trim() === 'Cancel')
      ?.click();
    await settle();
    expect(panel()).toBeNull();
    expect(values()).toEqual(before);
  });

  it('opens the selector as a bottom sheet on Android', async () => {
    const { element } = await render('android');
    element.querySelector<HTMLButtonElement>('button[aria-describedby]')?.click();
    await settle();
    expect(panel()?.classList).toContain('panel--sheet');
    expect(panel()?.getAttribute('aria-label')).toBe('Product group');
  });
});
