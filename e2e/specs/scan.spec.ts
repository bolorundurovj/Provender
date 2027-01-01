import { BarcodeFormat, DataMatrixWriter } from '@zxing/library';
import { expect, test, type Page } from '@playwright/test';
import { connect, openMocked, fixture, mockGrocy } from '../support/grocy';
import { expectNoSeriousA11yViolations } from '../support/a11y';

async function stubCameras(page: Page, labels: string[]): Promise<void> {
  await page.addInitScript((all) => {
    const devices: MediaDeviceInfo[] = all.map((label, index) => {
      const info = {
        deviceId: `camera-${String(index)}`,
        groupId: '',
        kind: 'videoinput' as const,
        label,
      };
      return { ...info, toJSON: () => info };
    });
    navigator.mediaDevices.enumerateDevices = () => Promise.resolve(devices);
  }, labels);
}

async function fakeCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const stream = canvas.captureStream(5);
    navigator.mediaDevices.getUserMedia = (constraints) => {
      const scope = window as Window & { cameraRequests?: MediaStreamConstraints[] };
      scope.cameraRequests = [
        ...(scope.cameraRequests ?? []),
        ...(constraints ? [constraints] : []),
      ];
      return Promise.resolve(stream);
    };
  });
}

function cameraRequests(page: Page): Promise<MediaStreamConstraints[]> {
  return page.evaluate(
    () => (window as Window & { cameraRequests?: MediaStreamConstraints[] }).cameraRequests ?? [],
  );
}

// The scan page shows its camera picker only when the device has several cameras.
test.beforeEach(async ({ page }) => {
  await stubCameras(page, ['Camera 1']);
});

test(
  'keyboard scanner, one confirmation and session undo',
  { tag: ['@visual', '@slow'] },
  async ({ page }) => {
    test.setTimeout(45_000);
    await page.clock.setFixedTime(new Date('2026-12-14T12:00:00Z'));
    await mockGrocy(page);
    await page.route('https://images.openfoodfacts.org/**', (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+sLacAAAAASUVORK5CYII=',
          'base64',
        ),
      }),
    );
    let reads = 0,
      adds = 0,
      removes = 0;
    await page.route('**/api/stock/products/by-barcode/*', (route) => {
      reads++;
      const known = route.request().url().endsWith('/4008452011004');
      return route.fulfill({
        status: known ? 200 : 400,
        json: fixture(known ? 'stock-by-barcode' : 'stock-by-barcode-unknown'),
      });
    });
    await page.route('**/api/stock/barcodes/external-lookup/*', (r) =>
      r.fulfill({ json: fixture('external-lookup-unknown') }),
    );
    await page.route('**/api/stock/shoppinglist/add-product', (r) => {
      adds++;
      return r.fulfill({ status: 204 });
    });
    await page.route('**/api/stock/shoppinglist/remove-product', (r) => {
      removes++;
      return r.fulfill({ status: 204 });
    });
    // The scan baseline includes the connection confirmation.
    await connect(page, 'https://grocy.home.lan', 'recorded-key');
    await page
      .locator('.page-header__actions')
      .getByRole('link', { name: 'Scan', exact: true })
      .click();
    await expect(page).toHaveURL(/\/scan$/);
    const field = page.getByLabel('USB scanner or keyboard');
    await expect(field).toBeFocused();
    await expect(page).toHaveScreenshot('scan.png');
    // The confirmation expires mid-scan on slow runs, so the next baseline waits it out.
    await expect(page.locator('.snackbar__message')).toBeHidden({ timeout: 10_000 });
    await page.keyboard.type('4008452011004');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Purchase 1 Pack' })).toBeVisible();
    expect(reads).toBe(1);
    await expect(page).toHaveScreenshot('known.png');
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('radio', { name: 'Add to shopping list' }).check();
    await page.clock.setFixedTime(new Date('2026-12-14T12:00:02Z'));
    await field.fill('4008452011004');
    await field.press('Enter');
    await page.getByRole('button', { name: /Add to shopping list: 1 Pack/ }).click();
    await expect(page.getByText('1 booking', { exact: true })).toBeVisible();
    expect(adds).toBe(1);
    await page.locator('.history').getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('0 bookings')).toBeVisible();
    expect(removes).toBe(1);
    await field.fill('5201054017135');
    await field.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Not linked to a product in Grocy' }),
    ).toBeVisible();
    await expect(page.locator('.lookup small')).toHaveText(
      'Found by the Grocy plugin (Open Food Facts) · source saved in the barcode note',
    );
    await expect(page.locator('.lookup img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.lookup img').evaluate(async (img: HTMLImageElement) => {
      await img.decode().catch(() => undefined);
    });
    // Full-suite runs can rasterise this long page a pixel off; keep the bound tight to layout changes.
    await expect(page).toHaveScreenshot('unknown.png', { maxDiffPixelRatio: 0.06 });
    await page.route('**/api/objects/product_barcodes*', (route) =>
      route.fulfill({ json: fixture('objects-product-barcodes') }),
    );
    await page.getByRole('button', { name: 'Create product' }).click();
    const form = page.getByRole('dialog', { name: 'New product' });
    await expect(form.locator('.pf__picture img')).toHaveAttribute(
      'src',
      /^data:image\/png;base64,/,
    );
    await expect(form.getByRole('textbox', { name: /Name/ }).first()).toHaveValue('Total 5%');
    await expect(page).toHaveScreenshot('scan-create.png');
    const size = await form
      .locator('input[type=file]')
      .evaluate(async (field: HTMLInputElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = 1200;
        canvas.height = 900;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Missing canvas');
        const pixels = ctx.createImageData(1200, 900);
        for (let i = 0; i < pixels.data.length; i += 65536)
          crypto.getRandomValues(pixels.data.subarray(i, i + 65536));
        ctx.putImageData(pixels, 0, 0);
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/png');
        });
        if (!blob) throw new Error('No image');
        const transfer = new DataTransfer();
        transfer.items.add(new File([blob], 'large.png', { type: 'image/png' }));
        field.files = transfer.files;
        field.dispatchEvent(new Event('change', { bubbles: true }));
        return blob.size;
      });
    expect(size).toBeGreaterThan(2_000_000);
    const preview = form.locator('.pf__picture img');
    await expect(preview).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    expect(await preview.evaluate((img: HTMLImageElement) => img.src.length)).toBeLessThan(263000);
    await form.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(field).toBeFocused();
  },
);

test(
  'web camera decodes a Grocy label and an EAN when native detection is missing or fails',
  { tag: '@visual' },
  async ({ page }) => {
    await mockGrocy(page);
    await page.route('**/api/stock/products/3', (r) =>
      r.fulfill({ json: fixture('stock-product-details') }),
    );
    await page.route('**/api/stock/products/by-barcode/4006381333931', (r) =>
      r.fulfill({ json: fixture('stock-by-barcode') }),
    );
    await openMocked(page, '/scan');
    const matrix = new DataMatrixWriter().encode(
      'grcy:p:3',
      BarcodeFormat.DATA_MATRIX,
      0,
      0,
      new Map(),
    );
    const rows = Array.from({ length: matrix.getHeight() }, (_, y) =>
      Array.from({ length: matrix.getWidth() }, (_, x) => matrix.get(x, y)),
    );
    await page.evaluate((bits) => {
      Object.defineProperty(window, 'BarcodeDetector', {
        value: window.matchMedia('(prefers-color-scheme: dark)').matches
          ? class {
              detect() {
                throw new Error('Detector unavailable after permission');
              }
            }
          : undefined,
        configurable: true,
      });
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 240;
      canvas.hidden = true;
      canvas.id = 'test-frame';
      document.body.append(canvas);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No test canvas');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 480, 240);
      ctx.fillStyle = 'black';
      bits.forEach((row, y) => {
        row.forEach((black, x) => {
          if (black) ctx.fillRect(170 + 10 * x, 50 + 10 * y, 10, 10);
        });
      });
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: () => {
            const stream = canvas.captureStream(10);
            const timer = window.setInterval(() => {
              if (!stream.active) window.clearInterval(timer);
              else ctx.fillRect(0, 0, 1, 1);
            }, 100);
            return Promise.resolve(stream);
          },
        },
      });
    }, rows);
    const camera = page.getByRole('button', { name: /^Camera/ });
    await camera.click();
    await expect
      .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth))
      .toBe(480);
    await expect(page.getByRole('region', { name: 'Greek yoghurt' })).toBeVisible();
    await page.locator('#test-frame').evaluate((element, bars) => {
      const ctx = (element as HTMLCanvasElement).getContext('2d');
      if (!ctx) throw new Error('No test canvas');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 480, 240);
      ctx.fillStyle = 'black';
      Array.from(bars).forEach((bit, x) => {
        if (bit === '1') ctx.fillRect(50 + 4 * x, 50, 4, 140);
      });
    }, '10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101');
    await expect(page.getByRole('button', { name: 'Purchase 1 Pack' })).toBeVisible();
    await expect(camera).toHaveAttribute('aria-pressed', 'true');
    expect(
      await page
        .locator('video')
        .evaluate(
          (v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0]?.readyState,
        ),
    ).toBe('live');
    await camera.click();
    await expect(camera).toHaveAttribute('aria-pressed', 'false');
  },
);

test('camera picker opens the chosen camera by device id and remembers it', async ({ page }) => {
  await stubCameras(page, ['camera2 0, facing back', 'camera2 2, facing back']);
  await mockGrocy(page);
  await openMocked(page, '/scan');
  await fakeCamera(page);
  const picker = page.getByRole('combobox', { name: 'Camera', exact: true });
  await expect(picker.locator('option')).toHaveText([
    'Automatic',
    'camera2 0, facing back',
    'camera2 2, facing back',
  ]);
  await expectNoSeriousA11yViolations(page);
  const camera = page.getByRole('button', { name: /^Camera/ });
  await camera.click();
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => cameraRequests(page))
    .toEqual([{ video: { facingMode: { ideal: 'environment' } }, audio: false }]);

  await picker.selectOption({ label: 'camera2 2, facing back' });
  await expect
    .poll(() => cameraRequests(page))
    .toEqual([
      { video: { facingMode: { ideal: 'environment' } }, audio: false },
      { video: { deviceId: { exact: 'camera-1' } }, audio: false },
    ]);
  await expect(camera).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await fakeCamera(page);
  await expect(picker).toHaveValue('camera-1');
  await camera.click();
  await expect(camera).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => cameraRequests(page))
    .toEqual([{ video: { deviceId: { exact: 'camera-1' } }, audio: false }]);
});
