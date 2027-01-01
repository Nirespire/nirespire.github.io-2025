# Sanjay Nair - Personal Website

[![Build and Deploy](https://github.com/Nirespire/nirespire.github.io-2025/actions/workflows/deploy.yml/badge.svg)](https://github.com/Nirespire/nirespire.github.io-2025/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node Version](https://img.shields.io/badge/node-%5E24.8.0-brightgreen)](https://nodejs.org)
[![Playwright Tests](https://img.shields.io/badge/tested%20with-Playwright-45ba4b.svg)](https://playwright.dev/)
[![Built with 11ty](https://img.shields.io/badge/Built%20with-11ty-black)](https://11ty.dev/)
[![TailwindCSS](https://img.shields.io/badge/Styled%20with-Tailwind-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com)

## Overview

My personal website and blog, built with:

- **Static Site Generator**: [11ty (Eleventy)](https://www.11ty.dev/) for fast and flexible static site generation
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) v4, compiled and minified by the `@tailwindcss/cli`
- **Hosting**: GitHub Pages with custom domain configuration
- **Latest Reads**: Integration with Raindrop.io to display recently read articles
- **AI Assistance**: Developed with the help of AI coding tools, including
  GitHub Copilot and Anthropic's Claude (via Claude Code) for development
  assistance and content generation

## Setup

Node.js within the v24 line, v24.8.0 or higher (see `.nvmrc` and `engines` in
`package.json`), then:

```bash
npm install
```

Beyond dependencies, `npm install` also installs the version-controlled git hooks
and enables `rebase.updateRefs` for this repo (via `scripts/install-git-hooks.js`).

## Development

| Command          | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `npm run dev`    | Build CSS, serve on `localhost:8080`, watch and hot-reload    |
| `npm run build`  | Production build into `_site/`                                |
| `npm test`       | Playwright E2E suite (Chromium, Firefox, WebKit)              |
| `npm run verify` | Everything CI runs, in one command                            |

The full script reference — including the CSS, lint, format, unit-test and
content-sync scripts — is in [`CLAUDE.md`](./CLAUDE.md).

## Quality gates

`npm run verify` is the one definition of the checks; CI and the `pre-push` hook
both run it, so a green local run means a green CI run on the same code. What it
runs is in [`CLAUDE.md`](./CLAUDE.md#commands); hook details are in
[`.githooks/README.md`](./.githooks/README.md).

## Configuration

Everything below is set in GitHub → Settings → Secrets and variables → Actions.
Nothing here is required to build or run the site locally; unset values simply
switch the corresponding feature off.

| Name                  | Kind     | Purpose                                                                 |
| --------------------- | -------- | ----------------------------------------------------------------------- |
| `RAINDROP_TEST_TOKEN` | Secret   | Raindrop.io API token used by the daily "latest reads" sync              |
| `RAINDROP_SEARCH_TAG` | Variable | Raindrop tag to pull articles from (e.g. `to-share`)                     |
| `UMAMI_WEBSITE_ID`    | Variable | Turns on analytics. A variable, not a secret — the ID ships in page HTML |
| `UMAMI_SRC`           | Variable | Optional. Tracker script URL when self-hosting; must be `https:`         |
| `UMAMI_DOMAINS`       | Variable | Optional. Comma-separated hostnames the tracker may record               |

Analytics ([umami](https://umami.is), privacy-first and cookieless) is scaffolded
but **switched off by default**: with `UMAMI_WEBSITE_ID` unset the build emits no
tracker tag, no network calls, and an unchanged Content-Security-Policy. Only the
deploy build receives these variables, so local dev, Playwright, Lighthouse and PR
previews are never counted.

## Hosting and custom domain

The site is served by GitHub Pages from the `github-pages` environment, built and
deployed by `.github/workflows/deploy.yml` (Pages source: **GitHub Actions**).

The custom domain lives in **Settings → Pages → Custom domain** and must read
`sanjaynair.me`. The build copies `static/CNAME` to the site root so each deploy
re-pins it, but the field has to be populated once by a person — if Pages is ever
disabled and re-enabled, GitHub clears it, and until a deploy restores it the site
answers only on the `github.io` project URL.

Plain HTTP must redirect to HTTPS. Turn on **Settings → Pages → Enforce HTTPS**;
Cloudflare sits in front of Pages, so also turn on its **SSL/TLS → Edge
Certificates → Always Use HTTPS** (HSTS is optional, on the same page). Set the
repository's **Website** field to `https://sanjaynair.me` (the gear icon next to
**About**, or
`gh repo edit Nirespire/nirespire.github.io-2025 --homepage https://sanjaynair.me`).
The weekly "HTTPS redirect check" workflow fails while the redirect is missing or
the field is not `https://`.

## Stacked pull requests

When to stack and how is in the
[`stacked-pr` skill](./.claude/skills/stacked-pr/SKILL.md). Two repository
settings keep stacking working, both under **Settings → General → Pull
Requests**: **"Allow squash merging" off** (squashing a parent rewrites its commits
and orphans every branch above it) and **"Automatically delete head branches" on**
(so GitHub auto-retargets a child PR's base when its parent merges). The
[branch ruleset](#branch-ruleset) also allows only merge commits into `main`, so a
squash is refused there even if the setting drifts.

## Dependabot auto-merge

Minor and patch Dependabot PRs are approved automatically and queued to merge
once the checks pass (`.github/workflows/dependabot-automerge.yml`). Queuing them
needs **Settings → General → Pull Requests → "Allow auto-merge"** on, plus the
[branch ruleset](#branch-ruleset), which makes the PR checks required. Without
required checks a PR is already "clean" when it opens, so auto-merge would merge
it before CI has run; the workflow therefore leaves auto-merge off until the
base branch requires status checks. With either setting missing it logs a
warning instead of failing, and the PRs wait for a manual merge.

## Branch ruleset

`main`'s ruleset lives in [`.github/rulesets/main.json`](./.github/rulesets/main.json)
so it is reviewed like code. It requires a pull request (merge commits only), the
PR checks (`test`, `lighthouse` and both CodeQL `analyze` jobs), and blocks
deletion and force-pushes. Only a deploy key may bypass it, so the content-sync
workflows can keep pushing data commits to `main`. (GitHub does not accept its own
Actions app as a bypass actor on a personal repository.)

GitHub does not read the file; a person applies it, and again whenever it
changes. The key comes first, or the content-sync workflows can no longer push.

1. **Create the key**, once, on a computer with the `gh` CLI signed in:

   ```bash
   ssh-keygen -t ed25519 -N "" -C "content sync" -f sync-key
   gh repo deploy-key add sync-key.pub --allow-write --title "Content sync" -R Nirespire/nirespire.github.io-2025
   gh secret set SYNC_DEPLOY_KEY --env github-pages -R Nirespire/nirespire.github.io-2025 < sync-key
   rm sync-key sync-key.pub
   ```

2. **Import the ruleset**: in **Settings → Rules → Rulesets**, choose **New
   ruleset → Import a ruleset** and pick the file. Before saving, check that the
   bypass list shows **Deploy keys**. Or, from the root of an up-to-date
   checkout of `main`:

   ```bash
   gh api -X POST repos/Nirespire/nirespire.github.io-2025/rulesets --input .github/rulesets/main.json
   ```
3. Keep the older "Main old" ruleset. Rulesets stack, and it blocks deletion and
   force-pushes with no bypass at all. When re-importing, delete only the
   previous import, after the new one is saved.
4. Run **Actions → Branch ruleset drift → Run workflow**. It compares the rules
   and required checks, not the bypass list, so also confirm that the next
   content-sync commit reaches `main`.

The drift check also runs weekly and fails while `main` does not enforce the
file.

## Clone size and leftover branches

A default clone downloads every branch, so one old branch can undo the history
purge. `backup/pre-purge-2026-07-12` still holds the pre-purge history. Removing
it is optional, and deleting a branch cannot be undone once GitHub discards its
commits, so keep an offline copy first:

```bash
git fetch origin backup/pre-purge-2026-07-12
git bundle create ../pre-purge-2026-07-12.bundle origin/backup/pre-purge-2026-07-12
git bundle verify ../pre-purge-2026-07-12.bundle
git push origin --delete refs/heads/backup/pre-purge-2026-07-12
```

Keep the `pr-previews` **tag** and release: the PR preview workflow uses them.

To see what a fresh clone now costs:
`git clone --mirror <url> size-check && git -C size-check count-objects -vH`.

## Working in this repo

[`CLAUDE.md`](./CLAUDE.md) is the entry point to the detailed reference —
architecture, features, conventions and workflows — kept current for coding
agents. It stays short and points into `.claude/rules/` (guidance scoped to the
files it is about), `.claude/skills/` (procedures) and `docs/decisions/` (why a
guard exists). Mechanics live there; orientation and human-only setup live here.
When you add something, document it in one place, not both.
