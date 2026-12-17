# Development

## Requirements

- Node 24 (`.nvmrc`) and npm 11. `engine-strict` rejects other versions.
- Docker, for the Grocy and Barcode Buddy test environment and for visual baselines.
- Android: JDK 21, Android SDK with platform 37 (Gradle installs missing platforms), `ANDROID_HOME` set.

## First run

```sh
npm ci          # installs exact versions from package-lock.json and the Git hooks
npm start       # http://localhost:4200
```

npm 11 blocks dependency install scripts unless listed under `allowScripts` in `package.json`. Approve new ones only after checking what they run (`npm approve-scripts <pkg>`).

## Scripts

| Script                          | Purpose                                                                                   |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `start`                         | Dev server                                                                                |
| `build`                         | Production web build to `dist/provender/browser`                                          |
| `lint`, `lint:fix`              | ESLint (TypeScript and templates) and Stylelint                                           |
| `format`, `format:check`        | Prettier                                                                                  |
| `typecheck`                     | `tsc` for app, specs and E2E                                                              |
| `test`                          | Unit and component tests once                                                             |
| `test:watch`                    | Same, watching                                                                            |
| `test:coverage`                 | Tests with the 85% coverage gate; reports in `coverage/provender`                         |
| `coverage:changed`              | 85% gate on lines changed since `origin/master` (override with `COVERAGE_BASE`)           |
| `test:tools`                    | Tests for repository tooling in `scripts/`                                                |
| `e2e`                           | Playwright end-to-end and accessibility tests, without visual comparison or `@slow` tests |
| `e2e:slow`                      | The long-running `@slow` tests excluded from the default local runs                       |
| `e2e:visual`                    | All Playwright tests including visual comparison                                          |
| `e2e:update-baselines`          | Regenerates visual baselines in the Linux Playwright image (Docker)                       |
| `testenv:up`, `testenv:down`    | Start or remove the disposable Grocy and Barcode Buddy (`docker/test/compose.yaml`)       |
| `testenv:seed`, `testenv:reset` | Seed test data; recreate and seed (about 20 s)                                            |
| `check:branch`                  | Validates the current branch name                                                         |
| `android:sync`                  | Web build and `cap sync android`                                                          |
| `android:build:debug`           | Debug APK in `android/app/build/outputs/apk/debug`                                        |
| `android:open`                  | Opens the Android project in Android Studio                                               |

## One command

- `npm run check` or `make check`: format, lint, typecheck, tooling tests, unit tests with the coverage gate, production build. Stops at the first failure. The pre-push hook runs the slimmer `npm run check:push` instead: branch name, lint and typecheck.
- `npm run check:all` or `make check-all`: `check` plus E2E, accessibility and visual tests and the Android debug build.

## Make

The `Makefile` wraps the npm scripts with single-command recipes, so it works with GNU Make on Linux, macOS and Windows (for example `choco install make` or the make shipped with Git for Windows tools). Run `make` to list targets. `make clean` removes build, coverage and report output.

## Android

See [Android validation](android.md) for emulator setup and the launcher check.

`android/` is the Capacitor project and is committed. Launcher icons come from the approved icon set (adaptive, monochrome and legacy). Run `npm run android:build:debug`, then install with `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`. Checks that need a physical phone (camera, secure storage, installer, notifications) are labelled `needs:device` on their tasks.

## Test environment

`npm run testenv:reset` starts Grocy on `http://127.0.0.1:9283` and Barcode Buddy on `http://127.0.0.1:9284` with throwaway volumes. `npm run testenv:down` removes them and their data. Never point tests at a household server.

`npm start` serves the app and the local recipe fetch service together, and proxies `/api` and `/barcodebuddy` to the test environment proxy (`proxy.conf.json`, port 9285), so the app reaches the test Grocy from its own origin, like the same-origin production setup. To connect, enter the dev server address (for example `http://localhost:4200`) as the server URL and the key from the seed. `npm run e2e:testenv` runs the E2E tests tagged `@testenv` against the seeded environment on the host browser; they are excluded from `npm run e2e` and `check:all`.

Recipe import on web fetches third-party pages through `/recipe-fetch` on the dev server (port 9286, started by `npm start`, or alone with `npm run recipefetch`) so the browser avoids CORS. Android fetches public recipe URLs directly with native HTTP. The service accepts public HTTPS only and is the same optional component a production deployment puts behind its reverse proxy (`docs/deployment.md`).

## Connecting to a private HTTP server during development

Use HTTPS where available. HTTP exposes the API key and data on the network. Plain HTTP is disabled by default on both Android and web; enable **Allow HTTP connections** on the setup screen (and restrict to **Local network only** or **HTTPS only** in **Settings → Grocy server** if needed). Keep the disposable environment separate and never run automated tests against a household server.

1. For web, run `node scripts/configure-lan.mjs http://192.168.1.20:9283` with your own private IPv4 origin (writes only to `tmp/hosted-proxy.json`), then run `npm start -- --host 127.0.0.1 --port 4211 --proxy-config tmp/hosted-proxy.json`. Open `http://127.0.0.1:4211`, enable **Allow HTTP connections**, and enter `http://127.0.0.1:4211` in the connection form. The browser sends requests through this fixed proxy because Grocy can reject browser preflight requests. Use a fresh port for each server so the browser cannot reuse an existing connection for another server.
2. For Android, build the standard debug APK with `npm run android:build:debug` and install `android/app/build/outputs/apk/debug/app-debug.apk`. Enable **Allow HTTP connections** on the setup screen, enter your Grocy URL, and allow local network access when prompted. No host-specific APK build is required.
