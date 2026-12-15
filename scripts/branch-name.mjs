import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const BRANCH_TYPES = [
  'feat',
  'fix',
  'refactor',
  'test',
  'docs',
  'chore',
  'ci',
  'perf',
  'build',
  'style',
];
export const LONG_LIVED_BRANCHES = ['master'];
export const BOT_BRANCH_PREFIXES = ['dependabot/'];

const pattern = new RegExp(`^(${BRANCH_TYPES.join('|')})/[a-z0-9]+(-[a-z0-9]+)*-PROVE-[0-9]+$`);
const hotfixPattern = /^fix\/[a-z0-9]+(-[a-z0-9]+)*-NO-PROVE$/;

export function isValidBranchName(name) {
  return (
    LONG_LIVED_BRANCHES.includes(name) ||
    // Release Please manages one root package on master.
    name === 'release-please--branches--master--components--provender' ||
    BOT_BRANCH_PREFIXES.some((prefix) => name.startsWith(prefix)) ||
    pattern.test(name) ||
    hotfixPattern.test(name)
  );
}

function currentBranch() {
  if (process.env.GITHUB_HEAD_REF) {
    return process.env.GITHUB_HEAD_REF;
  }
  return execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const name = process.argv[2] ?? currentBranch();
  if (!isValidBranchName(name)) {
    console.error(
      `Branch "${name}" does not match <type>/<short-description>-PROVE-<n> or fix/<short-description>-NO-PROVE (types: ${BRANCH_TYPES.join(', ')}).`,
    );
    process.exit(1);
  }
}
