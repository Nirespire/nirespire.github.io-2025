# 0001 — Webmentions output is byte-stable

**Status:** in force. **Guard:** `tests/unit/fetch-webmentions.test.js`.

## Context

`update-webmentions.yml` runs daily, commits whatever
`scripts/fetch-webmentions.js` writes to `src/_data/webmentions.json`, and on
any diff dispatches a full build, three-browser E2E run and Pages deploy.

The file used to carry `timestamp: Date.now()`, so it differed on every run
even when webmention.io returned an identical list. Every day produced a
one-line no-op commit and a redeploy: 51 of the 141 commits in the two months
before the fix.

## Decision

`timestamp` records when `all` last **changed**. When the fetched list equals
the previous one, the previous `timestamp` is reused verbatim, the file stays
byte-identical, and the workflow's `git diff --staged --quiet` short-circuits
the commit and the deploy. Nothing in the site reads `timestamp`.

## Consequences

Any data file a content-sync workflow commits must be a pure function of its
upstream data: no run times, random ordering or non-deterministic
serialisation. Apply the same rule to new sync scripts.
