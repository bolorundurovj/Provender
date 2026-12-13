# Grocy API compatibility

Verified against Grocy 4.7.1 (linuxserver image `v4.7.1-ls354`, database version 257) in the disposable test environment on 2026-12-12. Every statement below links to a recorded fixture under `test/fixtures/grocy/4.7.1/`; the OpenAPI specification of the tested version is `test/fixtures/grocy/4.7.1/openapi.json`.

Minimum Grocy version: 4.7.1 is the only version verified. Earlier versions are unsupported until they are tested against the same fixtures.

## Conventions

- Base path `/api`. On the web the build is served behind the same reverse proxy as Grocy (`/api/` on the proxy, port 9285 in the test environment); Android calls Grocy directly with native HTTP.
- Authentication: header `GROCY-API-KEY` (`openapi.json` `components.securitySchemes`). Grocy also accepts the key as a query parameter of the same name; Provender must not use it because URLs end up in logs.
- Keys are per user. A request runs with the permissions of the key's user.
- Numbers, booleans and ids are JSON numbers in 4.7.1 responses, except `created_object_id` (a string, `object-create.json`) and user setting values written through the API, which are read back as strings (`user-settings-after-put.json`). Validators must accept numeric strings in those two places.
- Dates are `YYYY-MM-DD`; timestamps are `YYYY-MM-DD HH:MM:SS` in server local time without offset.
- CORS: Grocy adds `Access-Control-Allow-Origin: *` to responses, but a browser preflight with the `GROCY-API-KEY` header is answered `401` because authentication runs first. Cross-origin browser access does not work; the same-origin proxy is required.

## Error responses

| Situation                                        | Status | Body                                                                           | Fixture                                                            |
| ------------------------------------------------ | ------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Missing or wrong API key                         | 401    | empty, `text/html`                                                             | `error-unauthorized.json`, `error-wrong-key.json`                  |
| Permission missing                               | 403    | `error_message: "Permission missing: <NAME>"` plus `error_details.stack_trace` | `restricted-consume.json`                                          |
| Validation or business rule                      | 400    | `{ "error_message": "..." }`                                                   | `booking-consume-insufficient.json`                                |
| Product id unknown or inactive                   | 400    | `Product does not exist or is inactive`                                        | `stock-product-not-found.json`                                     |
| Barcode unknown                                  | 400    | `No product with barcode <code> found`                                         | `stock-by-barcode-unknown.json`                                    |
| `GET /objects/{entity}/{id}` unknown id          | 404    | `Object not found`                                                             | `error-object-not-found.json`                                      |
| `PUT`/`DELETE /objects/{entity}/{id}` unknown id | 400    | `Object not found`                                                             | `object-update-missing.json`, `object-delete-again.json`           |
| Unknown or unexposed entity                      | 400    | `Entity does not exist or is not exposed`                                      | `error-unknown-entity.json`                                        |
| Unique or not-null constraint                    | 400    | raw SQLite message, e.g. `UNIQUE constraint failed: product_groups.name`       | `error-duplicate-name.json`, `error-product-missing-required.json` |
| Malformed JSON body                              | 400    | `Request body could not be parsed ...`                                         | `error-invalid-json-body.json`                                     |
| Unknown route under `/api`                       | 200    | empty `text/html`                                                              | `error-unknown-route.json`                                         |

Consequences for the client:

- Map by status first: 401 Unauthorized, 403 Forbidden (permission name from the message), 404 NotFound, 400 Validation with `error_message`, 5xx ServerError.
- "Not found" for products and barcodes arrives as 400. The stock read contracts map those two known messages to a typed NotFound; everything else stays Validation.
- `error_details` holds a PHP stack trace. Never show or log it.
- A 200 response that is not `application/json` is InvalidResponse (the unknown-route case).
- Constraint messages are SQLite text, not field codes. Field errors are derived from the column name in the message (`<table>.<column>`).

## Endpoints in the design's API section

Permission is the Grocy permission checked by 4.7.1 (`Permission missing` 403 when absent); "none" means any valid key. All verified on 4.7.1.

### Stock reads

| Method and path                                 | Request                                        | Response                                                                                                                                                                                                                                  | Permission       | Fixture                                                                 |
| ----------------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ----------------------------------------------------------------------- |
| GET `/stock`                                    | none                                           | array of current stock rows: `product_id`, `amount`, `amount_opened`, `amount_aggregated`, `best_before_date` (next due), `due_type`, `value`, `is_aggregated_amount`, nested `product`                                                   | none             | `stock.json`                                                            |
| GET `/stock/volatile`                           | optional `due_soon_days`                       | `due_products`, `overdue_products`, `expired_products` (stock rows), `missing_products` (`id`, `name`, `amount_missing`, `is_partly_in_stock`, `product`)                                                                                 | none             | `stock-volatile.json`, `stock-volatile-due-soon-30.json`                |
| GET `/stock/products/{id}`                      | none                                           | product details: `product`, `product_barcodes`, `stock_amount`, `stock_amount_opened`, `stock_value`, quantity units, `last_price`, `avg_price`, `next_due_date`, `location`, `last_shopping_location_id`, `default_shopping_location_id` | none             | `stock-product-details.json`, `stock-product-details-out-of-stock.json` |
| GET `/stock/products/{id}/entries`              | none                                           | stock entries: `id`, `stock_id`, `amount`, `best_before_date`, `purchased_date`, `open`, `opened_date`, `location_id`, `shopping_location_id`, `price`, `note`                                                                            | none             | `stock-product-entries.json`                                            |
| GET `/stock/products/{id}/locations`            | none                                           | amount per location                                                                                                                                                                                                                       | none             | `stock-product-locations.json`                                          |
| GET `/stock/products/by-barcode/{barcode}`      | none                                           | product details (as above)                                                                                                                                                                                                                | none             | `stock-by-barcode.json`; unknown: `stock-by-barcode-unknown.json` (400) |
| GET `/stock/barcodes/external-lookup/{barcode}` | optional `add`                                 | suggested product (`name`, `location_id`, `qu_id_purchase`, `qu_id_stock`, `__barcode`, `__image_url`); 200 with empty body when the plugin finds nothing                                                                                 | MASTER_DATA_EDIT | `external-lookup-unknown.json`, `external-lookup-not-found.json`        |
| GET `/objects/stock_log`                        | optional `query[]`, `order`, `limit`, `offset` | stock log rows: `id`, `transaction_id`, `correlation_id`, `stock_id`, `transaction_type`, `amount` (negative for consume), `spoiled`, `undone`, `undone_timestamp`, `location_id`, `user_id`, `row_created_timestamp`                     | none             | `stock-log.json`, `stock-log-query.json`                                |

### Bookings

Every booking returns 200 with an array of the stock log rows it created. Each row carries its booking `id` and the shared `transaction_id`. Amounts are in the product's stock unit.

| Method and path                                        | Request                                                                              | Response                                                          | Permission      | Fixture                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------ |
| POST `/stock/products/{id}/add`                        | `amount`, `best_before_date`, `price`, `location_id`, `shopping_location_id`, `note` | one `purchase` row                                                | STOCK_PURCHASE  | `booking-add.json`                                                                   |
| POST `/stock/products/{id}/consume`                    | `amount`, `spoiled`, `location_id`, `stock_entry_id` (a `stock_id`), `recipe_id`     | one `consume` row per stock entry touched                         | STOCK_CONSUME   | `booking-consume.json`, `booking-consume-spoiled.json`, `booking-consume-entry.json` |
| POST `/stock/products/{id}/open`                       | `amount`, `stock_entry_id`                                                           | `product-opened` rows                                             | STOCK_OPEN      | `booking-open.json`                                                                  |
| POST `/stock/products/{id}/transfer`                   | `amount`, `location_id_from`, `location_id_to`, `stock_entry_id`                     | `transfer_from` and `transfer_to` rows sharing a `correlation_id` | STOCK_TRANSFER  | `booking-transfer.json`                                                              |
| POST `/stock/products/{id}/inventory`                  | `new_amount`, `best_before_date`, `location_id`, `price`                             | `inventory-correction` rows; negative amount when lowering        | STOCK_INVENTORY | `booking-inventory-lower.json`, `booking-inventory-higher.json`                      |
| POST `/stock/bookings/{id}/undo`                       | none                                                                                 | 204                                                               | STOCK_EDIT      | `booking-undo.json`, `booking-undo-again.json`                                       |
| POST `/stock/transactions/{id}/undo`                   | none                                                                                 | 204; reverts every row of the transaction                         | STOCK_EDIT      | `transaction-undo.json`, `transfer-undo.json`, `transaction-undo-again.json`         |
| GET `/stock/bookings/{id}`, `/stock/transactions/{id}` | none                                                                                 | one row or the transaction's rows                                 | none            | `booking-get.json`, `transaction-get.json`                                           |

Booking errors (all 400 with `error_message`):

- Consume more than in stock, including nothing in stock: `Amount to be consumed cannot be > current stock amount (if supplied, at the desired location)` (`booking-consume-insufficient.json`, `booking-consume-out-of-stock.json`). The available amount is not in the response.
- Open more than unopened stock: `Amount to be opened cannot be > current unopened stock amount`.
- Transfer more than at the source: `Amount to be transferred cannot be > current stock amount at the source location`.
- Inventory equal to the current amount: `The new amount cannot equal the current stock amount`.
- Amount 0 or less: `Amount can't be <= 0`.
- Undo of an unknown or already undone booking or transaction: `Booking does not exist or was already undone` or `This transaction was not found or already undone`.

Undoing a consume puts the amount back as a new stock entry with a new `id` (the `stock_id` is kept), so entry lists can change shape after an undo (`test/contract/bookings.contract.test.ts`).

The client wraps bookings in `sendBooking` (`src/app/api/grocy/bookings.ts`): when Grocy rejects a consume, open or transfer for insufficient stock it reads the product (or the amount at the location) and returns a typed `InsufficientStock` error with the available amount (R-TX-4).

### Shopping list

| Method and path                                                                                 | Request                                                       | Response | Permission                | Fixture                            |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | -------- | ------------------------- | ---------------------------------- |
| POST `/stock/shoppinglist/add-product`                                                          | `product_id`, `list_id` (default 1), `product_amount`, `note` | 204      | SHOPPINGLIST_ITEMS_ADD    | `shoppinglist-add-product.json`    |
| POST `/stock/shoppinglist/remove-product`                                                       | `product_id`, `list_id`, `product_amount`                     | 204      | SHOPPINGLIST_ITEMS_DELETE | `shoppinglist-remove-product.json` |
| POST `/stock/shoppinglist/add-missing-products`, `add-overdue-products`, `add-expired-products` | `list_id`                                                     | 204      | SHOPPINGLIST_ITEMS_ADD    | `shopping-list.contract.test.ts`   |
| POST `/stock/shoppinglist/clear`                                                                | `list_id`, `done_only`                                        | 204      | SHOPPINGLIST_ITEMS_DELETE | `shopping-list.contract.test.ts`   |

### Master data, users and system

| Method and path                              | Request                                          | Response                                                                              | Permission                                                        | Fixture                                                |
| -------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| GET `/objects/{entity}`                      | optional `query[]=field=value`, `order`, `limit` | array                                                                                 | none                                                              | `objects-*.json`, `object-list-filtered.json`          |
| GET `/objects/{entity}/{id}`                 | none                                             | object with `userfields`                                                              | none                                                              | `object-get.json`                                      |
| POST `/objects/{entity}`                     | entity fields                                    | `created_object_id` as a string                                                       | MASTER_DATA_EDIT (shopping list items: SHOPPINGLIST_ITEMS_ADD)    | `object-create.json`                                   |
| PUT `/objects/{entity}/{id}`                 | changed fields                                   | 204                                                                                   | as POST                                                           | `object-update.json`                                   |
| DELETE `/objects/{entity}/{id}`              | none                                             | 204                                                                                   | MASTER_DATA_EDIT (shopping list items: SHOPPINGLIST_ITEMS_DELETE) | `object-delete.json`                                   |
| GET `/system/info`                           | none                                             | `grocy_version.Version`, `ReleaseDate`, `php_version`, `sqlite_version`, `db_version` | none                                                              | `system-info.json`                                     |
| GET `/system/config`                         | none                                             | `CURRENCY`, `STOCK_BARCODE_LOOKUP_PLUGIN`, `FEATURE_FLAG_*` and other config          | none                                                              | `system-config.json`                                   |
| GET `/system/db-changed-time`                | none                                             | `changed_time`                                                                        | none                                                              | `system-db-changed-time.json`                          |
| GET `/user`                                  | none                                             | array with the key's user                                                             | none                                                              | `user.json`                                            |
| GET `/user/settings`, `/user/settings/{key}` | none                                             | all settings, or `value`; unknown key gives `value: null`                             | none                                                              | `user-settings.json`, `user-setting-unknown.json`      |
| PUT `/user/settings/{key}`                   | `value`                                          | 204                                                                                   | none                                                              | `user-settings-put.json`                               |
| GET `/users`, POST `/users`                  | user fields                                      | list, or 204                                                                          | USERS_READ, USERS_CREATE                                          | `users-list.json`, `user-create.json`                  |
| GET, PUT `/users/{id}/permissions`           | PUT `permissions: [ids]`                         | list, or 204                                                                          | ADMIN                                                             | `user-permissions-*.json`, `permission-hierarchy.json` |

Entities Provender uses (`products`, `product_groups`, `locations`, `shopping_locations`, `quantity_units`, `quantity_unit_conversions`, `product_barcodes`, `shopping_lists`, `shopping_list`, `stock_log`) are exposed. `api_keys` is not exposed for listing, reading or creating (`api-key-create-via-objects.json`, `error-api-keys-listing.json`).

`DELETE /objects/{entity}/{id}` does not check references: deleting the location that seeded products use returned 204 and left the products pointing at a missing location (observed while probing for PROVE-20; the environment was reset afterwards). The confirmation for deleting master data (P5) must look up dependants itself before deleting. Creating a product needs at least `name`, `location_id`, `qu_id_stock` and `qu_id_purchase`; the client also sends `qu_id_consume` and `qu_id_price` equal to the stock unit. Duplicate names, barcodes and conversions fail with SQLite constraint messages that the client turns into field errors (`fieldErrorFrom`).

Recipes, chores, batteries and tasks endpoints exist in `openapi.json`; they are verified with their milestones.

## Answers to the open questions

The risk register in the tracker numbers these questions; the tracker was not available when this was written, so each answer is titled by its subject. Map them to Q2-Q5 and Q7 when recording them in the register.

**API key management for the current user.** Not possible through the API. `api_keys` is excluded from `/objects` for listing, reading and creating (`api-key-create-via-objects.json`, `error-api-keys-listing.json`), and the OpenAPI specification has no API key endpoints. Keys are created and revoked only in Grocy's web UI (`/manageapikeys`). My account must link to that page, the fallback the design already names.

**Undo: bookings or transactions, and the ids returned.** Every booking call returns the stock log rows it created, each with a booking `id` and a `transaction_id` (`booking-add.json`). One booking can create several rows: a consume spanning entries creates one row per entry, a transfer creates `transfer_from` and `transfer_to` rows (`booking-transfer.json`). Undoing one booking id leaves the other rows in place; undoing the `transaction_id` reverts all of them (`transfer-undo.json`, `stock-product-locations-after-transfer-undo.json`). Provender undoes by `transaction_id`. A second undo returns 400 (`transaction-undo-again.json`). Undo needs the STOCK_EDIT permission, separate from the booking permission (`restricted-undo-own-consume.json`).

**`/stock/volatile` shape and due soon days.** Shape in the table above. The endpoint does not read the user's `stock_due_soon_days` setting: it uses 5 days unless `due_soon_days` is passed, and `due_soon_days=0` also falls back to 5 (`stock-volatile-due-soon-30.json`; `StockApiController::CurrentVolatileStock`). `overdue_products` contains every product past its due date, including the expired ones (`due_type` 2), so Milk is in both lists (`stock-volatile.json`). Provender reads `stock_due_soon_days` from the user settings, passes it explicitly, and derives Overdue as overdue minus expired.

**User settings keys.** `GET /user/settings` returns all keys (`user-settings.json`). Keys Provender needs: `stock_due_soon_days` (default 5), `stock_default_consume_amount`, `stock_default_consume_amount_use_quick_consume_amount`, `stock_decimal_places_amounts`, `stock_decimal_places_prices_display`, `shopping_list_auto_add_below_min_stock_amount_list_id`, `product_presets_*`, `night_mode`. Values written with PUT come back as strings (`user-settings-after-put.json`). Settings need no permission (`restricted-user-settings.json`).

**Error response shape.** See Error responses above.

**Auth header name.** `GROCY-API-KEY` (`openapi.json`). A query parameter with the same name also works and must not be used.

**Behaviour with restricted permissions.** A user created through the API gets ADMIN by default (`user-permissions-reader-default.json`, server config `DEFAULT_PERMISSIONS`). With permissions reduced, reads still work (`restricted-read-stock.json`) and each write returns 403 naming the missing permission (`restricted-consume.json`, `restricted-purchase.json`, `restricted-create-object.json`, `restricted-shoppinglist-add.json`, `restricted-users-list.json`). A user with only STOCK_CONSUME can consume but cannot undo (`restricted-consume-permitted.json`, `restricted-undo-own-consume.json`). External barcode lookup needs MASTER_DATA_EDIT.

## Design assumptions that do not hold

| Assumption                                                     | Finding                                                            | Follow-up                                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Undo is available after every booking (R-TX-2, P5)             | Undo needs STOCK_EDIT; users with only booking permissions get 403 | Owner decision: hide Undo with a reason, or show the 403 message. Affects PROVE-29, PROVE-32, PROVE-43 |
| Insufficient stock error carries the available amount (R-TX-4) | The 400 message has no amount                                      | PROVE-19 reads the product's stock after this error to fill the typed error                            |
| Due soon follows the user's setting                            | `/stock/volatile` ignores the setting                              | PROVE-18 passes `due_soon_days` from user settings                                                     |
| Overdue and expired are separate lists                         | `overdue_products` includes expired                                | PROVE-18 derives Overdue as overdue minus expired                                                      |
| API keys can be listed, created and revoked in the app         | Not possible through the API                                       | My account links to Grocy's Manage API keys page (design fallback); confirm with the owner             |
| Unknown product or barcode is a 404                            | Grocy answers 400 with a message                                   | PROVE-17/18 map the two known messages to NotFound                                                     |
