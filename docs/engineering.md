# Engineering standards

## Code

- Strict TypeScript (`tsconfig.json`), strict templates, no `any`, no non-null assertions, no unchecked casts of API data: validate responses into typed models.
- Standalone components, `OnPush`, signals for state, typed reactive forms, control flow blocks, self-closing tags.
- Keep components small and presentational; put orchestration in feature workflow services and stock changes in the transaction coordinator.
- Prefer clear names over comments; comment only to explain a non-obvious reason.
- No dead code, no speculative abstractions, no magic values (use named constants or tokens).
- Imports at the top of the file.
- New dependencies need a reason on the task, a licence check, and exact versions.

## Git workflow

Short-lived branches from `master`, one task per branch where practical, pull request to merge. `master` is protected and always releasable. Rebase on `master` before review; keep history linear.

Branches: `<type>/<short-description>-PROVE-<n>`, for example `feat/consume-one-action-PROVE-32`.

Commit messages: a Conventional Commits header, an optional body explaining why, and the task key as the last line:

```
feat(stock): add consume one action

Refs: PROVE-32
```

A commit that serves several tasks lists them all: `Refs: PROVE-3, PROVE-5`. Commits are focused; unrelated changes go in separate commits.

Hotfixes without a task use type `fix`, a `fix/<short-description>-NO-PROVE` branch and `Refs: NO-PROVE`; a tracker task recording the fix is created afterwards.

## Pull requests

Use the template. A pull request is ready for review when every gate in `AGENTS.md` passes and the evidence below is posted on the task. Compiling is not enough to merge; the acceptance criteria must be met.

## Evidence comment (on the task, when moving to In Review)

```
Implemented:
Why (requirement IDs):
Design refs (screen and flow ids):
Decisions:
Tests added (unit/component/contract/integration/e2e/visual/a11y):
Tests executed (command and result):
Coverage (global and changed lines):
Known limitations:
Branch / commits / PR:
Acceptance criteria (each: met / not met):
State: Implemented | Connected to mocks | Connected to real APIs | Tested | Visually verified
```

## Technical debt and deviations

- Debt: a task labelled `tech-debt` with reason, impact, severity and proposed fix.
- Design or UX deviation: owner approval on the task before merge, task labelled `deviation`.
- Known limitation: recorded on the task and in the release notes.
