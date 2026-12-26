# 0002 — Lighthouse assertion traps

**Status:** in force. **Guard:** `tests/unit/lighthouse-config.test.js`.

## Context

A performance regression (#371) passed Lighthouse CI although
`lighthouserc.json` appeared to assert on it. Two properties of the config
format hid it, and a third hides page weight:

1. **Assert-matrix entries do not combine.** An assertion added to one
   `assertMatrix` entry and not the other silently exempts the URLs the other
   entry matches. `/blog/` had no LCP assertion at all.
2. **An audit's unit is its own.** `maxNumericValue` on the old opportunity
   audit `uses-responsive-images` was *estimated millisecond savings*, so a
   byte-sized number there asserted nothing. Lighthouse 13 replaced it with
   `image-delivery-insight`, whose value is *wasted bytes* (#594). LHCI
   translates a retired id but keeps the old number, so check the unit on every
   Lighthouse major.

3. **`resource-summary:*:size` counts transfer bytes.** The `staticDistDir`
   server gzips HTML (~3.3x), so a 400 KB document budget only tripped near
   1.3 MB of raw HTML; `/blog/` reached 332 KB raw (102 KB on the wire)
   without coming close (#516, #517).

Separately, with `staticDistDir` a URL that no longer exists is served as the
404 page and reports healthy scores, so deleting or renaming a page quietly
removes its coverage.

## Decision

- Every audited URL is checked by the unit test to resolve to a source file,
  and tag URLs to a tag some post still carries.
- Every URL must match a matrix entry that asserts LCP,
  `image-delivery-insight` and the weight budgets.
- Actual image weight is gated by `resource-summary:image:size`, not by the
  opportunity audit.
- Document budgets are compressed bytes sized to the pages plus headroom:
  60 KB generally (largest, `/reads/`, ~19 KB), 120 KB for `/blog/` (102 KB
  before #516). The unit test caps every document budget at 150 KB. Raw HTML
  bytes are deterministic, so a raw-size guard belongs in
  `tests/contract.spec.ts` (the `/blog/` cap from #516), not here.

## Consequences

When editing `lighthouserc.json`, change every matrix entry together, keep
byte budgets on `resource-summary:*`, and run `npm run test:unit`.
