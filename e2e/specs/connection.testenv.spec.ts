import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { connect, testEnvironmentKey } from '../support/grocy';

const GROCY = 'http://127.0.0.1:9283';
const PROXY = 'http://127.0.0.1:9285';
const COMPOSE = ['compose', '-f', 'docker/test/compose.yaml'];

// The app reaches Grocy through the proxy service, so stopping it makes the server unreachable.
function container(action: 'stop' | 'start' | 'pause' | 'unpause', service: string): void {
  execFileSync('docker', [...COMPOSE, action, service], { stdio: 'ignore' });
}

async function grocyAnswers(base = GROCY): Promise<boolean> {
  try {
    const response = await fetch(`${base}/api/system/info`, {
      headers: { 'GROCY-API-KEY': testEnvironmentKey() },
      signal: AbortSignal.timeout(2_000),
    });
    return response.status === 200;
  } catch {
    return false;
  }
}

// A key made for one test in Grocy's web UI, so it can be revoked like a user would.
async function revocableKey(): Promise<{ key: string; revoke: () => Promise<void> }> {
  const login = await fetch(`${GROCY}/login`, {
    method: 'POST',
    body: new URLSearchParams({ username: 'admin', password: 'admin' }),
    redirect: 'manual',
  });
  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const description = `revoke${String(Date.now())}`;
  await fetch(`${GROCY}/manageapikeys/new?description=${description}`, {
    headers: { cookie },
    redirect: 'manual',
  });
  const page = await (await fetch(`${GROCY}/manageapikeys`, { headers: { cookie } })).text();
  const at = page.indexOf(`data-apikey-description="${description}"`);
  const chunk = page.slice(Math.max(0, at - 400), at);
  const key = [...chunk.matchAll(/data-apikey-key="([0-9a-f]+)"/g)].at(-1)?.[1] ?? '';
  const id = [...chunk.matchAll(/data-apikey-id="(\d+)"/g)].at(-1)?.[1] ?? '';
  return {
    key,
    revoke: async () => {
      await fetch(`${GROCY}/api/objects/api_keys/${id}`, { method: 'DELETE', headers: { cookie } });
    },
  };
}

test.describe('connection states against the test Grocy', { tag: '@testenv' }, () => {
  test('asks for a new key after the key was revoked in Grocy (S2)', async ({ page, baseURL }) => {
    const { key, revoke } = await revocableKey();
    await connect(page, baseURL ?? '', key);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await revoke();
    await page.reload();
    const card = page.getByRole('alert').filter({ hasText: 'Grocy rejected the API key' });
    await expect(card).toContainText('The server responded with 401.');
    await card.getByRole('button', { name: 'Enter a new key' }).click();
    await expect(page).toHaveURL(/\/connect$/);
  });

  test('shows the cached stock read-only while Grocy is stopped (S2, S3)', async ({
    page,
    baseURL,
  }) => {
    await connect(page, baseURL ?? '', testEnvironmentKey());
    const consume = page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true });
    await expect(consume).toBeEnabled();
    container('stop', 'proxy');
    try {
      await page.reload();
      const card = page.getByRole('alert').filter({ hasText: "Can't reach" });
      await expect(card).toContainText(
        'The last loaded stock overview is still available to read.',
      );
      await card.getByRole('button', { name: 'View offline' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Offline.' })).toContainText(
        /Showing stock as of \d\d:\d\d\. Bookings are disabled until the connection returns\./,
      );
      await expect(consume).toBeDisabled();
    } finally {
      container('start', 'proxy');
      await expect.poll(() => grocyAnswers(PROXY), { timeout: 60_000 }).toBe(true);
    }
    await page.goto('/');
    await expect(consume).toBeEnabled();
  });

  test('offers Cancel while Grocy does not answer a booking (S2)', async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    await connect(page, baseURL ?? '', testEnvironmentKey());
    const consume = page.getByRole('button', { name: 'Consume 1 of Greek yoghurt', exact: true });
    await expect(consume).toBeEnabled();
    container('pause', 'grocy');
    try {
      await consume.click();
      const notice = page.getByRole('status').filter({ hasText: 'Grocy has not responded' });
      await expect(notice).toContainText(
        'Grocy has not responded for 8 seconds. The booking is still being sent.',
        { timeout: 12_000 },
      );
      await notice.getByRole('button', { name: 'Cancel' }).click();
      await expect(notice).toBeHidden({ timeout: 10_000 });
    } finally {
      container('unpause', 'grocy');
      await expect.poll(() => grocyAnswers(), { timeout: 30_000 }).toBe(true);
    }
  });
});
