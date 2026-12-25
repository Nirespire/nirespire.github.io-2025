# CLAUDE.md

Personal site and blog served at `sanjaynair.me`: Eleventy 3 + Nunjucks +
Tailwind CSS v4 (`@tailwindcss/cli`), deployed to GitHub Pages. This file is the
always-loaded core. Detail lives where it applies: path-scoped rules in
`.claude/rules/` load when a matching file is read or edited, skills in
`.claude/skills/` load on demand, and the reasons behind guards sit in
`docs/decisions/`. `README.md` is the human landing page (see
[Documentation](#documentation)).

## Directory map

| Path                 | What                                                                   |
| -------------------- | ---------------------------------------------------------------------- |
| `src/`               | Eleventy input: pages, templates, content, assets                      |
| `src/blog/`          | Markdown posts; front matter validated at build (`blog.11tydata.js`)   |
| `src/_includes/`     | `layouts/` (`base.njk`, `post.njk`), `components/`, `macros/`          |
| `src/_data/`         | Data files, several written by the content-sync workflows              |
| `src/_lib/`          | Pure helpers: `filters.js`, `post-schema.js`, `load-env.js`            |
| `src/assets/css/`    | `styles.css` = source CSS **and** the whole Tailwind config            |
| `src/assets/js/`     | Client-side scripts (theme switcher, node graph, LLM copy, analytics)  |
| `src/assets/images/` | Full-size image sources (transformed at build, budgeted)               |
| `scripts/`           | Node scripts for CI and content sync                                   |
| `tests/`             | Playwright E2E specs (`*.spec.ts`) and Node unit tests (`tests/unit/`) |
| `static/`            | Copied to the site root (`CNAME`)                                      |
| `archive/`           | Frozen legacy pages served as-is (`archive/wedding/`)                  |
| `.github/`           | Workflows, the composite `setup-and-test` action, the branch ruleset   |
| `.githooks/`         | The `pre-push` hook (see `.githooks/README.md`)                        |
| `.eleventy.js`       | Eleventy config: filters, collections, image transform, passthrough    |
| `_site/`             | Build output (gitignored)                                              |

## Commands

```bash
npm run dev          # build + serve on :8080 + watch CSS — use this for development
npm run build        # production build → _site/ (build:css, then eleventy)
npm run verify       # everything CI runs; also the pre-push hook
```

- **Fast tier** (seconds, no build): `npm run lint` (`lint:fix`),
  `npm run typecheck` (strict `tsc` over `tests/**/*.ts` + `playwright.config.ts`),
  `npm run format:check` (`format` writes), `npm run test:unit` (`node --test`
  over `tests/unit/*.test.js`, coverage floors in `package.json`).
- **Build tier**: `npm run build`, then `npm run lint:html` (html-validate over
  `_site/`). `build:css` / `watch:css` compile Tailwind alone; `start` serves
  11ty without CSS; `serve:site` serves the built `_site/` as-is.
- **E2E tier**: `npm test` (Playwright: Chromium, Firefox, WebKit), `test:ui`,
  `test:debug`, `test:setup` (install browsers + deps). `CI=1 npm test` serves
  the existing `_site/`, so build first.
- **Ops** (normally run by Actions): `fetch-raindrop`, `send-webmentions`,
  `compress-images`, `capture-previews`.

`npm run verify` = lint → typecheck → format:check → test:unit → build →
lint:html → test. The PR and deploy workflows run it via
`.github/actions/setup-and-test`, and the `pre-push` hook runs the same command
with `CI=true`, so local and CI results never drift.

## Non-negotiables

Each names what enforces it.

1. **Never commit to `main`.** Branch (`feature/…`, `bug/…`; `chore/`, `test/`
   for tooling), conventional commits, PR. — `.github/rulesets/main.json`.
2. **`npm run verify` passes before every push**; `--no-verify` is
   discouraged. — `.githooks/pre-push`, `pr-test.yml`.
3. **Never edit generated or frozen files**: `src/assets/css/tailwind-built.css`
   and `_site/` (gitignored, rebuilt — edits are lost), `archive/` (vendored).
   — the build; review.
4. **Keep the repo small**: images within `scripts/image-budgets.js` (fix with
   `npm run compress-images`), no tracked file over 1.5 MB, no unreferenced
   image. History was purged once (`scripts/purge-history.sh`); do not
   re-introduce large blobs. — `image-budget`, `file-size-guard`,
   `unreferenced-images` unit tests.
5. **Colours come from theme tokens**, never fixed palette classes, and every
   text token clears WCAG AA in both themes. — `theme-tokens`,
   `theme-contrast` unit tests.
6. **JSON-LD values go through `| jsonString | safe`**; a hardcoded
   `target="_blank"` sets `rel="noopener noreferrer"`. — `eleventy-filters`,
   `content-guards` unit tests.
7. **Every workflow is documented, SHA-pinned and credential-free at
   checkout.** — `workflow-docs`, `workflow-credentials`,
   `workflow-install-timeouts` unit tests.
8. **Node 24**: `.nvmrc` pins CI; `package.json` engines `^24.8.0`, the floor
   `html-validate` supports; `@types/node` shares the major. Raise all together rather than live with
   `EBADENGINE`. — `engines`, `node-version` unit test.

## Working style

- **Split independent work into independent PRs** by default, without being
  asked: the smallest reasonable unit per PR, one category each (bug fixes,
  features, content, chores/tooling). This applies automatically once a plan is
  approved.
- **Stack only genuinely dependent work**: level 2 branches off level 1 and its
  PR targets level 1. The procedure is the `stacked-pr` skill
  ([`.claude/skills/stacked-pr/SKILL.md`](./.claude/skills/stacked-pr/SKILL.md));
  read it before restacking.
- Check the current branch with `git branch` before committing.
- **Any audit** (content, links, spelling, repo health, best practices) starts
  from the `audit` skill
  ([`.claude/skills/audit/SKILL.md`](./.claude/skills/audit/SKILL.md)), which
  holds the do-not-flag list.

## Where the detail lives

| When you read or edit…                                    | Loads                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------ |
| `src/**/*.njk`, `.eleventy.js`, `src/_lib/**`             | [`templates.md`](./.claude/rules/templates.md)               |
| `src/assets/css/**`, `src/**/*.njk`                       | [`css.md`](./.claude/rules/css.md)                           |
| `src/assets/js/**`                                        | [`client-js.md`](./.claude/rules/client-js.md)               |
| `src/blog/**`, `src/assets/images/**`                     | [`posts.md`](./.claude/rules/posts.md)                       |
| `scripts/**`, `src/_data/**`                              | [`content-sync.md`](./.claude/rules/content-sync.md)         |
| `tests/**`, `playwright.config.ts`, `lighthouserc.json`   | [`tests.md`](./.claude/rules/tests.md)                       |
| `.github/**`, `.githooks/**`                              | [`workflows.md`](./.claude/rules/workflows.md)               |

Decision records — why a guard exists, so it is not "simplified" away:

- [0001 — webmentions output is byte-stable](./docs/decisions/0001-webmentions-byte-stable.md)
- [0002 — Lighthouse assertion traps](./docs/decisions/0002-lighthouse-assertion-traps.md)
- [0003 — the review workflow skips bots](./docs/decisions/0003-review-workflow-skips-bots.md)
- [0004 — agent context layout](./docs/decisions/0004-agent-context-layout.md)

## Documentation

The agent docs (this file, `.claude/rules/`, `.claude/skills/`,
`docs/decisions/`) and `README.md` divide deliberately; preserve the split in
every change.

- **Agent docs own the mechanics**: architecture, features, commands,
  conventions, workflows, constraints. Put a new fact in the narrowest place
  that loads when it matters — the rule file whose `paths` cover the files it
  is about; this file only if it applies everywhere.
- **`README.md` is the human landing page**: what the project is, install and
  run, and the GitHub-UI configuration and repository settings only a person
  can hold. A feature earns a README mention only when a human must act outside
  the codebase, and then only the minimum needed to do it.
- **Never document the same fact in both.** Update the owner and cross-link.
- **Stay under budget**: `tests/unit/agent-docs.test.js` caps line counts,
  requires every rule's `paths:` to still match a tracked file, every skill to
  be well-formed, and every relative link to resolve. Extend by compressing,
  not appending.
