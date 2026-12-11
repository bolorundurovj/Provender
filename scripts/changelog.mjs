import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function releaseNotes(revision = 'HEAD', cwd = process.cwd()) {
  const log = execFileSync(
    'git',
    [
      'log',
      '-z',
      '--no-merges',
      '--format=%s%n%(trailers:key=Refs,valueonly)',
      '--end-of-options',
      revision,
      '--',
    ],
    { cwd, encoding: 'utf8' },
  );
  const groups = new Map();
  for (const record of log.split('\0').filter(Boolean)) {
    const [header, ...trailers] = record.trimEnd().split('\n');
    const match = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(header);
    if (!match) continue;
    const [, type, scope, breaking, subject] = match;
    const refs = trailers.filter(Boolean).join(', ');
    const entry = `- ${scope ? scope + ': ' : ''}${subject}${breaking ? ' (breaking)' : ''}${refs ? ' (' + refs + ')' : ''}`;
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(entry);
  }
  return [...groups].map(([type, entries]) => `## ${type}\n\n${entries.join('\n')}`).join('\n\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv.length > 3) throw new Error('Usage: npm run changelog -- [revision-range]');
  console.log(releaseNotes(process.argv[2]));
}
