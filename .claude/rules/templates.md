---
paths:
  - "src/**/*.njk"
  - ".eleventy.js"
  - "src/_lib/**"
---

# Templates, filters and the Eleventy config

## Filters (`src/_lib/filters.js`)

Pure implementations registered in `.eleventy.js` — `wordcount`, `readingTime`,
`formatDate`, `split`, `jsonString`, `jsonValue`, `llmMarkdown`, `mentionsFor`,
`firstCoverUrl` —
kept separate so they are
unit-testable without a build (`tests/unit/eleventy-filters.test.js`).

**JSON-LD**: the Schema.org block in `base.njk` is JSON, so Nunjucks' HTML
autoescaping is the wrong escaper there and corrupts values (`Q&A` →
`Q&amp;A`). Every value inside it uses `| jsonString | safe`. The filter also
escapes `< > &` as `\uXXXX`, so a value can neither break the JSON nor close the
`<script>` early. Whole values in a `type="application/json"` data block (the
404 quotes) use `| jsonValue | safe`, the same escaping; `| dump` inside any
`<script>` fails `content-guards`.

**Feed dates**: `newestModified` gives the feed-level `<updated>` (#613).

## Images (`eleventyImageTransformPlugin`)

`.eleventy.js` runs `@11ty/eleventy-img` over rendered HTML: every `<img>`
becomes a `<picture>` with a webp + original-format `srcset` at the widths in
`scripts/image-budgets.js` (`IMAGE_WIDTHS` / `IMAGE_SIZES`), emitted to
`_site/assets/img/`.

- The plugin's default attributes add `loading="lazy"`, so anything above the
  fold must set `loading="eager"` itself.
- Per-image overrides use the plugin's attributes: `eleventy:widths` (the fixed
  192 px avatar; the `h-48` card covers on `/`, `/blog/` and tag pages, whose
  `sizes` follows each card's width, plus a 640w rung) and `eleventy:ignore` (remote webmention avatars, so a build
  never depends on fetching third-party images).
- Sources in `src/assets/images/` stay full size: `og:image`, `twitter:image`
  and the JSON-LD `image` are meta tags, not transformed, and need the original
  — which is why covers cannot simply be downscaled instead.
- `sharpOptions: { animated: true }` keeps every frame of the one animated GIF;
  sharp otherwise flattens it to a still (`animated-image-transform` test).

## Links

External links open in a new tab globally (`external-links.js`, from `base.njk`). A hardcoded
`target="_blank"` must still set `rel="noopener noreferrer"` itself
(`tests/unit/content-guards.test.js`).

## Tag URLs

Tag pages live at `/tags/{{ tag | slugify }}/`, and every tag link uses the
same filter; two tags with one slug fail the build (duplicate permalink).
Pre-#530 pages were published at the raw name (`/tags/machine%20learning/`).
`src/tags/tag-redirect.njk` keeps each such URL alive as a stub: it sets
`redirectTo`, which makes `base.njk` emit a meta refresh, point canonical,
`og:url` and the JSON-LD `url` at the target, and mark the page `noindex`.
Stubs are excluded from collections, so the sitemap lists only slugs.

## Content-Security-Policy (`base.njk`)

- **`script-src` has no `'unsafe-inline'`**: no inline script or `on*=`
  handler in any template (`.claude/rules/client-js.md`). `style-src` keeps it
  for the Ko-fi link's `style` attribute.
- **giscus** (`post.njk` embeds `giscus.app/client.js`, GitHub Discussions
  mapped by title) needs `https://giscus.app` in `script-src`, `style-src` (the
  client injects its own `default.css`), `connect-src` and `frame-src`.
  Dropping any one breaks comments, and a blocked stylesheet surfaces only as a
  console error — which Lighthouse best-practices fails on.
- **umami** analytics appends its origin to `script-src` + `connect-src` only
  when `analytics.enabled` (see `.claude/rules/content-sync.md`). Declarative
  events: `data-umami-event="share"` with `data-umami-event-network` on share
  links; `fork-on-github` and `sponsor-kofi` on the footer links.
- Any new third-party origin needs a CSP entry; check the console, not just the
  page.
- Blog search: `/blog/` inlines only titles and tags; post bodies are in
  `/blog/search-index.json` (`src/search-index.json.njk`), fetched on first
  use. Never inline the corpus again — `tests/contract.spec.ts` caps the
  listing's raw size (#516).

## Includes (`src/_includes/`)

- `layouts/` — `base.njk` (head, CSP, JSON-LD, theme, footer) and `post.njk`.
- `components/` — `webmentions.njk`.
- `macros/` — `breadcrumbs`, and `editorial_note`: the dated "Editor's note"
  aside on older posts. Import it, then
  `{% call editorial_note("Month YYYY") %}…{% endcall %}`.

## Output validity

`npm run lint:html` validates the built pages. It catches the defects Nunjucks
happily emits: a stray `/* ... */` inside a tag (a dozen junk attributes), a raw
`&` in copy, an `<img>` without `alt`, duplicate unnamed landmarks. One `<h1>`
per page (`tests/contract.spec.ts`).
