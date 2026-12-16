# Testing

## Layers

| Layer                     | Tool                                        | Location                           | Command                               |
| ------------------------- | ------------------------------------------- | ---------------------------------- | ------------------------------------- |
| Unit and component        | Vitest via Angular unit-test builder, jsdom | `src/**/*.spec.ts`                 | `npm test`, `npm run test:coverage`   |
| Component accessibility   | axe-core helper `src/testing/axe.ts`        | in component specs                 | part of `npm test`                    |
| Tooling                   | Vitest (node)                               | `scripts/**/*.test.mjs`            | `npm run test:tools`                  |
| API contract              | Vitest against the test environment         | `test/contract/*.contract.test.ts` | `npm run test:contract`               |
| Integration               | Vitest against the test environment         | `test/integration` (PROVE-10)      | `npm run test:integration` (PROVE-10) |
| End-to-end, accessibility | Playwright, `@axe-core/playwright`          | `e2e/specs`                        | `npm run e2e`                         |
| Visual regression         | Playwright screenshots                      | `e2e/specs/__screenshots__`        | `npm run e2e:visual`                  |
| Android platform          | Emulator and physical device checklists     | tasks labelled `needs:device`      | manual, recorded on the task          |

Playwright projects cover desktop (1440x900), tablet (1024x768) and mobile web (412x915), each in light and dark. `e2e/support/interactions.ts` counts trusted clicks to verify the interaction targets of each workflow.

E2E tests that need live Grocy data are tagged `@testenv` and run with `npm run e2e:testenv` after `npm run testenv:reset`; other E2E tests mock the API with recorded fixtures through `page.route`.

Contract tests run the real `ApiClient` in Node with a fetch transport (`test/support`) against the seeded test environment (`npm run testenv:reset` first). They read `test/.testenv.json` and refuse non-local hosts.

## Coverage policy

- Thresholds: 85% statements, branches, functions and lines over `src/app/**/*.ts`. The run fails below them.
- Changed lines: at least 85% of executable lines changed against `master` (`npm run coverage:changed`).
- Not measured, by design: `*.spec.ts` (tests), `src/main.ts` (bootstrap only, covered by E2E) and `src/testing` (test helpers). Any further exclusion needs a reason here and review.
- Critical code (transactions, quantities, API contracts, create-in-place, workflow recovery) targets 95% and must include negative paths: invalid credentials, permission denied, server down, timeouts, duplicate submissions, insufficient stock, partial failure, ambiguous outcomes, concurrent changes, stale data, unexpected payloads.

Forbidden: lowering thresholds, excluding files to pass, ignore comments to hide gaps, assertion-free tests, mocking away the behaviour under test, reporting tests as passed that did not run.

CI sets `E2E_STATIC=1` to build a development bundle once and serve it with Vite preview. This preserves the Android preview and gallery routes without the overhead of live reload and source maps. The disposable server tests still use the Angular proxy. CI includes slow tests in the same Playwright invocation, with one browser report. Mocked feature tests use `openMocked` to initialise a fresh synthetic connection and open the target page directly. Keep the real form flow for connection tests, tests that observe the connection notice and disposable-server tests.

## Visual baselines

Baselines are rendered in **Linux Chromium** (the Playwright Docker image) so CI and local Docker output match. The visual gate is CI (`npx playwright test --workers="$(nproc)" --trace=on-first-retry` in `.github/workflows/ci.yml`) or, on Windows, `npm run check:all` / `node scripts/check-browser.mjs` (Docker, Linux Playwright image for the installed test version).

`npm run e2e:visual` on a host browser (especially Windows Chrome) is **diagnostic only**: font hinting and text metrics differ, so `@visual` pixel diffs are expected and are not product regressions. Do not update baselines from a host run.

Baselines are generated with `npm run e2e:update-baselines` (needs Docker). Review every changed image; the owner approves baseline changes. Never update a baseline to hide an unintended change.

## Test environment

`docker/test/compose.yaml` runs pinned Grocy (linuxserver image v4.7.1) and Barcode Buddy (v1.8.1.8) on localhost with throwaway volumes. `npm run testenv:reset` recreates both and runs `scripts/testenv-seed.mjs`, which logs in as the default admin, creates an API key, seeds locations (including a freezer), units, groups, a store, products that are expired, overdue, due soon, below min. stock, in stock and out of stock, known barcodes and a shopping list item, then prints the `/stock/volatile` state. It then creates the Barcode Buddy user, connects Barcode Buddy to the test Grocy and creates a Barcode Buddy API key. Both keys are written to `test/.testenv.json` (git-ignored). The seed refuses any host other than localhost. Tests that change stock must only target this environment.

The same-origin proxy listens on `http://127.0.0.1:9285`. Use `/api/` for Grocy and `/barcodebuddy/api/` for Barcode Buddy. Direct service ports are 9283 and 9284 respectively. The seed accepts only the root of the local HTTP Grocy or proxy port and verifies the recorded product names and counts for all four volatile stock groups.
