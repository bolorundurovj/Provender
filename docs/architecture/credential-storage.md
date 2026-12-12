# Decision: credential storage

Status: proposed (PROVE-24), awaiting owner acceptance. Android implementation blocked, see below.

## Context

Provender stores a Grocy server URL and API key, and optionally a Barcode Buddy URL and key, on each device (one key per device, N-SEC-1). Keys must never be logged and must not leave the device through backups.

## Decision

- **Port.** `SecretStore` (`src/app/platform/secure-storage/secret-store.ts`) stores strings by key. `CredentialStore` (`src/app/core/credentials`) is the only place that reads or writes the connection. It validates the stored JSON (an unreadable entry is discarded and the user connects again), keeps it in memory after the first read, and provides `CONNECTION_SOURCE` for the API client.
- **Android.** Keys are encrypted with an AndroidKeyStore key through the `SecureStoragePlugin` Capacitor plugin (`capacitor-secure-storage-plugin`, MIT): an RSA key pair in the AndroidKeyStore encrypts values stored in the private `cap_sec` SharedPreferences file. `cap_sec.xml` is excluded from cloud backup and device transfer (`res/xml/data_extraction_rules.xml`, `res/xml/backup_rules.xml`); restored ciphertext would be unreadable anyway because Keystore keys are not backed up.
- **Web.** The web build is served from the same origin as Grocy (ADR 0006). The connection is stored in IndexedDB (`provender` database, `secrets` store), which is scoped to that origin.
- **Sign out** removes the stored connection for this device. Data cached for offline reading (PROVE-26) will be cleared through the same call.
- **Redaction.** `redact()` (`src/app/core/logging/redact.ts`) removes the stored keys and any `GROCY-API-KEY`, `BBUDDY-API-KEY` or `apikey` parameter from text. `RedactingErrorHandler` replaces Angular's error handler and logs only redacted text. API errors never contain keys (PROVE-17).

## Risks on the web

- Any script running on the Grocy origin can read IndexedDB. A cross-site scripting flaw in Grocy, Barcode Buddy or Provender would expose the key. Mitigations: strict template binding (no `innerHTML` of server data), no third-party scripts, a Content Security Policy at the reverse proxy.
- IndexedDB is not encrypted at rest beyond what the operating system provides; anyone with access to the browser profile can read the key.
- The key is per device and can be revoked in Grocy (Manage API keys) if a browser is lost.

## Status of the Android implementation

`capacitor-secure-storage-plugin` 0.14.2 (the newest release older than two weeks) does not compile against Capacitor 9 (`com.getcapacitor.NativePlugin` was removed). 0.15.0 supports Capacitor 9 but was published on 2026-12-01; under the dependency age rule it can be added from 2026-12-15. Until then the code calls the plugin through `registerPlugin('SecureStoragePlugin')`, so adding the package needs no code change, but Android cannot store credentials yet. The physical-device checks (key survives restart, absent from backups) wait for that.

## Alternatives considered

- `@aparajita/capacitor-secure-storage`: requires Capacitor 8.
- A plugin written in this repository: possible (AES-GCM key in AndroidKeyStore), but adds native code to maintain; kept as the fallback if 0.15.0 fails review.
- `localStorage` on the web: readable synchronously by any script and copied by some profile sync tools; IndexedDB has the same origin scope with an async API and no sync behaviour.
