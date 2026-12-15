# AGENTS.md

Instructions every contributor follows, human or automated. Read this file at the start of every session; do not rely on memory of earlier sessions.

## Mission

Provender is an Android and web client for an existing Grocy server. Grocy stays the source of truth; Provender only uses Grocy's REST API (and Barcode Buddy's API). The goal is that common household tasks take one to three taps with no loss of accuracy in stock data.

Product principles (IDs used in tasks and tests):

- P1 Organise by task, not by database table.
- P2 Actions next to the data: Consume, Purchase, Mark as opened, Add to shopping list wherever a product appears.
- P3 Create missing items in place; the new item is selected and the form keeps its values.
- P4 Sensible defaults from the product and last purchase, always editable.
- P5 Prefer undo to confirmation; only destructive actions confirm.
- P6 Android and web are equal; each has layouts made for it.
- P7 Keep Grocy's terms and status colours.
- P8 Only results Grocy confirmed are shown as done; multi-step saves resume from the failed step.

Out of scope: iOS, any change to Grocy's server, database or rules, full offline mode.

## Source of truth, in order

1. The approved design (`Provender design.html` boards, screen inventories, flow images) and the product brief. These are private and not in the repository; maintainers keep them in a local, git-ignored `raw/` folder. If you do not have them, ask on the task before building UI. Do not redesign.
2. The task in the project tracker (key `PROVE-<n>`) and its acceptance criteria.
3. This file and `docs/`.
4. Existing code.

When these conflict, stop and raise it on the task. Do not resolve a conflict by changing the design or scope yourself.

## Design and behaviour fidelity

- Every UI task names screen ids (`a-*` Android, `w-*` web) and flow names from the approved inventories. Match layout, wording, states and interaction counts.
- Colours, type, radius, spacing and elevation come only from `src/styles/tokens`. Stylelint rejects raw colours elsewhere.
- Status is always icon + word + colour.
- Any deviation needs owner approval recorded on the task before merge, and the task is labelled `deviation`.

## Stack

Node 24, npm (committed lockfile, exact versions), Angular 22 (standalone, signals, zoneless, strict templates), TypeScript 6 strict, Capacitor 9 for Android, Angular Material (Material 3) on Android, Angular CDK with custom components on web, Vitest, Playwright with axe-core. Do not add or swap frameworks without an approved architecture decision.

## Architecture boundaries

`src/app/` layers, enforced by ESLint:

- `core` cross-cutting services; `api` Grocy and Barcode Buddy clients and typed contracts; `platform` adapters (HTTP, storage, scanner, haptics, notifications) behind injection tokens.
- `ui` presentational components; data in through inputs, events out through outputs; no API access.
- `features/<name>` signal store, workflow services and pages for one feature. Features never import each other.
- `shells` the Android and web frames.

Business workflows and API orchestration never live in components. Every stock-changing action goes through the transaction coordinator.

See `docs/architecture.md`.

## Working on a task

1. Pick a task in Todo. If none fits, ask; do not invent work.
2. Read the task, its references and dependencies. Confirm blockers are done.
3. Move it to In Progress and create the branch `<type>/<short-description>-PROVE-<n>` from `master`.
4. Stay in scope. Record out-of-scope findings as new tasks; never expand scope silently.
5. Write tests with the code. Run every check below.
6. Update docs named in the task.
7. Commit in focused, conventional commits (below).
8. Post the evidence comment (template in `docs/engineering.md`) and move the task to In Review. Only the owner moves it to Done.
9. Blocked: move to Blocked with the blocker, the decision or resource needed, and the impact; continue with another Todo task.

Resuming: read this file, the task and its comments, `git log` on the branch, then continue from the last recorded step.

## Git and commits

- Default branch `master` stays releasable. No direct work on `master`.
- Branch: `<type>/<short-description>-PROVE-<n>`, for example `feat/consume-one-action-PROVE-32`; types: feat, fix, refactor, test, docs, chore, ci, perf, build, style.
- Commit: `<type>(<scope>): <description>`, a body when useful, and the task key on the last line as `Refs: PROVE-<n>` (several tasks: `Refs: PROVE-3, PROVE-5`). Keep the key out of the subject. Breaking changes use `!` and a `BREAKING CHANGE:` footer.
- Hotfix without a task: type `fix`, branch `fix/<short-description>-NO-PROVE`, footer `Refs: NO-PROVE`. Create a tracker task afterwards that records the fix. No other type may use `NO-PROVE`.
- Never claim a commit, push or PR that did not happen.
- Hooks: pre-commit (lint-staged), commit-msg (commitlint), pre-push (branch name, typecheck, unit tests). Do not bypass them.

## Quality gates

Run `npm run check` (or `make check`) before every commit; the pre-push hook runs the slimmer `npm run check:push` (branch name, lint, typecheck, unit tests) to keep pushes fast, while CI runs the full gates. It covers format, lint, types, tooling tests, unit tests with the 85% coverage gate (statements, branches, functions, lines) and the production build. Before review also run `npm run check:all` (or `make check-all`), which adds E2E, accessibility and visual tests and the Android debug build, plus `npm run coverage:changed` (85% of changed lines) and contract and integration tests when API code is touched.

Never lower thresholds, exclude files to pass, add ignore comments to hide failures, delete meaningful tests or update a visual baseline to hide a regression. A rule exception must be narrow and carry a comment with its reason. A temporary waiver needs owner approval on the task and a follow-up task.

## Testing

See `docs/testing.md`. Stock transactions, quantity handling, API contracts, create-in-place and workflow recovery need well above 85% coverage and negative-path tests. API mocks use recorded fixtures from real Grocy instances, never invented payloads. Tests that change stock run only against the disposable test environment, never a household server.

## Security

See `docs/security.md`. Never commit API keys, tokens, passwords, signing keys, `.env` files or household data. Never log API keys. Store credentials only through the credential store adapter.

## Definition of done

Acceptance criteria met; design and architecture followed; tests at the named layers pass; coverage gates pass; lint, format, types and builds pass; docs updated; conventional commits with the task key on a correctly named branch; review complete; deviations approved; evidence posted on the task.

## Documentation

- `docs/development.md` setup, scripts, Android.
- `docs/architecture.md` core architecture decisions.
- `docs/engineering.md` coding standards, Git workflow, PRs, evidence template.
- `docs/testing.md` test layers, coverage policy, test environment.
- `docs/ci-and-release.md` CI, branch protection, versioning, releases.
- `docs/security.md` secrets, credentials, dependencies.
