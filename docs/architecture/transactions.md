# Decision: transaction coordinator

Status: proposed (PROVE-29), awaiting owner acceptance.

## Context

Every stock change must be accurate (P5, P8, R-TX-2, R-TX-5, N-REL-1): nothing may be shown as booked before Grocy confirms it, a double tap must not book twice, a booking that timed out must not be sent again blindly, and changes made on another device must not be overwritten silently.

## Decision

All stock-changing actions go through `TransactionCoordinator` (`src/app/core/transactions`). It wraps the framework-free `BookingCoordinator`, which integration tests run in Node.

1. **Refresh.** Before sending, it reads the product (`GET /stock/products/{id}`) and the newest stock log row for the product.
2. **Conflict.** When the caller passes the amount the user saw (`expectedAmount`) and Grocy now has another amount, the booking is not sent; the state is `conflict { expected, actual }` (States S3, "changed on another device"). The UI asks again with the new amount.
3. **Duplicate guard.** One booking per product and action can be in flight; a second submit returns `duplicate` and sends nothing.
4. **Send.** The booking goes through `sendBooking`, so insufficient stock becomes a typed error with the available amount.
5. **Outcome.** `saved` only when Grocy returned the stock log rows. Definite errors (validation, permission, insufficient stock) are `failed` with `retryable: false`.
6. **Ambiguous outcome.** On a network error, timeout or cancel after sending, it reads the product's stock log. A new, not undone row of the booking's type after the baseline row means Grocy did book it: `saved`. No such row: `failed` with `retryable: true`. If the log cannot be read: `uncertain`, and the UI asks the user to check rather than retrying.
7. **Undo.** `undo(bookingId)` undoes the whole Grocy transaction (all rows, see [Grocy API](grocy-api.md)); success marks the booking `undone`, failure leaves it unchanged and returns Grocy's reason.
8. **State and events.** `bookings`, `pending` and `needsAttention` are signals; `onChange` notifies stores (PROVE-31) after a saved booking or an undo so they refresh the affected product.
9. **Multi-step workflows.** `Workflow` runs named steps in order, passes results forward, stops at the first failure, resumes from the failed step without repeating done steps, refuses to run twice at once, and for a step that failed ambiguously calls its `reconcile` check before running it again (for example, look up the product by name before creating it a second time).

## Consequences

- A booking made on another device between the baseline read and the reconcile read can be mistaken for ours after a timeout; the window is a few seconds and the journal shows the truth.
- Users without Grocy's STOCK_EDIT permission can book but not undo (see [Grocy API](grocy-api.md)); the undo failure is reported, not hidden.

## Stock store (PROVE-31)

`StockStore` (`src/app/core/stock`) is the single source of stock state for the dashboard, stock overview, product page and search. It loads `/stock`, `/stock/volatile` (with the user's due soon days, limited on the client because Grocy treats 0 as 5), product groups and locations; derives one status per product; filters by text, status and location; groups by product group. It refreshes on demand (pull to refresh), when the app returns to the foreground after 30 s, and for the affected product after every coordinator booking or undo, without reloading everything. `snapshot()` and `restore()` keep the last overview for offline reading (PROVE-26); restored data is marked stale and keeps its time.
