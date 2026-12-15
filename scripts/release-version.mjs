import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function releaseVersion(version, tag) {
  const match =
    /^(0|[1-9]\d?)\.(0|[1-9]\d?)\.(0|[1-9]\d?)(?:-(alpha|beta|rc)\.(0|[1-9]\d?))?$/.exec(version);
  if (!match || (tag !== undefined && tag !== 'v' + version)) {
    throw new Error('Unsupported version or tag does not match package.json');
  }
  const [, major, minor, patch, channel, sequence] = match;
  const base = Number(major) * 10000 + Number(minor) * 100 + Number(patch);
  const rank = channel ? ['alpha', 'beta', 'rc'].indexOf(channel) * 100 + Number(sequence) : 300;
  return { version, code: base * 1000 + rank + 1, stable: !channel };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  console.log(JSON.stringify(releaseVersion(pkg.version, process.argv[2])));
}
