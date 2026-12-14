import { test, expect } from '@playwright/test';
import { connect, mockGrocy, fixture } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';

test('My account and Users', { tag: '@visual' }, async ({ page }) => {
  const android = page.viewportSize()?.width === 412;
  await mockGrocy(page);
  await connect(page, 'https://grocy.home.lan', 'recorded-key', android ? 'android' : 'web');
  if (android) {
    await page.getByRole('link', { name: 'Settings and household' }).click();
    await page.getByRole('link', { name: /Manage account/ }).click();
  } else {
    await page.goto('/account');
  }
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByLabel('Username')).toHaveValue('admin');
  await expect(page.getByRole('link', { name: 'Manage API keys' })).toHaveAttribute(
    'href',
    'https://grocy.home.lan/manageapikeys',
  );
  await expect(page.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  await expect(page.getByRole('link', { name: /Users and permissions/ })).toBeVisible();
  await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10000 });
  await expect(page).toHaveScreenshot('account.png');
  await expectNoSeriousA11yViolations(page);
  const description = page.getByLabel('Description for the new API key');
  const create = page.getByRole('button', {
    name: android ? 'Create' : 'Create API key',
    exact: true,
  });
  await expect(
    page.getByText(android ? 'This device' : 'This browser', { exact: true }),
  ).toBeVisible();
  await expect(create).toBeDisabled();
  await description.fill('Kitchen & pantry');
  await expect(create).toBeEnabled();
  await page
    .context()
    .route('https://grocy.home.lan/manageapikeys/new**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Grocy</title>' }),
    );
  const newPage = page.context().waitForEvent('page');
  await create.click();
  const popup = await newPage;
  await expect(popup).toHaveURL(
    'https://grocy.home.lan/manageapikeys/new?description=Kitchen+%26+pantry',
  );
  await popup.close();
  await page.getByLabel('First name').fill('Alex');
  await expect(page.getByRole('button', { name: 'Save profile' })).toBeEnabled();
  await page.getByRole('link', { name: /Users and permissions/ }).click();
  await expect(page.getByText('All permissions', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete/ })).toHaveCount(0);
  await expect(page).toHaveScreenshot('users.png');
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: 'Add user' }).click();
  const dialog = page.getByRole('dialog', { name: 'New user' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveScreenshot('new-user.png');
  await expectNoSeriousA11yViolations(page);
  await dialog.getByLabel(/Username/).fill('admin');
  await expect(dialog.getByText('This username is already in use.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: android ? /admin.*you/ : /^Edit$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Edit user' })).toBeVisible();
  await expect(page).toHaveScreenshot('edit-user.png');
});

test('restricted accounts cannot open user administration', async ({ page }) => {
  await mockGrocy(page);
  await page.route('**/api/users/1/permissions', (r) =>
    r.fulfill({ status: 403, json: fixture('restricted-users-list') }),
  );
  await connect(page, 'https://grocy.home.lan', 'recorded-key');
  await page.goto('/users');
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.locator('a[href="/users"]')).toHaveCount(0);
  await expect(page.getByText('Administration', { exact: true })).toHaveCount(0);
  await expect(page.locator('a[href="/master-data"]')).toHaveCount(0);
  await expect(page.locator('a[href="/settings"]').first()).toBeAttached();
  await expect(page.getByText('Add user')).toHaveCount(0);
  if (page.viewportSize()?.width === 1440) {
    await page.locator('button.account').click();
    await expect(page.getByRole('menuitem', { name: 'My account' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Users and permissions' })).toHaveCount(0);
  }
});
