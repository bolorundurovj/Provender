import { spawnSync } from 'node:child_process';

const image = 'mcr.microsoft.com/playwright:v1.65.2-noble';
const args = [
  'run',
  '--rm',
  '--ipc=host',
  '-v',
  `${process.cwd()}:/work`,
  '-v',
  '/work/node_modules',
  '-v',
  '/work/.angular',
  '-w',
  '/work',
  image,
  'sh',
  '-c',
  'npm ci --engine-strict=false && npx playwright test --update-snapshots --grep @visual',
];

console.log('Regenerating visual baselines inside the Linux Playwright image.');
console.log('Review every changed image before committing; baselines need owner approval.');
const result = spawnSync('docker', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
