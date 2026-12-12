# Architecture

Summary of the accepted core decisions. Full decision records are kept in the project tracker.

- **Separate client.** Provender uses only Grocy's documented REST API and Barcode Buddy's API. No server or database changes; stock rules, unit conversions and due dates stay in Grocy.
- **One Angular workspace.** A single Angular application serves the web; Capacitor wraps the same build for Android. No monorepo tooling.
- **Layers.** `core`, `api`, `platform`, `ui`, `features/<name>`, `shells` under `src/app/`, with import rules enforced by ESLint: shells depend on features; features depend on ui, core, api and platform; features never import each other.
- **State.** Signal-based stores per feature and workflow services; components only read signals and call methods.
- **Platform adapters.** HTTP, credential storage, scanner, haptics, network status, notifications and updates are injection tokens with web and Capacitor implementations.
- **Networking.** The web build is served behind the same reverse proxy as Grocy (no CORS); Android uses native HTTP.
- **Bookings.** Every stock change goes through one transaction coordinator: refresh before booking, show success only after Grocy confirms, undo, duplicate-submit guard, reconcile ambiguous outcomes before retrying.
- **UI.** Angular Material (Material 3) on Android, Angular CDK with custom components on the web, both on the same design tokens.
- **Toolchain.** Node 24, npm, Angular 22, TypeScript 6, Vitest, Playwright, GitHub Actions; default branch `master`.

Design tokens and theming: [design tokens](design-tokens.md).

Verified API behaviour: [Grocy API](architecture/grocy-api.md), [Barcode Buddy](architecture/barcode-buddy.md). Decisions: [API client](architecture/api-client.md), [credential storage](architecture/credential-storage.md), [transactions](architecture/transactions.md).
