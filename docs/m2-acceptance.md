# M2 acceptance: stock workflows

Evidence for milestone M2 (PROVE-47). Automated results are reproducible with the commands below; items marked pending need a device or the owner. Nothing here is owner approval.

## How to reproduce

- `npm run check:all`: format, lint, types, tool tests, unit tests with coverage, build, browser E2E with visual baselines in the Linux Playwright image, Android debug build.
- `npm run testenv:reset` then `npm run e2e:testenv`: flows against the disposable test Grocy (desktop-light and mobile-dark, one worker). Interaction counts are attached to each test as an `interactions` annotation.

Interactions are pointer activations counted by `e2e/support/interactions.ts`; typing a name or a search text and keyboard shortcuts are not counted.

## Targets

| Target                                                                    | Flow / screen                           | Evidence                                                                                                             | Measured                                                         | Platforms                              |
| ------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------- |
| W1 Consume 1 from the list                                                | a-stock, w-stock                        | `e2e/specs/stock.testenv.spec.ts` (W1 and W10)                                                                       | 1                                                                | web; Android list uses the same action |
| W3 Product action from the actions sheet or menu                          | a-actions, w-actions                    | `e2e/specs/product-actions.spec.ts` (W3)                                                                             | 1 from the open actions                                          | web, Android                           |
| W4 Act on due, overdue, expired and below-min items where they are listed | FA-attention, a-dash, w-dash, a-status  | `e2e/specs/m2-flows.testenv.spec.ts` (FA-attention), `e2e/specs/stock.testenv.spec.ts` (dashboard and status drawer) | 2 (open the card, Consume 1)                                     | web, Android                           |
| W5 Create a product group in place                                        | a-pform, w-pform, a-create-loc          | `e2e/specs/create-in-place.spec.ts` (W5), `e2e/specs/product-form.spec.ts` (W5 in the product form)                  | 2 plus the name, other values unchanged                          | web, Android                           |
| W6 Create a location in place                                             | a-create-loc, Transfer dialog           | `e2e/specs/create-in-place.spec.ts` (W6), `src/app/ui/transaction/transfer-inventory-dialog.spec.ts`                 | 2 plus the name                                                  | web, Android                           |
| W10 Undo a booking                                                        | a-snack, w-snack, journal               | `e2e/specs/stock.testenv.spec.ts` (W10 restores the Grocy amount, journal undo)                                      | Grocy amount restored, read through the API                      | web                                    |
| Find a product and book it                                                | FW-find-book, w-palette, a-search       | `e2e/specs/m2-flows.testenv.spec.ts` (FW-find-book), `e2e/specs/search.spec.ts`                                      | web 1 (Ctrl K is a key press), Android 2 (search bar, Consume 1) | web, Android                           |
| Book with details                                                         | FA-book-details, a-purchase, w-purchase | `e2e/specs/m2-flows.testenv.spec.ts` (FA-book-details)                                                               | 2 (Purchase, then the save button) with the product defaults     | web, Android                           |

The W definitions and their numeric targets are in the product brief, which is not in the repository. The counts above are the measured values; the owner confirms them against the brief.

## Data integrity and connection states

| State                                      | Evidence                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| S2 rejected key, unreachable, slow         | `e2e/specs/connection.testenv.spec.ts` (key revoked, proxy stopped, Grocy paused) |
| S3 offline read-only, failed row, conflict | `e2e/specs/connection.spec.ts`, `e2e/specs/conflicts.testenv.spec.ts`             |
| S4 duplicate barcode, no result            | `e2e/specs/conflicts.testenv.spec.ts`, `e2e/specs/search.spec.ts`                 |

## Accessibility

- Automated: axe runs in the unit tests of every M2 component and in the E2E flows above; no serious or critical violations.
- Keyboard (automated where possible): skip link first in tab order; menu drawer traps focus and returns it on Esc; Ctrl K / Cmd K opens search from any page, Up and Down move through results and actions, Enter activates, Esc closes and restores focus; dialogs close on Esc with focus returned to the trigger.
- Pending (owner): manual keyboard pass on every M2 screen and a TalkBack pass on a device.

## Pending

- Android emulator or device run of the same flows: the local AVD is PIN-locked (see the PROVE-28 entry in `plans/next-34-tasks-log.md`); needs an unlocked AVD or a physical device.
- Manual TalkBack and keyboard checklist, signed by the owner.
- Visual baseline review of every M2 screen with the owner (`e2e/specs/__screenshots__/`).
- Deviations to approve: listed per task under "Differences to confirm" in `plans/next-34-tasks-log.md` (PROVE-26, 30, 33 to 46).
