import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';
import { connect, mockGrocy } from '../support/grocy';

const card = (label: string, names: string): RegExp =>
  new RegExp(`^${label}\\W+1\\s+product\\W+${names}$`);

const CARDS = [
  card('Expired', 'Milk'),
  card('Overdue', 'Bread'),
  card('Due soon', 'Greek yoghurt'),
  card('Below min\\. stock', 'Eggs'),
];

test.describe('web dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText('Nothing here right now.')).toBeHidden();
    await expect(page.getByText('No entries yet.')).toBeHidden();
  });

  test('web favicon and home name persist across reloads', async ({ page }) => {
    const icon = page.locator('link[rel=icon][type="image/svg+xml"]');
    await expect(icon).toHaveAttribute('href', 'favicon.svg');
    const response = await page.request.get('/favicon.svg');
    expect(response.headers()['content-type']).toContain('image/svg+xml');
    const home = page.locator('.brand__home');
    await expect(home).toHaveText('A Grocy client');
    await page.goto('/settings');
    const input = page.getByRole('textbox', { name: 'Home name' });
    await input.fill('The Hughes house');
    await expect(home).toHaveText('The Hughes house');
    await page.reload();
    await expect(input).toHaveValue('The Hughes house');
    await expect(home).toHaveText('The Hughes house');
    await input.fill('A long home name that will not fit on a single line in the menu');
    await expect(page.locator('.brand__name')).toHaveText('Provender');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await input.clear();
    await expect(home).toHaveText('A Grocy client');
  });

  test('shows status card counts from /stock/volatile', async ({ page }) => {
    for (const name of CARDS) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
  });

  test('reaches every attention row action with the keyboard in order', async ({ page }) => {
    await page.waitForLoadState('networkidle');
    await page.getByRole('button', { name: 'Open in stock overview' }).focus();
    const expected = [
      /Milk/,
      'Consume 1 of Milk',
      'Consume 1 of Milk as spoiled',
      /Bread/,
      'Consume 1 of Bread',
      'Consume 1 of Bread as spoiled',
      /Greek yoghurt/,
      'Consume 1 of Greek yoghurt',
      'Consume 1 of Greek yoghurt as spoiled',
    ];
    for (const name of expected) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      if (typeof name === 'string') {
        await expect(focused).toHaveAttribute('aria-label', name, { timeout: 15_000 });
      } else {
        await expect(focused).toHaveText(name, { timeout: 15_000 });
      }
    }
  });

  test('opens the status drawer from a card with the first action one click away', async ({
    page,
  }) => {
    await page.getByRole('button', { name: card('Expired', 'Milk') }).click();
    const drawer = page.getByRole('dialog', { name: 'Expired' });
    await expect(drawer.getByRole('button', { name: 'Consume (spoiled), Milk' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('button', { name: card('Expired', 'Milk') })).toBeFocused();
  });

  test('opens the stock overview with every attention item', async ({ page }) => {
    await page.getByRole('button', { name: 'Open in stock overview' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Stock overview' })).toBeVisible();
    await expect(page.getByRole('rowheader')).toHaveText([/Bread/, /Greek yoghurt/, /Milk/]);
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the w-dash baseline', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('pv-snackbar')).toBeHidden({ timeout: 10_000 });
    if ((page.viewportSize()?.width ?? 0) > 820) {
      const chips = page.locator('.attention__chip');
      await expect(chips.first()).toBeVisible();
      const offsets = await chips.evaluateAll((elements) => {
        function center(element: Element): number {
          const box = element.getBoundingClientRect();
          return box.y + box.height / 2;
        }
        return elements.flatMap((chip) =>
          Array.from(
            chip.parentElement?.querySelectorAll('.attention__text, .attention__action') ?? [],
            (item) => Math.abs(center(item) - center(chip)),
          ),
        );
      });
      expect(offsets.length).toBeGreaterThan(0);
      expect(Math.max(...offsets)).toBeLessThanOrEqual(0.5);
    }
    await expect(page).toHaveScreenshot('dashboard.png');
  });
});

test.describe('Android dashboard', () => {
  test.skip(
    ({ viewport }) => viewport?.width !== 412,
    'The Android dashboard is checked at phone size',
  );
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T12:00:00Z'));
    await mockGrocy(page);
    await connect(page, 'https://grocy.home.lan', 'recorded-key', 'android');
    await expect(page.getByRole('heading', { level: 2, name: 'Stock', exact: true })).toBeVisible();
    await expect(page.getByText('No entries yet.')).toBeHidden();
  });

  test('reads each status card as count and names from /stock/volatile', async ({ page }) => {
    for (const name of CARDS) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
    await expect(page.getByRole('link', { name: /Shopping list\s+1 item to buy/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Undo Purchase/ })).toHaveCount(1);
  });

  test('opens the status sheet from a card and closes it with back', async ({ page }) => {
    await page.getByRole('button', { name: card('Due soon', 'Greek yoghurt') }).click();
    const sheet = page.getByRole('dialog', { name: 'Due soon' });
    await expect(sheet.getByRole('button', { name: 'Consume 1, Greek yoghurt' })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.goBack();
    await expect(sheet).toBeHidden();
  });

  test('matches the a-status baselines', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    const connected = page.locator('.snackbar__message', {
      hasText: 'Connected to grocy.home.lan',
    });
    await expect(connected).toBeVisible();
    await expect(connected).toBeHidden({ timeout: 10_000 });
    await page.getByRole('button', { name: card('Due soon', 'Greek yoghurt') }).click();
    await expect(page.getByRole('dialog', { name: 'Due soon' })).toBeVisible();
    await expect(page).toHaveScreenshot('android-status.png', { animations: 'disabled' });
  });

  test('has no serious accessibility violations', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
  });

  test('matches the a-dash baselines', { tag: '@visual' }, async ({ page }) => {
    await page.evaluate(() => document.fonts.ready);
    const connected = page.locator('.snackbar__message', {
      hasText: 'Connected to grocy.home.lan',
    });
    await expect(connected).toBeVisible();
    await expect(connected).toBeHidden({ timeout: 10_000 });
    await expect(page).toHaveScreenshot('android-dashboard.png');
  });
});
