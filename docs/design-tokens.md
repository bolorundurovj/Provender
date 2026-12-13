# Design tokens and theming

All colours, type, radius, spacing, elevation and motion come from `src/styles/tokens` as CSS custom properties named `--pv-*`. Stylelint rejects raw colours anywhere else.

## Sources

- Colours: the `.lt` and `.dk` variable blocks of the approved Web and Android boards. `npm run design:tokens` reads `raw/Provender design.html` and writes the snapshot `test/fixtures/design/board-colors.json`; `scripts/design-tokens.test.mjs` compares every token with it and checks contrast (text roles 4.5:1, status colours and field outlines 3:1) in all four palettes.
- Type, radius, spacing and elevation: the Foundations board (Type; Shape, spacing and elevation). Motion: the board animations (Android 240 ms emphasized, web 200 ms ease-out), removed under `prefers-reduced-motion`.

## Platforms and themes

The root element carries `data-platform` (`web` or `android`, from Capacitor) and `data-theme` (`light` or `dark`). The web palette is the default; Android overrides the neutral surfaces with Material 3 surface containers and uses the Material 3 type scale in Roboto Flex. Status colours are the same on both.

`ThemeService` (`src/app/core/theme`) offers Light, Dark and System. System follows `prefers-color-scheme` and switches live without a reload. The choice is stored per device (`provender.theme` in local storage).

## Fonts

Inter and Roboto Flex variable fonts are bundled from `@fontsource-variable/inter` and `@fontsource-variable/roboto-flex` (SIL Open Font License 1.1). The licence texts are served with the app under `licenses/`.

## Reference page

`/dev/tokens` (development builds only) renders every token with a theme switch. `e2e/specs/tokens.spec.ts` holds its visual baselines for each viewport in light and dark.

Not yet implemented: Android dynamic colour (wallpaper palette, the boards' `.my` variant), which waits for a plugin decision.

## UI primitives

Presentational components in `src/app/ui`, styled for each platform through `data-platform` (web board and Android board sizes):

| Primitive              | Selector                           | Notes                                                                                                         |
| ---------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Button                 | `button[pvButton]`, `a[pvButton]`  | `filled`, `tonal`, `outlined`, `text`; web 36 px, 8 px radius; Android 40 px, full radius, 48 px touch target |
| Filter chip            | `button[pvChip]`                   | `selected` (aria-pressed, check icon), optional `count`                                                       |
| Status chip            | `pv-status-chip`                   | `status` (expired, overdue, dueSoon, belowMin) and optional `detail`; always icon, word and colour            |
| Product list row       | `pv-list-row`                      | Android rows 56-72 px; slots `[pvLeading]`, `pv-status-chip`, `[pvTrailing]`; emits `activate`                |
| Table                  | `.pv-table`, `.pv-table-scroll`    | web rows 44-52 px, tabular figures in `.pv-table__numeric`                                                    |
| Text and select fields | `pv-text-field`, `pv-select-field` | form controls with label, hint and error wired to `aria-describedby`                                          |
| Amount stepper         | `pv-stepper`                       | minus value plus, `min`, `max`, `step`, `unit`                                                                |
| Switch                 | `pv-switch`                        | `role="switch"` with label and supporting text                                                                |
| Segmented control      | `pv-segmented`                     | radiogroup with arrow-key navigation                                                                          |
| Empty state            | `pv-empty-state`                   | message, optional icon and actions                                                                            |
| Icon                   | `pv-icon`                          | paths from the approved boards                                                                                |

`/dev/components` (development builds) shows every primitive; add `?platform=android` for the Android variant. `e2e/specs/components.spec.ts` checks 48 px touch targets on Android, keyboard activation, axe and visual baselines.

## Overlays

Built on the Angular CDK overlay, focus trap and live announcer (`src/app/ui/overlay`):

- `OverlayService.open(component, { kind, label, data, trigger })` opens a `drawer` (480 px) or `wide-drawer` (680 px) from the right, a `menu` next to its trigger, a centred `dialog`, an Android bottom `sheet` or a `fullscreen` dialog. Content components inject `OVERLAY_HANDLE` to close with a result and `OVERLAY_DATA` for their input.
- Overlays form a stack. Esc closes only the top overlay. Each open overlay adds a history entry, so browser back and Android system back close the top overlay before navigating. On Android the shell listens to the system back button (`SYSTEM_BACK`, `@capacitor/app`): with an overlay open or on a page with a Back arrow it goes back in history, on another tab it returns to the Dashboard, and on the Dashboard it moves the app to the background. Focus moves to the first focusable element, is trapped inside and returns to the trigger on close.
- `SnackbarService.show({ message, undo })`: one at a time, 6 s, Undo runs once, announced politely. Web toast and Android snackbar styles come from the boards.
- `ConfirmService.confirm({ title, body, confirmLabel })` for destructive actions only; `body` states what else is affected. Grocy does not check references when deleting master data, so callers look up dependants first.
- Panels slide in with the motion tokens; reduced motion sets the duration to 0.

`/dev/overlays` (development builds, `?platform=android` for Android) exercises each overlay; `e2e/specs/overlays.spec.ts` covers stacking, Esc, back, focus, snackbar timing, reduced motion, axe and visual baselines.

## Create in place

`src/app/ui/create` lets a form create a missing related item without leaving it (G2, R-CIP-1, R-CIP-2). `CreateInPlace.select()` opens the selector (Android bottom sheet, web dialog) with search, options with a count and a check on the current one, and a first row Create “…” when the typed name has no match; for entities that only need a name it creates straight away, otherwise it opens the create dialog with the name filled in. `CreateInPlace.create()` opens the create dialog (name, plural name for quantity units, "This is a freezer" for locations). Both resolve to the new item and announce "<Noun> “<name>” created and selected"; the caller puts the id into its own form control, so nothing else in the form changes. On a Grocy error the dialog stays open with the message and the form is untouched. The Grocy side is `CreateAdapters` (`src/app/core/master-data`) for product groups, locations, stores, quantity units and shopping lists. `/dev/create` (development builds) shows the pattern.

## Web shell

`src/app/shells/web` frames every web page (board w-dash): a 248 px sidebar with the logo, the connected Grocy host, a search button (Ctrl K placeholder until the command palette, PROVE-44), the navigation groups Stock, Household, Scanning and Administration (`src/app/shells/navigation.ts`), an update notice slot (`[pvUpdateNotice]`), the account menu (My account, Users and permissions, Settings, Sign out) and the Light/Dark/System switch. The page header shows the route `title` and the actions a page hands over with `PageActions.show(template, destroyRef)` (`src/app/core/navigation`); the Android app bar shows the same actions. Below 820 px the sidebar becomes a menu drawer opened from a 56 px top bar; tables scroll horizontally inside `.pv-table-scroll`.

Every navigation entry has a lazily loaded route; pages not built yet use `PlaceholderPage`. A skip link leads to `#main-content`. The drawer navigates with `replaceUrl` and closes when navigation ends, so Back returns to the previous page in one step.

## Angular Material on Android

`@angular/material` 22.3.0 provides the Material 3 components used in the Android shell. `src/styles/_material.scss` generates a Material theme with Roboto Flex and then points every colour role the boards define (primary, containers, surfaces, outlines, inverse, scrim, error) at the `--pv-color-*` tokens, so Material components follow Light, Dark and System and the Android surface palette. Roles the boards do not define come from Material's azure palette.

On Android (`UI_PLATFORM`): `pv-text-field` and `pv-select-field` render outlined `mat-form-field`s, `pv-switch` renders `mat-slide-toggle`, and notifications use `MatSnackBar` (one at a time, 6 s, Undo once, polite). Buttons, chips, the navigation bar and the overlay panels keep the board styles; overlays stay on the CDK so Esc and system back close the top overlay first.
