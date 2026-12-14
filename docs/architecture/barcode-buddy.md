# Barcode Buddy compatibility

Verified against Barcode Buddy 1.8.1.8 (`f0rc3/barcodebuddy:v1.8.1.8`) connected to the test Grocy 4.7.1 on 2026-12-12. Fixtures are in `test/fixtures/barcode-buddy/1.8.1.8/`. The route list was confirmed in the shipped source (`/app/bbuddy/api/index.php`) and `openapi.json`: the API has exactly five routes.

## Conventions

- Base path `/api/`; behind the test proxy `/barcodebuddy/api/` (port 9285).
- Authentication: header `BBUDDY-API-KEY`, or query parameter `apikey` (not to be used, URLs get logged). A missing or wrong key gives 401 (`system-info-no-key.json`, `system-info-wrong-key.json`). Keys are created in Barcode Buddy's web UI (Settings, API); the test seed creates one.
- Every response is `{ "data": ..., "result": { "result": "<text>", "http_code": <status> } }` with the same HTTP status.
- Unknown route: 404 `API call not found` (`unknown-route.json`).
- POST bodies are form encoded (`application/x-www-form-urlencoded`), not JSON.
- CORS: no `Access-Control-*` headers on any response, and a preflight `OPTIONS` is answered 401 (`proxy-preflight.json`). The web app must reach Barcode Buddy through the same-origin proxy; Android uses native HTTP.

## Capabilities

| Capability                                   | Status      | Endpoint and evidence                                                                                                                                                                               |
| -------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version and reachability                     | Supported   | GET `system/info` returns `version`, `version_int` (`system-info.json`)                                                                                                                             |
| Send a scan                                  | Supported   | POST `action/scan` with `barcode` (also GET `?add=` or `?text=`); optional `bestBeforeInDays`, `price` (`scan-known-consume.json`, `scan-get-query.json`); no barcode: 400 (`scan-no-barcode.json`) |
| Read the current mode                        | Supported   | GET `state/getmode` returns `mode` (`state-getmode.json`)                                                                                                                                           |
| Set the mode                                 | Supported   | POST `state/setmode` with `state` 0-6 (`state-setmode-purchase.json`); out of range: 400 (`state-setmode-invalid.json`); also by scanning a mode barcode (`scan-mode-barcode.json`)                 |
| Read the mode barcodes                       | Supported   | GET `system/barcodes` (`system-barcodes.json`)                                                                                                                                                      |
| Quantity barcodes                            | Partly      | Scanning `BBUDDY-Q-n` stores n as the quantity of the previously scanned barcode, not the next one (`scan-quantity-barcode.json`, `scan-known-purchase-qty.json`)                                   |
| List New and Unknown barcodes                | Unsupported | No route. The web UI renders them server side (`index.php`, `?ajaxrefresh` returns HTML fragments) and needs a web session                                                                          |
| Assign a New or Unknown barcode to a product | Unsupported | No route. Web UI form post only                                                                                                                                                                     |
| Delete New or Unknown barcodes               | Unsupported | No route. Web UI form post or `index.php?delete=known` / `unknown` with a session                                                                                                                   |
| Structured scan result                       | Unsupported | `action/scan` returns only a sentence, for example `Product found. Consuming 1 Pack of Milk [4008452011004]`; no product id, booking id or outcome code                                             |

Modes (`state/getmode`, `state/setmode`) and their barcodes from `system/barcodes`:

| Value | Mode                 | Barcode     |
| ----- | -------------------- | ----------- |
| 0     | Consume              | `BBUDDY-C`  |
| 1     | Consume (spoiled)    | `BBUDDY-CS` |
| 2     | Purchase             | `BBUDDY-P`  |
| 3     | Open                 | `BBUDDY-O`  |
| 4     | Inventory            | `BBUDDY-I`  |
| 5     | Add to shopping list | `BBUDDY-AS` |
| 6     | Consume (all)        | `BBUDDY-CA` |

Scans book in Grocy immediately in the current mode (Milk went from 1 to 0 in consume mode). Unknown barcodes are looked up with Barcode Buddy's providers and stored as New (name found) or Unknown (`scan-unknown.json`).

## Consequences

- R-BB-1 and R-BB-2 (show and assign New and Unknown barcodes) cannot be built on the Barcode Buddy API. Owner decision OD-5 below.
- Undo after a Barcode Buddy scan cannot use an id from the scan response. The app must read Grocy's stock log (newest rows for the product found by barcode) to offer Undo, or not offer it.
- Scan results are display text. Parse only the bracketed barcode; show the sentence as returned.
- Quantity barcodes differ from the design note ("set the amount for the next product barcode"); the design wording needs owner review before R-BB work.

## OD-5: New and Unknown barcodes

| Option                                        | What it takes                                                                                                                                                                                                                                                                            | Cost                                                                                              | Impact                                                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| A. Link to Barcode Buddy's web UI             | Barcode Buddy card and list link to `index.php` (opened in the browser or an in-app browser)                                                                                                                                                                                             | Small, about 1 day                                                                                | Assigning leaves Provender; New and Unknown counts cannot be shown; flow FA-bb-assign is replaced by a hand-off         |
| B. Small proxy service next to Barcode Buddy  | A service that logs in to Barcode Buddy, reads its SQLite database (`/config/data/barcodebuddy.db`, table `Barcodes`) or scrapes `?ajaxrefresh`, exposes list, assign and delete as JSON; assigning adds the barcode in Grocy through the Grocy API and deletes the row in Barcode Buddy | Medium, about 1-2 weeks including tests, packaging and docs; a new deployable that users must run | Full in-app flow as designed; depends on Barcode Buddy internals that can change between versions; adds an install step |
| C. Contribute list and assign routes upstream | Pull request to Barcode Buddy adding API routes                                                                                                                                                                                                                                          | Medium, plus waiting for a release                                                                | Best long term; timeline outside our control; until released, A or B is still needed                                    |

Recommendation for the owner: A now, with C proposed upstream; B only if the in-app assign flow is essential for the first release. Pending owner decision.

## Decision (2026-12-15, PROVE-84)

Owner decided to replace the planned Barcode Buddy tab (`PROVE-53`, `PROVE-54`) with Provender's built-in **Barcode lookup** fallback chain (`/barcode-lookup`), avoiding both a sidecar proxy and Barcode Buddy Federation (which logs client IP addresses). When Grocy's built-in external lookup returns no match and the scanner lookup mode is set to `Provender` (default), Provender falls back in user-configured priority order through keyless public databases (Open Food Facts, Open Products Facts, Open Beauty Facts, Open Pet Food Facts, and UPCitemdb on Android) and stores the match source in Grocy's `product_barcodes.note`. Users can still switch the scanner to `Grocy` mode to query only Grocy's server-side plugin.
