---
paths:
  - "scripts/**"
  - "src/_data/**"
---

# Scripts and data files

`scripts/` holds Node scripts run by GitHub Actions (runnable locally):
`fetch-raindrop`, `send-webmentions`, `fetch-webmentions`,
`generate-hallucinations`, `capture-previews`, `preview-routes`,
`resolve-changed-routes`, `install-git-hooks`, `compare-builds`,
`lighthouse-summary`,
`compress-images` / `image-budgets` (budgets shared with the unit tests),
`purge-history.sh`. Unit tests in `tests/unit/` cover them; coverage floors are
in `package.json` `test:unit`.

## Data files (`src/_data/`)

`quotes.json` and `analytics.js` are hand-maintained. `raindrop.json`,
`webmentions.json` and `hallucinations.json` are committed by bots, and each
such push redeploys. `webmentions.js` drops any non-http(s) URL from that
untrusted third-party data before templates render it.

- **Hallucinations** — `scripts/generate-hallucinations.js` writes
  `src/_data/hallucinations.json` (via `generate-hallucinations.yml`). Whatever
  the CLI prints is published verbatim on `/hallucination/`, so output is never
  trusted raw: `sanitizeHallucination` strips a leading `**Summary:**`-style
  label, and `isValidHallucination` rejects agent preamble artifacts —
  tool-call markers, code fences, blockquotes, inline code, conversational
  openers ("This looks like a request for…", "Here's one:"), references to the
  repo it runs in (absolute paths, `src/`-style paths, data/template
  filenames) — plus anything over `MAX_LENGTH` / `MAX_SENTENCES`. A rejected
  generation is retried, then falls back to the entry's previous good value.
  The same predicate guards the committed file in
  `tests/unit/generate-hallucinations.test.js`.
- **Latest reads (Raindrop.io)** — `scripts/fetch-raindrop.js` syncs every
  bookmark tagged `RAINDROP_SEARCH_TAG` into `src/_data/raindrop.json`, daily or
  on dispatch (`update-raindrop.reads.yml`). The file grows without limit:
  `/reads/` lists them all, the homepage the latest 5. Needs
  `RAINDROP_TEST_TOKEN` (secret) and `RAINDROP_SEARCH_TAG` (variable). Raindrop
  is the source of truth for per-read notes: the app's note field syncs down
  as each item's `note` and renders as "My note" on `/reads/` plus a teaser on
  the homepage, through `renderUntrustedMarkdown` (`html: false`: a bot
  commits it unreviewed, so raw HTML in a note is escaped, #528).
- **Webmentions** — `send-webmentions.js` / `fetch-webmentions.js`,
  `src/_data/webmentions.*` and `sent-webmentions.json` (what has already been
  sent; sending follows deploy, so it runs before the Raindrop fetch). The
  sender saves after each link, stops starting links after its time budget, and
  leaves failures alone before retrying (30 days with no endpoint, else 7).
  `fetch-webmentions.js` must write **byte-stable**
  output: its `timestamp` records when `all` last changed, never `Date.now()`
  per run (`docs/decisions/0001-webmentions-byte-stable.md`). Guarded by
  `tests/unit/fetch-webmentions.test.js`.

## Analytics (`src/_data/analytics.js`)

Umami, privacy-first and cookieless, gated at build time on `UMAMI_WEBSITE_ID`
(a repo variable — the ID is public). Unset, it returns `{ enabled: false }`:
no tracker tag and no CSP change in dev, E2E, Lighthouse or PR previews. Only
`deploy.yml`'s rebuild receives it — deliberately not `npm run verify` — and
`scripts/compare-builds.js` then gates the upload: same files as the tested
build, byte-identical except exactly the umami CSP origin and tracker tag.
Optional `UMAMI_SRC` (default `https://cloud.umami.is/script.js`; a
non-`https:` value disables analytics rather than weakening the CSP) and
`UMAMI_DOMAINS` (default `sanjaynair.me`). To exercise the analytics-on path
locally, put the same variables in a gitignored root `.env`
(`src/_lib/load-env.js`) and run `npm run build`.
