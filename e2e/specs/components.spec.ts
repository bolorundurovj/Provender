import { expect, test } from '@playwright/test';
import { expectNoSeriousA11yViolations } from '../support/a11y';

const TOUCH_TARGET = 48;

test.describe('UI primitives', () => {
  for (const platform of ['web', 'android'] as const) {
    test(`have no serious accessibility violations on ${platform}`, async ({ page }) => {
      await page.goto(`/dev/components?platform=${platform}`);
      await expectNoSeriousA11yViolations(page);
    });

    test(`match the ${platform} baseline`, { tag: '@visual' }, async ({ page }) => {
      await page.goto(`/dev/components?platform=${platform}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`components-${platform}.png`, { fullPage: true });
    });
  }

  test('give every control a 48 dp touch target on Android', async ({ page }) => {
    await page.goto('/dev/components?platform=android');
    await expect(page.getByRole('heading', { level: 1, name: 'Components' })).toBeVisible();
    const targets = page
      .locator('#main-content')
      .locator(
        '.pv-button:not(:disabled), .pv-chip, pv-stepper button:not(:disabled), pv-switch button, pv-segmented button',
      );
    const count = await targets.count();
    expect(count).toBeGreaterThan(10);
    const small: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const target = targets.nth(index);
      await target.scrollIntoViewIfNeeded();
      const reach = await target.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const hits = (y: number): boolean => {
          const hit = document.elementFromPoint(x, y);
          return hit !== null && (hit === element || element.contains(hit));
        };
        let top = rect.top;
        while (hits(top - 1)) top -= 1;
        let bottom = rect.bottom;
        while (hits(bottom)) bottom += 1;
        return {
          height: bottom - top,
          label: element.textContent.trim() || element.getAttribute('aria-label'),
        };
      });
      if (reach.height < TOUCH_TARGET) {
        small.push(`${String(reach.label)}: ${String(reach.height)}`);
      }
    }
    expect(small).toEqual([]);
  });

  test('activate with the keyboard', async ({ page }) => {
    await page.goto('/dev/components');
    const overdue = page.getByRole('button', { name: /Overdue/ });
    await overdue.focus();
    await page.keyboard.press('Space');
    await expect(overdue).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Enter');
    await expect(overdue).toHaveAttribute('aria-pressed', 'false');
    const spoiled = page.getByRole('switch', { name: /Spoiled/ });
    await spoiled.focus();
    await page.keyboard.press('Space');
    await expect(spoiled).toHaveAttribute('aria-checked', 'true');
    const increase = page.getByRole('button', { name: 'Increase amount' });
    await increase.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('pv-stepper output')).toHaveText('2 Pots');
    const groups = page.getByRole('radio', { name: /Groups/ });
    await page.getByRole('radio', { name: /List/ }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(groups).toHaveAttribute('aria-checked', 'true');
    await expect(groups).toBeFocused();
  });
});

test('outlined buttons follow each platform style', async ({ page }) => {
  const colours = async (): Promise<{ button: string; primary: string; onSurface: string }> =>
    page.getByRole('button', { name: 'Transfer' }).evaluate((element) => {
      const probe = document.createElement('span');
      document.body.append(probe);
      probe.style.color = 'var(--pv-color-primary)';
      const primary = getComputedStyle(probe).color;
      probe.style.color = 'var(--pv-color-on-surface)';
      const onSurface = getComputedStyle(probe).color;
      probe.remove();
      return { button: getComputedStyle(element).color, primary, onSurface };
    });
  await page.goto('/dev/components?platform=android');
  const android = await colours();
  expect(android.button).toBe(android.primary);
  await page.goto('/dev/components?platform=web');
  const web = await colours();
  expect(web.button).toBe(web.onSurface);
});
