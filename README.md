# Provender

An Android and web client for [Grocy](https://grocy.info). Grocy stays your backend and source of truth; Provender talks to it only through its REST API and makes everyday tasks (consume, purchase, scan, shop) take one to three taps. Works with [Barcode Buddy](https://github.com/Forceu/barcodebuddy) for scanning.

Status: foundation phase. No user-facing features yet.

## Quick start

Requirements: Node 24, npm 11. For Android: JDK 21 and the Android SDK. For contract and integration tests: Docker.

```sh
npm ci
npm start            # web app on http://localhost:4200
npm test             # unit and component tests
npm run lint
```

See `docs/development.md` for every script and the Android setup, and `AGENTS.md` and `CONTRIBUTING.md` before contributing.
