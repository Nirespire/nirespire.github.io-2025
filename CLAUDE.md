# CLAUDE.md

Guidance for Claude when working in this repository. This is the single source
of truth for agent context — keep it current. `README.md` is the human-facing
landing page and deliberately stays shallow; see [Documentation](#documentation)
for what belongs where.

## Commands

```bash
npm run dev          # build + serve + watch CSS (concurrently) — use this for development
npm run build        # production build → _site/ (build:css, then eleventy)
npm run start        # 11ty serve only (no CSS build/watch)
npm run serve:site   # serve the already-built _site/ as-is (what E2E uses under CI=true)
npm run build:css    # compile + minify Tailwind → src/assets/css/tailwind-built.css
npm run watch:css    # rebuild the stylesheet on change
npm test             # Playwright E2E tests (Chromium, Firefox, WebKit)
npm run test:ui      # Playwright with interactive UI
npm run test:debug   # Playwright in debug mode
npm run test:setup   # install Playwright browsers + system deps
npm run test:unit    # Node unit tests (node --test, tests/unit/*.test.js) + native coverage gate (floors in package.json)
npm run verify       # full CI suite (lint, typecheck, format check, unit, build, html, E2E) — also pre-push
npm run lint         # ESLint (lint:fix to autofix)
npm run typecheck    # tsc --noEmit (strict) over tests/**/*.ts + playwright.config.ts
npm run lint:html    # html-validate over _site/**/*.html (requires a build first)
npm run format       # Prettier write (format:check to verify only)
```

Content / ops scripts (normally run by GitHub Actions, runnable locally):

```bash
npm run fetch-raindrop         # Sync "latest reads" from Raindrop.io → src/_data/raindrop.json
npm run send-webmentions       # Send webmentions for new posts
npm run compress-images        # Resize/recompress images to the CI size budgets (scripts/image-budgets.js)
npm run capture-previews       # Render screenshots of changed pages (PR previews)
```

## Architecture

11ty (Eleventy) static site generator with Nunjucks templates and Tailwind CSS
(v4, via the `@tailwindcss/cli`). Deployed to GitHub Pages.

- `src/` — source files (templates, content, assets)
- `src/blog/` — markdown blog posts with YAML front matter, validated at build time:
  `blog.11tydata.js` registers `src/_lib/post-schema.js` as Eleventy's
  `eleventyDataSchema` (title, tags, `layout`, a `date` that matches the filename —
  js-yaml silently rolls `2018-13-45` over — and a `coverImage` that exists, with
  `coverImageAlt`). A bad post fails `npm run build` naming the file and fields.
- `src/_includes/layouts/` — Nunjucks layout templates (`base.njk`, `post.njk`)
- `src/_includes/components/` — reusable Nunjucks components (`webmentions.njk`)
- `src/_includes/macros/` — Nunjucks macros: `breadcrumbs`, and `editorial_note`
  (the dated "Editor's note" aside on older posts; import it, then
  `{% call editorial_note("Month YYYY") %}…{% endcall %}`)
- `src/_data/` — data files: `raindrop.json`, `webmentions.json` (+ `webmentions.js`), `hallucinations.json`, `quotes.json`, `analytics.js`
- `src/_lib/filters.js` — pure filter implementations registered in `.eleventy.js`
  (`wordcount`, `readingTime`, `formatDate`, `split`, `jsonString`), kept separate
  so they are unit-testable without a full build (`tests/unit/eleventy-filters.test.js`).
  `jsonString` encodes a value as a JSON string literal for the Schema.org JSON-LD
  block in `base.njk`: that block is JSON, so Nunjucks' HTML autoescaping is the
  wrong escaper there and corrupts values (`Q&A` → `Q&amp;A`). Use
  `| jsonString | safe` for every value inside it — the filter also escapes
  `< > &` as `\uXXXX`, so a value can neither break the JSON nor close the
  `<script>` early.
- `src/assets/css/styles.css` — source CSS and the whole Tailwind config (CSS-first:
  `@theme inline` tokens, `@plugin`, and `source(none)` + an explicit `@source` for
  `src/**/*.{html,njk,md,js}`, so prose in docs/tests can never add utilities to
  the shipped stylesheet — a class used anywhere else is not generated)
- `src/assets/js/` — client-side JS: `theme-switcher.js`, `node-graph.js`, `llm-copy.js`, `scroll-to-top.js`, `dev-console.js`, `analytics.js`
- `scripts/` — Node scripts for GitHub Actions: `fetch-raindrop`, `send-webmentions`, `fetch-webmentions`, `generate-hallucinations`, `capture-previews`, `preview-routes`, `resolve-changed-routes`, `install-git-hooks`, `compare-builds`, plus `compress-images` / `image-budgets` (image size budgets shared with the unit tests)
- `tests/` — Playwright E2E specs (`*.spec.ts`, type-checked via `tsconfig.json` — Playwright
  itself only strips types) and Node unit tests (`tests/unit/*.test.js`)
- `static/` — passthrough-copied to the site root; holds the `CNAME` for the custom domain
- `archive/` — frozen legacy pages served as-is (e.g. `archive/wedding/`)
- `.eleventy.js` — 11ty config (filters, collections, passthrough copy)
- `_site/` — generated output (gitignored)

## Key Features

- **Interactive node-graph background** — animated canvas background in the base
  layout (`src/assets/js/node-graph.js`). Honours `prefers-reduced-motion`, runs
  at 30 fps, and does not initialise until `load` + `requestIdleCallback`:
  sizing and painting the full-viewport canvas mid-load is real main-thread work
  inside the page-load window. It is not what makes `/blog/` slow, though — a
  control build with the script stripped scores the same there; that page is
  bounded by its own DOM (the `data-content` search index).
- **Responsive images** — `.eleventy.js` runs `eleventyImageTransformPlugin`
  (`@11ty/eleventy-img`) over rendered HTML, so every `<img>` becomes a
  `<picture>` with a webp + original-format `srcset` at the widths in
  `scripts/image-budgets.js` (`IMAGE_WIDTHS` / `IMAGE_SIZES`), emitted to
  `_site/assets/img/`. Sources in `src/assets/images/` stay full size —
  `og:image`, `twitter:image` and the JSON-LD `image` are meta tags, so they are
  not transformed and still need the original, which is why covers cannot simply
  be downscaled instead. Two things to know when adding an `<img>`: the plugin's
  default attributes add `loading="lazy"`, so anything above the fold must set
  `loading="eager"` itself; and per-image overrides use the plugin's own
  attributes — `eleventy:widths` (the fixed 192 px avatar) and `eleventy:ignore`
  (remote webmention avatars, so a build never depends on fetching third-party
  images).
- **LLM copy / share** — `src/assets/js/llm-copy.js` adds copy-to-clipboard and
  one-click "share to Claude / ChatGPT / Gemini" with pre-filled page content.
- **Hallucinations** — generated data feature: `scripts/generate-hallucinations.js`
  produces `src/_data/hallucinations.json` (regenerated via
  `.github/workflows/generate-hallucinations.yml`). Whatever the CLI prints is
  published verbatim on `/hallucination/`, so output is never trusted raw:
  `sanitizeHallucination` strips a leading `**Summary:**`-style label and
  `isValidHallucination` rejects agent preamble artifacts — tool-call markers,
  code fences, blockquotes, inline code, conversational openers ("This looks
  like a request for…", "Here's one:"), and references to the repo it is running
  in (absolute paths, `src/`-style paths, data/template filenames) — plus
  anything over `MAX_LENGTH` / `MAX_SENTENCES`. A rejected generation is retried, then falls back to the
  entry's previous good value rather than writing garbage. The same predicate
  guards the committed data file in `tests/unit/generate-hallucinations.test.js`,
  so a regression fails `npm run verify` instead of shipping.
- **Latest reads (Raindrop.io)** — `scripts/fetch-raindrop.js` syncs the 5 most
  recent bookmarks tagged `RAINDROP_SEARCH_TAG` into `src/_data/raindrop.json`,
  run daily (or on manual dispatch) by
  `.github/workflows/update-raindrop.reads.yml`. Needs `RAINDROP_TEST_TOKEN` (a
  repo *secret*) and `RAINDROP_SEARCH_TAG` (a repo *variable*). Raindrop is also
  the source of truth for per-read notes: commentary authored in the Raindrop
  app's note field syncs down as each item's `note` and renders as "My note"
  (markdown, via the `renderMarkdown` filter) on `/reads/` plus a teaser on the
  homepage.
- **Webmentions** — sent/received via `scripts/send-webmentions.js` /
  `fetch-webmentions.js` and `src/_data/webmentions.*`. `fetch-webmentions.js`
  must write **byte-stable** output: `update-webmentions.yml` commits whatever
  it produces and dispatches a full build + E2E + Pages deploy on any diff, so
  its `timestamp` records when `all` last *changed* (reused verbatim otherwise)
  rather than when the job last ran. Stamping it with `Date.now()` every run
  cost a no-op commit and a redeploy every single day — 51 of the 141 commits
  in the two months before it was fixed. Nothing reads `timestamp`;
  `tests/unit/fetch-webmentions.test.js` guards the invariant.
- **External links** open in a new tab globally (handled in `base.njk`); a
  hardcoded `target="_blank"` must still set `rel="noopener noreferrer"` itself
  (`tests/unit/content-guards.test.js`, which also requires `coverImageAlt` on
  every post that sets `coverImage`).
- **Comments (giscus)** — `post.njk` embeds `giscus.app/client.js` (GitHub
  Discussions, mapped by title). The CSP in `base.njk` allows `https://giscus.app`
  in `script-src`, `style-src` (the client injects its own `default.css`),
  `connect-src` and `frame-src`; dropping any one breaks comments, and a blocked
  stylesheet surfaces only as a console error — which Lighthouse best-practices
  now fails on.
- **Umami analytics** — privacy-first, cookieless. Gated at build time on
  `UMAMI_WEBSITE_ID` (a GitHub repo *variable*, not a secret — the ID is public):
  `src/_data/analytics.js` returns `{ enabled: false }` when it is unset, so no
  tracker tag and no CSP change appear in dev, E2E, Lighthouse, or PR preview
  builds. Only `.github/workflows/deploy.yml`'s build step receives it —
  deliberately not `npm run verify`. That rebuild is what ships, so
  `scripts/compare-builds.js` then gates the upload: same files as the tested
  build, byte-identical except exactly the umami CSP origin and tracker tag. Optional `UMAMI_SRC` (defaults to
  `https://cloud.umami.is/script.js`; a non-`https:` value disables analytics
  rather than weakening the CSP) and `UMAMI_DOMAINS` (defaults to
  `sanjaynair.me`). The CSP in `base.njk` appends the umami origin to
  `script-src` + `connect-src` only when enabled. Custom events: declarative
  `data-umami-event` attributes for share links (`share`, with
  `data-umami-event-network`) and the footer links (`fork-on-github`,
  `sponsor-kofi`), plus a `trackEvent()` no-op-safe helper in
  `src/assets/js/analytics.js` used by `theme-switcher.js` (`theme-toggle`) and
  `llm-copy.js` (`copy-for-llm`). To exercise the analytics-on path locally, put
  the same variables in a gitignored root `.env` and run `npm run build`.

## Key Constraints

- **Do not edit** `src/assets/css/tailwind-built.css` — it is generated by the build
- **Node 22** required (`.nvmrc` pins the CI version; `package.json` engines
  `^22.22.0`, the floor `html-validate` supports — raise both together when a
  dependency's `engines` outgrows them, rather than living with `EBADENGINE`)
- Theme colors use CSS custom properties (`--color-bg-main`, `--color-accent`, etc.) mapped to utilities by the `@theme inline` block in `styles.css`
- Light/dark theme switching handled by `src/assets/js/theme-switcher.js`
- **Keep the repo small** — image weight budgets (`scripts/image-budgets.js`)
  cover **both** `src/assets/images` and the wedding archive `archive/wedding/img`;
  bring a violating image within budget with `npm run compress-images`. A hard
  1.5 MB cap on **any** tracked file (`tests/unit/file-size-guard.test.js`) blocks
  stray large binaries — don't commit them; use an external host or release asset.
  Both are enforced via `test:unit` → `npm run verify` → pre-push + CI. The
  history was purged once with `scripts/purge-history.sh`; do not re-introduce
  large blobs.

## Testing

- **E2E** — Playwright specs in `tests/*.spec.ts`, run on localhost:8080 across
  Chromium, Firefox, and WebKit. Locally the web server is `npm run dev`; with
  `CI` set (CI and the pre-push hook) it is `serve:site`, serving the `_site/`
  that `verify` just built rather than rebuilding it twice, with 4 workers (the
  runners' vCPU count; serial E2E was ~75% of `verify`). So `CI=1 npm test`
  needs a fresh `npm run build` first, or it tests stale output.
- **Accessibility** — `tests/a11y.spec.ts` uses `@axe-core/playwright` against
  every main page and fails on any `serious` or `critical` WCAG 2.1 A/AA violation.
  Every page is scanned in **both themes** (`test.use({ colorScheme })`, which
  `theme-switcher.js` follows when no choice is stored) plus a blog post and a
  tag detail page, each resolved from a listing rather than hardcoded.
  `tests/a11y-all-routes.spec.ts` adds every route (sitemap + tag cloud + 404), both
  themes, Chromium only, in 8 shards per theme (~50 s on 4 workers), with giscus
  blocked — its iframe placeholder fails contrast depending on load timing. One theme
  proves nothing about the other: the palettes invert, so a color can clear AA
  against one background and fail against the other. Know axe's blind spot here:
  `body` carries a `linear-gradient`, and axe files `color-contrast` as
  **`incomplete`**, not a violation, whenever it cannot resolve a flat background
  — on a post page it evaluates 6 of ~80 nodes. The suite only inspects
  `violations`, so contrast regressions pass it. Two unit tests guard contrast
  instead: `theme-tokens` (below) keeps templates on the theme tokens, and
  `theme-contrast` computes WCAG ratios from the `:root` / `html.light` palettes
  in `styles.css` — every text token must reach 4.5:1 on every surface token and
  both ends of the body gradient, in both themes.
- **HTML validity** — `npm run lint:html` runs `html-validate` over the built
  `_site/**/*.html` (config in `.htmlvalidate.json`, `_site/archive/**` skipped
  via `.htmlvalidateignore` like the other vendored-archive exclusions). It runs
  inside `verify` **after** `build`, since it validates output rather than
  source. Purely stylistic rules are off, plus `attribute-boolean-style` —
  `eleventyImageTransformPlugin` re-serializes every page and emits `defer=""`,
  which is not ours to restyle. It is the gate for the defects Nunjucks will
  happily emit: a stray `/* ... */` inside a tag becomes a dozen junk attributes,
  a raw `&` in copy, an `<img>` without `alt`, duplicate unnamed landmarks.
- **Unit** — Node's built-in test runner (`node --test`) over `tests/unit/*.test.js`
  covers the scripts (e.g. `resolve-changed-routes`, `generate-hallucinations`) and
  repo-weight guards (`image-budget`, `file-size-guard`, and `unreferenced-images`,
  which fails on any file under `src/assets/images` that no source file names —
  the whole directory is passthrough-copied, so an unused image still ships). `lighthouse-config`
  guards `lighthouserc.json` itself: every audited URL still resolves to a source
  file (`staticDistDir` serves a missing one as the 404 page and reports healthy
  scores; a tag URL must be a tag some post still carries, `%20`-encoded), a
  post, a tag page and `/reads/` are all audited, every URL is asserted on LCP,
  `uses-responsive-images` and the image/document weight budgets and hard-fails
  on accessibility / best-practices / SEO, and scores are averaged over more
  than one run. The 2019 GIF post is deliberately unaudited (see `.gif` in
  `scripts/image-budgets.js`). `theme-tokens` fails any `.njk` whose
  `class` attribute names a fixed Tailwind palette color (`text-gray-400`,
  `border-gray-200`, …): those stay put while the theme flips, which is how the
  post subtitle and byline shipped at 2.6:1 and 2.85:1. Use the CSS-variable
  tokens instead (`text-text-secondary`, `border-border-subtle`, `text-accent`);
  a color that genuinely must not follow the theme goes in the test's `ALLOWED`
  map **with its reason**, and is itself checked for still being used.

## CI / Automation

`npm run verify` runs the full check suite — lint, typecheck, format check, unit tests,
production build, HTML validation, and Playwright E2E — in one command. It is the **single
source of truth** for CI: both the PR workflow and the deploy workflow run it
(via `.github/actions/setup-and-test`), and the `pre-push` hook
(`.githooks/pre-push`) runs the exact same command, so local results never
drift from CI.

```bash
npm run verify       # everything CI runs, in one go (also enforced pre-push)
```

The hook is enabled automatically on `npm install` (via the `prepare` script,
which sets `git config core.hooksPath .githooks`). Individual checks:

1. `npm run lint` — ESLint passes with no errors
2. `npm run typecheck` — strict `tsc` passes on the Playwright specs and config
3. `npm run format:check` — Prettier format check passes
4. `npm run test:unit` — Node unit tests pass
5. `npm run build` — clean build with no errors
6. `npm run lint:html` — `html-validate` passes on the build output
7. `npm test` — all Playwright tests pass

Hook behaviour (details in `.githooks/README.md`): it runs with `CI=true` so
Playwright applies the same settings as CI (a committed `test.only` fails
locally exactly as it would on GitHub); it is a no-op inside GitHub Actions, so
automated content-update pushes are never blocked; and it verifies whatever is
checked out once per `git push` invocation, not once per pushed ref. Bypass for
a single push with `--no-verify` (discouraged).

Workflows:

- `.github/workflows/deploy.yml` — on push to `main`: runs `verify` via
  `setup-and-test`, rebuilds with the analytics variables, checks that rebuild
  against the tested one (`compare-builds`), deploys to GitHub Pages. The custom domain is re-pinned every deploy by `static/CNAME` (copied to
  the site root by the `static` passthrough, guarded by
  `tests/unit/custom-domain.test.js`); the one-time repo setting behind it is in
  the [README](./README.md#hosting-and-custom-domain).
- `.github/workflows/pr-test.yml` — runs `verify` on every PR via the same
  composite action.
- `.github/workflows/lighthouse.yml` — Lighthouse CI on every PR. Thresholds
  live in `lighthouserc.json`: resource-weight budgets and the accessibility,
  best-practices and SEO scores (checklists, so near-deterministic) are hard
  errors; the performance score, LCP and `uses-responsive-images` are warnings
  (they are timing-based and flake on shared runners). Two traps that let #371 through: an assertion added to one
  assert-matrix entry and not the other silently exempts the URLs the other
  matches — `/blog/` had no LCP assertion at all; and `maxNumericValue` on an
  opportunity audit such as `uses-responsive-images` is **estimated millisecond
  savings**, not bytes, so a byte-sized number there asserts nothing. Actual
  image weight is gated by `resource-summary:image:size`.
  `tests/unit/lighthouse-config.test.js` guards both.
- `.github/workflows/pr-previews.yml` — renders screenshots of changed pages
  (`scripts/capture-previews.js` + `resolve-changed-routes.js`), uploads them as
  assets on a dedicated `pr-previews` GitHub Release (kept out of the git object
  store so they don't bloat the repo), and posts a sticky comment embedding them.
- `.github/workflows/codeql.yml` — CodeQL SAST (JS/TS + Actions) on push to main, PRs and weekly.
- `.github/workflows/update-raindrop.reads.yml` — daily Raindrop sync.
- `.github/workflows/update-webmentions.yml` — daily webmention fetch.
- `.github/workflows/generate-hallucinations.yml` — regenerates `hallucinations.json`.
- `.github/workflows/dependabot-automerge.yml` — approves minor/patch Dependabot
  PRs and queues them to auto-merge once the checks pass. Auto-merge needs repo
  settings only a human can flip (see [README](./README.md#dependabot-auto-merge));
  without them the job warns rather than failing every Dependabot PR.
- `.github/workflows/claude-code-review.yml` — Claude review on PRs, skipped for
  bot authors (`github.event.pull_request.user.type != 'Bot'`). Don't drop that
  guard: `claude-code-action` fails on a non-human actor unless it is in
  `allowed_bots`, and allow-listing alone would only change the error —
  Dependabot-triggered runs read the *Dependabot* secret store rather than
  Actions secrets, so `CLAUDE_CODE_OAUTH_TOKEN` arrives empty. A failing review
  job blocked auto-merge on every Dependabot PR; a skipped one does not.
- `.github/workflows/claude.yml` — the `@claude` agent: a mention in an issue
  (opened/assigned), issue/PR comment, review comment or review runs
  `claude-code-action` with read-only `contents`/`pull-requests`/`issues`,
  `actions: read` (CI results), `id-token: write`, a 30-min timeout and a
  per-thread non-cancelling `concurrency` group. Who can invoke it rests on the
  action's default write-access check on the actor — never add
  `allowed_non_write_users` or `allowed_bots` (`tests/unit/workflow-docs.test.js`
  fails on either, and on any workflow file this list does not name).

Every `uses:` in workflows is pinned to a full commit SHA with a `# vN` comment (Dependabot's `github-actions` ecosystem bumps both); never reintroduce a bare tag.
Every `actions/checkout` sets `persist-credentials: false`, so no token sits in
`.git/config` while `npm ci` runs dependency install scripts. Jobs that push
(the content-update workflows) authenticate git inside their push step only,
via `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`; guarded by
`tests/unit/workflow-credentials.test.js`.
Every CI `npx playwright install` (its `--with-deps` runs apt) is wrapped in
`timeout` with one retry — a stalled apt mirror once hung it until the job
timeout cancelled a main deploy; composite steps cannot take `timeout-minutes`.
Guarded by `tests/unit/workflow-install-timeouts.test.js`.

`main`'s branch ruleset is code: `.github/rulesets/main.json` (applied by a person,
see the [README](./README.md#branch-ruleset)). Renaming a PR job means updating its
required check there — `tests/unit/ruleset.test.js` fails on a required check no
`pull_request` job emits.

The PR workflows carry **no `branches:` filter**, deliberately — every level of a
stacked PR runs the same gates, not just the one based on `main`.

## Git Workflow

- **Never commit directly to `main`** — always create a feature or bug branch first
- Branch naming: `feature/description` or `bug/description`
- Use conventional commit format
- Check current branch with `git branch` before committing
- **Split independent work into independent PRs.** When a proposed plan
  addresses multiple distinct, self-contained issues, open a separate branch
  and pull request for each one rather than bundling them into a single PR —
  do this by default, without the user needing to ask. Prefer the smallest
  reasonable unit of change per PR, and group related changes by category
  (e.g. bug fixes, new features, content changes, chores/tooling) rather than
  mixing categories in one PR. This applies automatically once a plan is
  approved.

### Stacked pull requests

The rule above is about **independent** work and is unchanged. Stacking is for
**dependent** work: a change that cannot stand on its own because it builds on
another change that has not merged yet. Stack it rather than bundling it into
one oversized PR or blocking on the parent.

- **Only stack when there is a genuine dependency.** If the second change would
  make sense against `main` on its own, it is independent work — give it its own
  branch off `main` and its own PR.
- **Branch off the parent, not `main`.** Level 2 is created with
  `git checkout -b feature/b` while `feature/a` is checked out. Normal branch
  naming applies at every level.
- **Set each PR's base to its parent branch.** Only the bottom PR targets
  `main`. Getting this wrong makes the PR's diff include its parent's commits.
- **Restack from the tip.** `rebase.updateRefs` is enabled repo-locally by
  `scripts/install-git-hooks.js`, so a single `git rebase` from the topmost
  branch moves every intermediate branch ref. Never rebase the levels one by
  one. Push the result with `--force-with-lease`.
- **Merge bottom-up, never out of order.** After the bottom PR merges, rebase
  the remainder onto `main` and force-push — the resulting `synchronize` event
  is what re-runs CI against the new base.
- **Never squash-merge a PR that has children.** Squashing rewrites the parent's
  commits and orphans every branch above it.

**Create a stack**

```bash
git checkout main && git pull
git checkout -b feature/a          # level 1
# ...commit...
git checkout -b feature/b          # level 2 — branched off feature/a
# ...commit...
git push -u origin feature/a feature/b
```

Then open PR 1 (`feature/a` → `main`) and PR 2 (`feature/b` → `feature/a`).

**Amend a lower level** — check out the **tip** and rebase from there; every
descendant branch ref moves with it:

```bash
git checkout feature/b             # the tip, not the branch being edited
git rebase -i main                 # mark the target commit `edit`, amend, --continue
git push --force-with-lease origin feature/a feature/b
```

**Sync the whole stack onto an updated `main`** — again from the tip:

```bash
git fetch origin
git checkout feature/b
git rebase origin/main             # rebase.updateRefs moves feature/a too
git push --force-with-lease origin feature/a feature/b
```

**After the bottom PR merges** — rebase the remainder onto `main` and
force-push. The force-push fires a `synchronize` event, which re-runs CI against
the new base; a bare base retarget only fires `edited`, which the workflows do
not listen for:

```bash
git fetch origin
git checkout feature/b
git rebase origin/main
git push --force-with-lease origin feature/b
```

Two repository settings keep this working, both under **Settings → General →
Pull Requests**: **"Allow squash merging" off** and **"Automatically delete head
branches" on** (so GitHub auto-retargets a child PR's base when its parent
merges).

## Documentation

`CLAUDE.md` and `README.md` divide deliberately. Preserve that split in every
change to either file.

- **`CLAUDE.md` owns the mechanics** — architecture, features, commands,
  conventions, workflows, constraints. New technical detail goes here.
- **`README.md` is the human landing page** — what the project is, how to install
  and run it, the GitHub-UI configuration only a person can do, and the
  repository settings a person must hold in place. Standalone, but shallow.
- **Never document the same fact in both.** When a change touches something
  already described in the other file, update that file and cross-link — do not
  restate it.
- A new feature, integration, script, or workflow goes in `CLAUDE.md`. It earns a
  `README.md` mention only when a human must act outside the codebase (add a
  secret or variable, flip a repo setting, install a prerequisite), and then only
  the minimum needed to perform that action.
- **Keep `CLAUDE.md` dense.** It is loaded into every agent's context, so extend
  it by compressing and folding into an existing section rather than appending
  prose.

## Content Audit Guidance

When running content audits, weekly content reviews, or any link/spelling/placeholder
scans of this repo, **do not flag** the contact email `email@sanjaynair.dev` that
appears in `src/about.njk` ("Get in Touch") and `src/feed.xml.njk` (Atom feed
`<author><email>`). It is the intentional published address; the `.dev` vs
`.me` domain mismatch with the site URL is deliberate and not a bug.

When running repository audits, best-practice reviews, or open-source health
checks, **do not flag** the absence of community health files —
`CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`,
`.github/ISSUE_TEMPLATE/`, and `.github/PULL_REQUEST_TEMPLATE.md`. This is a
personal website, not a community-driven project; the owner has deliberately
decided these files are unnecessary for the level of outside contribution
expected here (a PR adding them was proposed and intentionally closed —
see #263). Do not propose adding them again.
