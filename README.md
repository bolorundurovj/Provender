<h1 align="center"><img src="public/favicon.svg" width="34" alt=""> Provender</h1>

<p align="center">Provender is a fast Android and web client for <a href="https://grocy.info">Grocy</a>, built for the way a household actually works: open the app, see what needs attention, and book it in one to three taps.</p>

<p align="center">Grocy stays the source of truth. Provender changes nothing on the server; it uses Grocy's REST API only, keeps Grocy's terms and status colours, and only shows a booking as done once Grocy has confirmed it.</p>

<p align="center">
  <a href="https://github.com/bolorundurovj/Provender/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/bolorundurovj/Provender/release.yml?branch=master&amp;label=CI" alt="CI status"></a>
  <a href="https://github.com/bolorundurovj/Provender/releases"><img src="https://img.shields.io/github/v/release/bolorundurovj/Provender?label=version" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Angular-22-dd0031" alt="Angular 22">
  <img src="https://img.shields.io/badge/Capacitor-9-119EFF" alt="Capacitor 9">
  <img src="https://img.shields.io/badge/Node-24-339933" alt="Node 24">
  <img src="https://img.shields.io/badge/Grocy_tested-4.7.1-2f855a" alt="Grocy 4.7.1 tested">
  <img src="https://img.shields.io/badge/Grocy-REST%20API-2f855a" alt="Grocy REST API">
  <img src="https://img.shields.io/badge/License-MIT-2f855a" alt="MIT licence">
</p>

<p align="center">
  <img src="docs/readme/social-preview.png" width="880" style="max-width:100%;height:auto" alt="Provender social preview: a faster way to use Grocy">
</p>

## What it does

- **Attention first.** The dashboard leads with expired, overdue, due-soon and below-minimum products, with the booking action right where the product appears.
- **Book in place.** Purchase, consume, consume spoiled, mark as opened, transfer, inventory and add-to-shopping-list are available from lists, product pages, search and scan results, with undo where Grocy supports it.
- **Scan anything.** Camera scanning with a choice of camera on multi-camera phones, USB/keyboard scanners, manual barcode entry, and Grocycode support. Unknown barcodes can be looked up and turned into a new product without leaving the scan flow.
- **Create without leaving the form.** Missing locations, stores, groups and units can be created inline; the rest of the form keeps its values.
- **Household in one place.** Stock journal, locations, recipes and meal plan, chores, tasks, batteries, shopping lists, users and master data.
- **Made for both screens.** Android gets a Material 3 phone layout with bottom navigation and a Scan shortcut; the web app gets a dense sidebar layout with a table-based stock overview and Ctrl/K search. Light, dark and system themes follow the same tokens.

## Screenshots

<p align="center">
  <img src="docs/readme/showcase-light.png" width="880" style="max-width:100%;height:auto" alt="Provender web and Android dashboards side by side">
</p>

## Quick start

Requirements: Node 24 and npm 11. For Android builds: JDK 21 and the Android SDK with `ANDROID_HOME` set.

```sh
npm ci
npm start
```

Open <http://localhost:4200>, enter your Grocy server address and API key on the connection screen, and you are in. Camera scanning works in the Android app and in browsers over HTTPS or `localhost`; keyboard/USB barcode entry always works.

### Web deployment

For a self-hosted deployment, run the published web image behind HTTPS and point it at your Grocy origin:

```sh
export PROVENDER_IMAGE=ghcr.io/bolorundurovj/provender:0.1.0
export GROCY_URL=https://grocy.example.org
docker compose -f deploy/compose.yaml pull
docker compose -f deploy/compose.yaml up -d
curl -f http://127.0.0.1:8080/healthz
```

Images built from this revision prefill and lock GROCY_URL when configured. Each user supplies a personal Grocy API key. See [docs/deployment.md](docs/deployment.md) for the full deployment notes, including HTTPS and reverse-proxy guidance.

### Android

```sh
npm run android:build:debug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

## Development

Provender is one Angular app serving both platforms: Angular standalone components with signals, Capacitor for Android, Angular Material 3 on Android and custom CDK components on the web, with a single typed client for Grocy and a central transaction coordinator for every stock change.

```text
src/app/
  core/       cross-cutting stores and workflows
  api/        Grocy and Barcode Buddy clients and contracts
  platform/   HTTP, storage, scanner and device adapters
  ui/         presentational components
  features/   one feature per folder: scan, stock, locations, settings, ...
  shells/     the Android and web app frames
```

Common scripts:

| Script                        | Purpose                                             |
| ----------------------------- | --------------------------------------------------- |
| `npm start`                   | Web dev server                                      |
| `npm run build`               | Production web build                                |
| `npm test`                    | Unit/component tests                                |
| `npm run lint`                | ESLint and Stylelint                                |
| `npm run typecheck`           | TypeScript for app, specs and E2E                   |
| `npm run e2e`                 | Playwright end-to-end and accessibility tests       |
| `npm run check`               | Format, lint, types, coverage-gated tests and build |
| `npm run android:build:debug` | Debug APK                                           |
| `npm run testenv:reset`       | Disposable Grocy/Barcode Buddy test environment     |

Start with [docs/development.md](docs/development.md), [docs/architecture.md](docs/architecture.md), [AGENTS.md](AGENTS.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

---

Current version: **0.1.0**. Released under the [MIT Licence](LICENSE). Provender is an independent client for Grocy and is not affiliated with the Grocy project.
