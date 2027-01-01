---
paths:
  - ".github/**"
  - ".githooks/**"
---

# CI, workflows and the pre-push hook

`npm run verify` is the single definition of "the checks". Both `pr-test.yml`
and `deploy.yml` run it through `.github/actions/setup-and-test`, and
`.githooks/pre-push` runs the same command.

**Hook** (details in `.githooks/README.md`): enabled on `npm install` by the
`prepare` script (`scripts/install-git-hooks.js` sets `core.hooksPath` and
`rebase.updateRefs`). It runs with `CI=true`, so Playwright behaves as in CI (a
committed `test.only` fails locally too); it is a no-op inside GitHub Actions,
so content-update pushes are never blocked; it verifies what is checked out
once per `git push`, not once per ref.

## Workflows

Every file in `.github/workflows/` must be named here —
`tests/unit/workflow-docs.test.js` fails otherwise (claude.yml went
undocumented for two months, #475).

- `.github/workflows/deploy.yml` — on push to `main`: `verify`, rebuild with the
  analytics variables, `scripts/compare-builds.js` checks that rebuild against
  the tested one, deploy to Pages. `static/CNAME` re-pins the custom domain
  every deploy (`tests/unit/custom-domain.test.js`); the one-time setting is in
  the [README](../../README.md#hosting-and-custom-domain).
- `.github/workflows/deploy-backstop.yml` — every six hours, dispatches
  `deploy.yml` if it has no run for `main`'s HEAD. A push or merge made with
  `GITHUB_TOKEN` starts no workflow (#544): a job that pushes must dispatch
  `deploy.yml` itself, and an auto-merge waits for this
  (`workflow-deploy-dispatch`).
- `.github/workflows/pr-test.yml` — `verify` on every PR.
- `.github/workflows/lighthouse.yml` — Lighthouse CI on every PR, thresholds in
  `lighthouserc.json`. Resource-weight budgets, `lcp-discovery-insight` and the
  accessibility, best-practices and SEO scores (near-deterministic) are errors;
  the performance score, LCP and `image-delivery-insight` are warnings
  (timing-based, flaky on shared runners). Since a warning cannot fail the
  check, `scripts/lighthouse-summary.js` writes each URL's scores, LCP and
  document size to the job summary and the reports upload as the
  `lighthouse-reports` artifact (#518). Before editing the assert matrix,
  read `docs/decisions/0002-lighthouse-assertion-traps.md`.
- `.github/workflows/pr-previews.yml` — screenshots of changed pages
  (`capture-previews.js` + `resolve-changed-routes.js`) in a read-only job; a
  second job, which runs no PR code, uploads them as assets of
  a dedicated `pr-previews` Release (out of the git object store), embedded in
  a sticky PR comment.
- `.github/workflows/codeql.yml` — CodeQL (JS/TS + Actions) on push to main,
  PRs and weekly.
- `.github/workflows/update-raindrop.reads.yml` — daily: send webmentions for
  the reads already published (recorded in `sent-webmentions.json`), then sync
  Raindrop.
- `.github/workflows/update-webmentions.yml` — daily webmention fetch; commits
  and redeploys on any diff, hence byte-stable output.
- `.github/workflows/generate-hallucinations.yml` — regenerates
  `hallucinations.json` on post pushes to `main`. It checks out `ref: main`
  (a queued run must start from the previous run's push) and aborts a
  conflicting rebase rather than retrying it (`workflow-push-main`, #513).
- `.github/workflows/dependabot-automerge.yml` — approves minor/patch
  Dependabot PRs and queues auto-merge, only if the base branch requires status checks. Needs repo settings
  only a person can flip ([README](../../README.md#dependabot-auto-merge));
  without them it warns rather than fails. Its merges deploy through
  `deploy-backstop.yml`.
- `.github/workflows/https-redirect.yml` — weekly: fails while
  `http://sanjaynair.me/` is not redirected to HTTPS, or the repository's
  Website field is not `https://` (a person's
  [settings](../../README.md#hosting-and-custom-domain)).
- `.github/workflows/ruleset-drift.yml` — weekly: fails while `main` does not
  enforce the ruleset file (`scripts/check-ruleset-drift.js`).
- `.github/workflows/claude-code-review.yml` — Claude review on PRs, skipped
  for bot authors (`github.event.pull_request.user.type != 'Bot'`). Keep that
  guard: `docs/decisions/0003-review-workflow-skips-bots.md`.
  Its prompt is inline; no workflow loads a plugin or marketplace, which
  nothing can pin (`workflow-pinned-tools`, #599).
- `.github/workflows/claude.yml` — the `@claude` agent: a mention in an issue
  (opened/assigned), issue/PR comment, review comment or review runs
  `claude-code-action` with read-only `contents`/`pull-requests`/`issues`,
  `actions: read`, `id-token: write`, a 30-min timeout and a per-thread
  non-cancelling `concurrency` group. Who can invoke it rests on the action's
  default write-access check — never add `allowed_non_write_users` or
  `allowed_bots` (`workflow-docs` fails on either).

## Conventions (each guarded by a unit test)

- Every `uses:` is pinned to a full commit SHA with a `# vN` comment
  (Dependabot's `github-actions` ecosystem bumps both); never a bare tag. One
  action, one SHA across workflows and `.github/actions/*`, and `dependabot.yml`
  must list each composite's directory — `"/"` scans only `workflows/`
  (`action-pins`, #512).
- Every `actions/checkout` sets `persist-credentials: false`, so no token sits
  in `.git/config` while `npm ci` runs install scripts. Jobs that push
  authenticate git inside their push step only, via
  `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`
  (`workflow-credentials`, #424).
- The content-sync jobs push over SSH with the `SYNC_DEPLOY_KEY` secret
  (`github-pages` environment), the only actor the ruleset lets past; without
  it they fall back to the token. A deploy-key push does start workflows, so
  the `deploy.yml` dispatch is for the fallback only (`workflow-push-main`).
- Every `npx playwright install` (its `--with-deps` runs apt) is wrapped in
  `timeout` with one retry — a stalled apt mirror once hung it until the job
  timeout cancelled a main deploy; composite steps cannot take
  `timeout-minutes` (`workflow-install-timeouts`, #476).
- A job that installs dependencies holds no write scope, except the
  content-sync jobs (`workflow-write-scopes`, #571).
- CLIs that only CI runs are pinned under `.github/tools/`, one directory each (exact version
  plus lockfile, `npm ci --prefix`), so Dependabot and its cooldown apply to
  them too (`workflow-pinned-tools`, #570).
- Every workflow declares `concurrency` (`workflow-concurrency`).
- PR workflows carry **no `branches:` filter**, deliberately: every level of a
  stacked PR runs the same gates.
- `main`'s ruleset is code: `.github/rulesets/main.json`, applied by a person
  ([README](../../README.md#branch-ruleset)). Renaming a PR job means updating
  its required check there — `tests/unit/ruleset.test.js` fails on a required
  check no `pull_request` job emits.
