import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { releaseVersion } from './release-version.mjs';

export function versionManifest(version) {
  return { version: releaseVersion(version).version };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const { version } = versionManifest(pkg.version);
  writeFileSync(
    new URL('../public/version.json', import.meta.url),
    `{ "version": ${JSON.stringify(version)} }\n`,
    'utf8',
  );
}
