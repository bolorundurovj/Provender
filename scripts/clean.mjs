import { rmSync } from 'node:fs';

const outputs = [
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  'blob-report',
  '.angular/cache',
  'android/app/build',
  'android/build',
];

for (const path of outputs) {
  rmSync(path, { recursive: true, force: true });
}
console.log(`Removed: ${outputs.join(', ')}`);
