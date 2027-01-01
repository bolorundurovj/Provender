import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { releaseVersion } from './release-version.mjs';

export function versionManifest(version) {
  return { version: releaseVersion(version).version };
}

// Leaves an up-to-date file alone, so read-only checkouts such as the browser container still pass.
export function writeVersionFile(
  target = new URL('../public/version.json', import.meta.url),
  packageVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    .version,
) {
  const { version } = versionManifest(packageVersion);
  const content = `{ "version": ${JSON.stringify(version)} }\n`;
  if (existsSync(target) && readFileSync(target, 'utf8') === content) return false;
  writeFileSync(target, content, 'utf8');
  return true;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeVersionFile();
}
