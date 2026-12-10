import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MINIMUM_PERCENT = 85;

export function parseLcov(text, root) {
  const files = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('SF:')) {
      const path = relative(root, resolve(root, line.slice(3))).replaceAll('\\', '/');
      current = new Map();
      files.set(path, current);
    } else if (line.startsWith('DA:') && current) {
      const [lineNumber, hits] = line.slice(3).split(',').map(Number);
      current.set(lineNumber, hits);
    } else if (line === 'end_of_record') {
      current = null;
    }
  }
  return files;
}

export function parseAddedLines(diff) {
  const added = new Map();
  let file = null;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('+++ ')) {
      file = line === '+++ /dev/null' ? null : line.replace(/^\+\+\+ b\//, '');
      if (file) {
        added.set(file, new Set());
      }
    } else if (line.startsWith('@@') && file) {
      const match = /\+(\d+)(?:,(\d+))?/.exec(line);
      if (match) {
        const start = Number(match[1]);
        const count = match[2] === undefined ? 1 : Number(match[2]);
        for (let offset = 0; offset < count; offset += 1) {
          added.get(file).add(start + offset);
        }
      }
    }
  }
  return added;
}

export function changedCoverage(coverage, added) {
  let executable = 0;
  let covered = 0;
  const uncovered = [];
  for (const [file, lines] of added) {
    const hits = coverage.get(file);
    if (!hits) {
      continue;
    }
    for (const line of lines) {
      if (hits.has(line)) {
        executable += 1;
        if (hits.get(line) > 0) {
          covered += 1;
        } else {
          uncovered.push(`${file}:${String(line)}`);
        }
      }
    }
  }
  const percent = executable === 0 ? 100 : (covered / executable) * 100;
  return { executable, covered, percent, uncovered };
}

function run() {
  const root = process.cwd();
  const lcovPath = resolve(root, 'coverage/provender/lcov.info');
  const fallback = resolve(root, 'coverage/lcov.info');
  const path = existsSync(lcovPath) ? lcovPath : fallback;
  if (!existsSync(path)) {
    console.error('No lcov.info found. Run "npm run test:coverage" first.');
    process.exit(1);
  }
  const base = process.env.COVERAGE_BASE ?? 'origin/master';
  const diff = execFileSync(
    'git',
    [
      'diff',
      '--unified=0',
      '--diff-filter=AM',
      base,
      '--',
      'src/app/**/*.ts',
      ':!src/**/*.spec.ts',
    ],
    { encoding: 'utf8' },
  );
  const result = changedCoverage(
    parseLcov(readFileSync(path, 'utf8'), root),
    parseAddedLines(diff),
  );
  console.log(
    `Changed-line coverage: ${result.percent.toFixed(2)}% (${String(result.covered)}/${String(result.executable)} executable lines changed since ${base})`,
  );
  if (result.percent < MINIMUM_PERCENT) {
    console.error(`Below ${String(MINIMUM_PERCENT)}%. Uncovered:\n${result.uncovered.join('\n')}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  run();
}
