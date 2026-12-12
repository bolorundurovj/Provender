import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function checkLicenses(packages) {
  const licenses = new Map();
  const missing = [];
  for (const [path, metadata] of Object.entries(packages)) {
    if (!path || metadata.link) continue;
    const license = metadata.license?.trim();
    if (!license || /^(?:unknown|noassertion|none)$/i.test(license)) {
      missing.push(path);
    } else {
      licenses.set(license, (licenses.get(license) ?? 0) + 1);
    }
  }
  return { licenses, missing };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const { licenses, missing } = checkLicenses(lock.packages);
  for (const [license, count] of [...licenses].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${license}: ${count}`);
  }
  if (missing.length) {
    console.error(`Missing dependency licence declarations:\n${missing.join('\n')}`);
    process.exitCode = 1;
  }
}
