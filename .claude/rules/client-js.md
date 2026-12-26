---
paths:
  - "src/assets/js/**"
---

# Client-side scripts (`src/assets/js/`)

- **All script code lives here.** The CSP's `script-src` has no
  `'unsafe-inline'`, so an inline `<script>`, an `on*=` attribute or a
  `javascript:` URL is silently blocked. Load a file with `<script src defer>`
  on the pages that need it (an absolute `/assets/js/…` path) and bind events
  from the script (`llm-copy.js` wires `button[data-copy-target]`). Guarded by
  `content-guards` (templates) and `tests/contract.spec.ts` (built pages).
- **`node-graph.js`** — the animated canvas background in the base layout.
  Honours `prefers-reduced-motion`, runs at 30 fps, and does not initialise
  until `load` + `requestIdleCallback`: sizing and painting the full-viewport
  canvas mid-load is real main-thread work inside the page-load window. It is
  not what makes `/blog/` slow — a control build with the script stripped
  scores the same; that page was bounded by its own DOM (an inline
  `data-content` search corpus, since moved out, #516).
- **`llm-copy.js`** — the "Copy for LLM" button: copies the post's Markdown
  to the clipboard.
- **`analytics.js`** — `trackEvent()`, a helper that is a no-op when umami is
  absent. Used by `theme-switcher.js` (`theme-toggle`) and `llm-copy.js`
  (`copy-for-llm`). Declarative events live in the templates
  (`.claude/rules/templates.md`).
- **`force-https.js`** — blocking, from `<head>`: sends a plain-HTTP visit to
  the live domain over to HTTPS while the server redirect is off (#592).
- **`theme-init.js`** — resolves the theme from `<head>`, blocking, before
  first paint; **`theme-switcher.js`** handles the toggle
  (`.claude/rules/css.md`). **`giscus-theme.js`** sends the theme to the
  comments frame.
- **Page scripts**: `external-links.js` (every page; skips the site footer,
  whose `rel="me"` links it must not rewrite), `blog-search.js`,
  `not-found-quote.js`, and `tag-fade.js` — loaded **without** `defer` right
  after the list, so it hides the posts before first paint.
- `scroll-to-top.js`, `dev-console.js` — small UI helpers.
