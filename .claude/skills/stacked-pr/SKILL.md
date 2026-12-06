---
name: stacked-pr
description: Create, amend, restack or land a stack of dependent pull requests in this repo. Rewrites and force-pushes branches, so it runs only when invoked.
disable-model-invocation: true
allowed-tools: Bash(git *), Bash(gh *), Bash(npm run verify)
---

# Stacked pull requests

Independent work still gets its own branch off `main` and its own PR. Stacking
is for **dependent** work: a change that cannot stand on its own because it
builds on another that has not merged yet. Stack it rather than bundling it
into one oversized PR or blocking on the parent.

## Rules

- **Only stack on a genuine dependency.** If the second change would make sense
  against `main` on its own, it is independent — branch it off `main`.
- **Branch off the parent, not `main`.** Level 2 is created with
  `git checkout -b feature/b` while `feature/a` is checked out. Normal branch
  naming applies at every level.
- **Set each PR's base to its parent branch.** Only the bottom PR targets
  `main`; otherwise the PR's diff includes its parent's commits.
- **Restack from the tip.** `rebase.updateRefs` is enabled repo-locally by
  `scripts/install-git-hooks.js`, so one `git rebase` from the topmost branch
  moves every intermediate branch ref. Never rebase the levels one by one. Push
  with `--force-with-lease`.
- **Merge bottom-up, never out of order.** After the bottom PR merges, rebase
  the remainder onto `main` and force-push — the resulting `synchronize` event
  is what re-runs CI against the new base.
- **Never squash-merge a PR that has children.** Squashing rewrites the
  parent's commits and orphans every branch above it.

## Create a stack

```bash
git checkout main && git pull
git checkout -b feature/a          # level 1
# ...commit...
git checkout -b feature/b          # level 2 — branched off feature/a
# ...commit...
git push -u origin feature/a feature/b
```

Then open PR 1 (`feature/a` → `main`) and PR 2 (`feature/b` → `feature/a`).

## Amend a lower level

Check out the **tip** and rebase from there; every descendant ref moves with it:

```bash
git checkout feature/b             # the tip, not the branch being edited
git rebase -i main                 # mark the target commit `edit`, amend, --continue
git push --force-with-lease origin feature/a feature/b
```

## Sync the whole stack onto an updated `main`

```bash
git fetch origin
git checkout feature/b
git rebase origin/main             # rebase.updateRefs moves feature/a too
git push --force-with-lease origin feature/a feature/b
```

## After the bottom PR merges

Rebase the remainder onto `main` and force-push. The force-push fires a
`synchronize` event, which re-runs CI against the new base; a bare base
retarget only fires `edited`, which the workflows do not listen for:

```bash
git fetch origin
git checkout feature/b
git rebase origin/main
git push --force-with-lease origin feature/b
```

This depends on two repository settings a person holds; they are in the
README's "Stacked pull requests" section.
