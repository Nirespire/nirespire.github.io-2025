---
paths:
  - "src/assets/css/**"
  - "src/**/*.njk"
---

# CSS, Tailwind and theme tokens

- `src/assets/css/styles.css` is the source CSS **and** the whole Tailwind v4
  config (CSS-first): `@theme inline` tokens, `@plugin`, and `source(none)`
  plus an explicit `@source` for `src/**/*.{html,njk,md,js}`. Prose in docs or
  tests can never add utilities to the shipped stylesheet — a class used
  anywhere outside `src/` is not generated.
- `src/assets/css/tailwind-built.css` is build output (gitignored). Never edit
  it; `npm run build:css` regenerates it.
- **Theme colours are CSS custom properties** (`--color-bg-main`,
  `--color-accent`, …): the `:root` (dark) and `html.light` palettes in
  `styles.css`, mapped to utilities by `@theme inline`.
  `src/assets/js/theme-switcher.js` toggles `html.light` and follows
  `prefers-color-scheme` when no choice is stored.
- **Use the tokens** (`text-text-secondary`, `border-border-subtle`,
  `text-accent`), never fixed palette colours (`text-gray-400`,
  `border-gray-200`): those stay put while the theme flips, which is how the
  post subtitle and byline shipped at 2.6:1 and 2.85:1.
  `tests/unit/theme-tokens.test.js` fails any `.njk` `class` naming one. A
  colour that genuinely must not follow the theme goes in that test's `ALLOWED`
  map **with its reason**; the map is itself checked for still being used.
- **Contrast is guarded by unit tests, not axe** (axe cannot resolve the body
  gradient — see `.claude/rules/tests.md`). `tests/unit/theme-contrast.test.js`
  computes WCAG ratios from the two palettes: every text token must reach 4.5:1
  on every surface token and both ends of the body gradient, in both themes.
  Changing a token means both palettes still have to pass.
