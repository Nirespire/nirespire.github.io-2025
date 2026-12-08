---
paths:
  - "src/assets/js/**"
---

# Client-side scripts (`src/assets/js/`)

- **`node-graph.js`** — the animated canvas background in the base layout.
  Honours `prefers-reduced-motion`, runs at 30 fps, and does not initialise
  until `load` + `requestIdleCallback`: sizing and painting the full-viewport
  canvas mid-load is real main-thread work inside the page-load window. It is
  not what makes `/blog/` slow — a control build with the script stripped
  scores the same; that page was bounded by its own DOM (an inline
  `data-content` search corpus, since moved out, #516).
- **`llm-copy.js`** — copy-to-clipboard and one-click "share to Claude /
  ChatGPT / Gemini" with pre-filled page content.
- **`analytics.js`** — `trackEvent()`, a helper that is a no-op when umami is
  absent. Used by `theme-switcher.js` (`theme-toggle`) and `llm-copy.js`
  (`copy-for-llm`). Declarative events live in the templates
  (`.claude/rules/templates.md`).
- **`theme-switcher.js`** — light/dark switching (`.claude/rules/css.md`).
- `scroll-to-top.js`, `dev-console.js` — small UI helpers.
