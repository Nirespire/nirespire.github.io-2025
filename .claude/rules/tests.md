---
paths:
  - "tests/**"
  - "playwright.config.ts"
  - "lighthouserc.json"
  - ".htmlvalidate.json"
  - ".htmlvalidateignore"
---

# Test suites

## E2E (Playwright, `tests/*.spec.ts`)

- Runs on `localhost:8080` across Chromium, Firefox and WebKit. Specs are
  type-checked by `npm run typecheck` (`tsconfig.json`) — Playwright itself
  only strips types.
- Locally the web server is `npm run dev`. With `CI` set (CI and the pre-push
  hook) it is `serve:site`, serving the `_site/` that `verify` just built, with
  4 workers (the runners' vCPU count; serial E2E was ~75% of `verify`, #477).
  So `CI=1 npm test` needs a fresh `npm run build` first, or it tests stale
  output.
- `tests/contract.spec.ts` reads `_site/` from disk (no browser, one project):
  one `<h1>` per page, links resolve, the CSP covers what each page loads,
  page paths are lowercase slugs and no path needs percent-encoding. A
  redirect stub (meta refresh) is exempt from the path rule, and its canonical
  must be its target.

## Accessibility

- `tests/a11y.spec.ts` runs `@axe-core/playwright` on every main page plus a
  blog post and a tag page (each resolved from a listing, not hardcoded), and
  fails on any `serious` or `critical` WCAG 2.1 A/AA violation. Every page is
  scanned in **both themes** (`test.use({ colorScheme })`, which
  `theme-switcher.js` follows when no choice is stored). One theme proves
  nothing about the other: the palettes invert.
- `tests/a11y-all-routes.spec.ts` adds every route (sitemap + tag cloud + 404),
  both themes, Chromium only, 8 shards per theme (~50 s on 4 workers), with
  giscus blocked — its iframe placeholder fails contrast depending on load
  timing.
- **axe's blind spot**: `body` carries a `linear-gradient`, so axe files
  `color-contrast` as **incomplete**, not a violation, whenever it cannot
  resolve a flat background — on a post page it evaluates 6 of ~80 nodes. The
  suites inspect only `violations`, so contrast regressions pass them; the
  `theme-tokens` and `theme-contrast` unit tests are the real guard
  (`.claude/rules/css.md`).

## HTML validity (`npm run lint:html`)

`html-validate` over `_site/**/*.html`, config in `.htmlvalidate.json`,
`_site/archive/**` skipped via `.htmlvalidateignore`. Runs in `verify` after
`build`. Purely stylistic rules are off, plus `attribute-boolean-style`:
`eleventyImageTransformPlugin` re-serializes every page and emits `defer=""`,
which is not ours to restyle.

## Unit (`node --test tests/unit/*.test.js`)

Covers the scripts and data helpers, plus guards that exist because something
shipped broken:

- Repo weight: `image-budget`, `file-size-guard` (1.5 MB on any tracked file),
  `unreferenced-images`.
- Theme: `theme-tokens`, `theme-contrast`.
- Content: `content-guards`, `post-schema`, `generate-hallucinations` (checks
  the committed data file too), `custom-domain` (`static/CNAME`).
- Workflows: `workflow-docs`, `workflow-credentials`,
  `workflow-install-timeouts`, `workflow-concurrency`, `ruleset`
  (`.claude/rules/workflows.md`).
- Agent docs: `agent-docs` (CLAUDE.md budget, rule `paths:`, skills, links).
- **`lighthouse-config`** guards `lighthouserc.json`: every audited URL still
  resolves to a source file (`staticDistDir` serves a missing one as the 404
  page with healthy scores; a tag URL must be the slug of a tag some post
  still carries); a post, a tag page and `/reads/` are audited; every URL is
  asserted on LCP, TBT, `image-delivery-insight` and the
  image/script/stylesheet/document weight budgets and hard-fails on
  accessibility / best-practices / SEO and a lazy-loaded LCP image; scores average more than one run. The
  2019 GIF post is deliberately unaudited. Why these exact checks:
  `docs/decisions/0002-lighthouse-assertion-traps.md`.
