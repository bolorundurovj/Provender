const TASK_FOOTER = /^Refs: PROVE-\d+(, PROVE-\d+)*$/m;
const HOTFIX_FOOTER = /^Refs: NO-PROVE$/m;
const TASK_KEY = /\b(NO-)?PROVE(-\d+)?\b/;

// Release Please uses the generated PR title as its single-line commit.
const RELEASE_TITLE = /^chore\(release\): release \d+\.\d+\.\d+(?:-(?:alpha|beta|rc)\.\d+)?$/;
const DEPENDENCY_BOT = /^(build|ci)\(deps(-dev)?\): bump /i;

export default {
  ignores: [(message) => DEPENDENCY_BOT.test(message)],
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'footer-task-key': ({ raw, type }) => [
          (process.env.GITHUB_HEAD_REF ===
            'release-please--branches--master--components--provender' &&
            RELEASE_TITLE.test((raw ?? '').trim())) ||
            TASK_FOOTER.test(raw ?? '') ||
            (type === 'fix' && HOTFIX_FOOTER.test(raw ?? '')),
          'end with the task key on its own line, for example "Refs: PROVE-12" (hotfixes of type fix may use "Refs: NO-PROVE")',
        ],
        'subject-no-task-key': ({ subject }) => [
          !TASK_KEY.test(subject ?? ''),
          'keep the task key out of the subject; put it in the "Refs: PROVE-<n>" footer',
        ],
      },
    },
  ],
  rules: {
    'type-enum': [
      2,
      'always',
      [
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
        'revert',
      ],
    ],
    'scope-empty': [2, 'never'],
    'scope-case': [2, 'always', 'lower-case'],
    'subject-case': [0],
    'header-max-length': [2, 'always', 100],
    'footer-task-key': [2, 'always'],
    'subject-no-task-key': [2, 'always'],
  },
};
