---
paths:
  - "src/blog/**"
  - "src/assets/images/**"
---

# Blog posts and images

- **Front matter is validated at build time.** `src/blog/blog.11tydata.js`
  registers `src/_lib/post-schema.js` as Eleventy's `eleventyDataSchema`:
  non-empty `title`, a non-empty `tags` list, `layout: layouts/post.njk`, a
  `date` that matches the file name's date (js-yaml silently rolls `2018-13-45`
  over, so this also catches impossible dates), and a `coverImage` that exists
  in `src/assets/images/` together with `coverImageAlt`. A bad post fails
  `npm run build` naming the file and every bad field.
- `tests/unit/content-guards.test.js` also requires `coverImageAlt` wherever
  `coverImage` is set, and `rel="noopener noreferrer"` on any hardcoded
  `target="_blank"`.
- Older posts carry a dated "Editor's note": import the `editorial_note` macro,
  then `{% call editorial_note("Month YYYY") %}…{% endcall %}`. When a post gets
  one, or any other substantive edit, set `dateModified: YYYY-MM-DD` in its front
  matter; the JSON-LD, sitemap and feed fall back to `date` without it.
- **Images**: sources stay full size (meta tags need the original; the build
  generates responsive variants — `.claude/rules/templates.md`). Each must fit
  its budget in `scripts/image-budgets.js` (shared with
  `tests/unit/image-budget.test.js`, which also covers
  `archive/wedding/img`); bring one within budget with
  `npm run compress-images`. No tracked file may exceed 1.5 MB
  (`file-size-guard`) — use an external host or a release asset instead.
- **Every image must be referenced.** The whole `src/assets/images/` directory
  is passthrough-copied, so an unused image still ships;
  `tests/unit/unreferenced-images.test.js` fails on one.
- The 2019 post's animated `.gif` is a grandfathered exception (see `.gif` in
  `scripts/image-budgets.js`) and is deliberately not audited by Lighthouse; do
  not add more GIFs.
- A tag used by a post gets a page at `/tags/<slug>/` and a sitemap entry (see
  `.claude/rules/templates.md`). Tag URLs in `lighthouserc.json` must name a
  tag some post still carries.
