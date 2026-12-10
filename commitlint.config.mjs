const TASK_KEY = /^PROVE-\d+ \S/;

const DEPENDENCY_BOT = /^(build|ci)\(deps(-dev)?\): bump /;

export default {
  ignores: [(message) => DEPENDENCY_BOT.test(message)],
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'subject-task-key': ({ subject }) => [
          TASK_KEY.test(subject ?? ''),
          'subject must start with the task key, for example "PROVE-12 add stock filters"',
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
    'subject-task-key': [2, 'always'],
  },
};
