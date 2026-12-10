# Contributing

1. Read `AGENTS.md`. It applies to everyone.
2. Every change belongs to a task with a `PROVE-<n>` key. Branch `<type>/<short-description>-PROVE-<n>` from `master`.
3. Commit as `<type>(<scope>): <description>` and end the message with `Refs: PROVE-<n>` on its own line. Urgent hotfixes without a task use type `fix`, a `fix/<short-description>-NO-PROVE` branch and `Refs: NO-PROVE`. Hooks check this.
4. Run `npm run check` (or `make check`) before opening a pull request and fill in the pull request template.
5. Follow `docs/engineering.md` for coding standards and review.
