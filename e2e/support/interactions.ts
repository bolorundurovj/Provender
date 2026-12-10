import { type Page } from '@playwright/test';

declare global {
  interface Window {
    pvInteractions?: number;
  }
}

export async function startCountingInteractions(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.pvInteractions = 0;
    const count = (event: Event): void => {
      if (event.isTrusted) {
        window.pvInteractions = (window.pvInteractions ?? 0) + 1;
      }
    };
    document.addEventListener('click', count, { capture: true });
  });
}

export async function interactionCount(page: Page): Promise<number> {
  return page.evaluate(() => window.pvInteractions ?? 0);
}
