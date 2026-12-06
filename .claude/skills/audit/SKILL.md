---
name: audit
description: Use for any audit or review of this repository — content audits, weekly content reviews, link/spelling/placeholder scans, repository or open-source health checks, best-practice reviews, performance or CI audits. Holds the findings the owner has ruled out, so they are never reported.
allowed-tools: Read, Grep, Glob, Bash(git *), Bash(npm run *), Bash(node *)
---

# Auditing this repository

## Do not flag

- **The contact email `email@sanjaynair.dev`** in `src/about.njk` ("Get in
  Touch") and `src/feed.xml.njk` (Atom feed `<author><email>`). It is the
  intentional published address; the `.dev` vs `.me` domain mismatch with the
  site URL is deliberate, not a bug.
- **Missing community health files** — `CONTRIBUTING.md`,
  `CODE_OF_CONDUCT.md`, `SECURITY.md`, `.github/ISSUE_TEMPLATE/`,
  `.github/PULL_REQUEST_TEMPLATE.md`. This is a personal website, not a
  community project; a PR adding them was proposed and intentionally closed
  (#263). Do not propose them again.

## How to report

- One finding per item, with evidence: file and line, the URL, the measured
  number, or the command and its output. No finding from memory.
- Check a finding against what already guards it (`.claude/rules/tests.md`
  lists the guard tests) — a guarded class of defect that still slipped through
  is a gap in the guard, and that is the finding.
- **Ratchet**: when a finding can be checked mechanically, its fix PR adds the
  check (a unit test, an html-validate rule, a Lighthouse assertion), so the
  same class of finding cannot come back.
