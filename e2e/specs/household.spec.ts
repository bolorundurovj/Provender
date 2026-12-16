import { test, expect } from '@playwright/test';
import { openMocked, fixture, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';
for (const platform of ['web', 'android'] as const) {
  test.describe(platform + ' household', () => {
    test.skip(({ viewport }) => platform === 'android' && viewport?.width !== 412, 'Phone screen');
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
      await mockGrocy(page);
      for (const name of [
        'chores',
        'tasks',
        'batteries',
        'objects/chores',
        'objects/task_categories',
      ]) {
        await page.route('**/api/' + name, (route) =>
          route.fulfill({ json: fixture(name.replace('/', '-')) }),
        );
      }
    });
    for (const [kind, label] of [
      ['chores', 'Water the herbs'],
      ['tasks', 'Pick up recycling bags'],
      ['batteries', 'Hallway sensor'],
    ] as const) {
      test('shows ' + kind, { tag: '@visual' }, async ({ page }) => {
        await openMocked(page, '/' + kind, platform);
        await expect(page.getByText(label).first()).toBeVisible();
        await expectNoSeriousA11yViolations(page);
        await expect(page).toHaveScreenshot(platform + '-' + kind + '.png');
      });
    }
    test('shows due chores and completes and restores tasks', async ({ page }) => {
      await openMocked(page, '/', platform);
      await expect(page.getByRole('heading', { name: 'Chores due' })).toBeVisible();
      let done = false;
      await page.route('**/api/tasks', (r) =>
        r.fulfill({ json: fixture(done ? 'tasks-after' : 'tasks') }),
      );
      await page.route('**/api/tasks/1/*', async (r) => {
        done = r.request().url().endsWith('/complete');
        await r.fulfill({ status: 204 });
      });
      await page.goto('/tasks');
      const box = page.getByRole('checkbox', { name: /Pick up recycling bags/ });
      await box.click();
      await expect(box).toHaveCount(0);
      await page.getByRole('button', { name: 'Undo', exact: true }).last().click();
      await expect(box).toBeVisible();
    });
    test('opens the editor to add a task, chore or battery', async ({ page }) => {
      await page.route('**/api/objects/tasks', async (route) => {
        if (route.request().method() === 'POST') {
          await route.fulfill({ json: fixture('object-create') });
        } else {
          await route.fallback();
        }
      });
      await openMocked(page, '/tasks', platform);
      await page.getByRole('button', { name: 'New task' }).click();
      const dialog = page.getByRole('dialog', { name: 'New task' });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel('Name', { exact: true }).fill('Buy stamps');
      await dialog.getByRole('button', { name: 'Create' }).click();
      await expect(dialog).toBeHidden();
    });
  });
}
