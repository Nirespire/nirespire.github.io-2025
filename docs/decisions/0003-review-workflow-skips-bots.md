# 0003 — The Claude review workflow skips bot-authored PRs

**Status:** in force. **Where:** the `if:` on the job in
`.github/workflows/claude-code-review.yml`, which carries the same reasoning as
a comment.

## Context

`claude-code-action` fails on a non-human actor unless it is listed in
`allowed_bots`. Allow-listing Dependabot would only change the error:
Dependabot-triggered runs read the *Dependabot* secret store rather than
Actions secrets, so `CLAUDE_CODE_OAUTH_TOKEN` arrives empty. The failing review
job blocked auto-merge on every Dependabot PR.

## Decision

The job runs only when `github.event.pull_request.user.type != 'Bot'`. A
skipped job reports as neutral and does not block
`dependabot-automerge.yml`; `verify` and Lighthouse still gate those PRs.

## Consequences

Do not drop the guard or "fix" it with `allowed_bots`. The `@claude` agent in
`claude.yml` must likewise never set `allowed_bots` or
`allowed_non_write_users` (`tests/unit/workflow-docs.test.js`).
