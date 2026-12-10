import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const windows = process.platform === 'win32';
const command = windows ? resolve('android', 'gradlew.bat') : 'sh';
const args = windows ? process.argv.slice(2) : ['gradlew', ...process.argv.slice(2)];
const result = spawnSync(command, args, {
  cwd: resolve('android'),
  stdio: 'inherit',
  shell: windows,
});
process.exit(result.status ?? 1);
