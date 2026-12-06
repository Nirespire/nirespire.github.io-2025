# 0004 — Agent context layout

**Status:** in force. **Guard:** `tests/unit/agent-docs.test.js`.

## Context

`CLAUDE.md` had grown to 456 lines. It is loaded into every agent session in
full, so a template tweak paid for workflow conventions, incident histories,
the stacked-PR procedure and audit exclusions, and important rules competed
with detail for attention.

## Decision

- `CLAUDE.md` keeps what applies everywhere: purpose, directory map, command
  tiers, non-negotiables (each naming what enforces it), working style, and
  pointers. It stays under a line budget.
- Detail moves to `.claude/rules/*.md`, each with a `paths:` frontmatter list,
  so it loads only when Claude reads or edits a matching file.
- Procedures become skills: `stacked-pr` (`disable-model-invocation: true`,
  because it rewrites and force-pushes branches) and `audit` (model-invocable,
  because it carries the do-not-flag list every audit needs; `CLAUDE.md` also
  points to it).
- The reasoning behind a guard lives in a decision record here and in a
  comment next to the code, not in always-loaded context.
- `README.md` stays the human landing page; the rule against documenting a
  fact in both places is unchanged.

## Consequences

A rule file whose `paths:` no longer match any tracked file would never load;
the unit test fails on that, on a malformed skill, on a broken relative link,
and on `CLAUDE.md` outgrowing its budget.
