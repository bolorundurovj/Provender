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
