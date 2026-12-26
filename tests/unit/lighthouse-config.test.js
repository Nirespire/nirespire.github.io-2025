const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
// The library behind Eleventy's built-in `slugify` filter, with its options:
// tag pages are published at `/tags/{{ tag | slugify }}/` (#530).
const slugify = (tag) => require('@sindresorhus/slugify').default(tag, { decamelize: false });

const repoRoot = path.join(__dirname, '..', '..');
const config = JSON.parse(fs.readFileSync(path.join(repoRoot, 'lighthouserc.json'), 'utf8'));

// Lighthouse CI audits a hardcoded list of URLs against the built `_site`.
// With `staticDistDir`, a URL that no longer exists is served as the 404 page
// rather than failing the run — the audit still reports healthy scores, so
// coverage disappears silently. These tests tie each configured URL back to the
// source file that produces it, and keep the assertions that caught the
// regressions in #371 from being dropped.

// Every tag some post declares in its front matter (`tags: ["a", "b"]`).
function postTags() {
  const blogDir = path.join(repoRoot, 'src', 'blog');
  const tags = new Set();
  for (const file of fs.readdirSync(blogDir).filter((f) => f.endsWith('.md'))) {
    const match = fs.readFileSync(path.join(blogDir, file), 'utf8').match(/^tags:\s*\[(.*)\]/m);
    if (match) for (const tag of match[1].matchAll(/"([^"]+)"/g)) tags.add(tag[1]);
  }
  return tags;
}

// The source files Eleventy could build an audited URL from: a post markdown
// file, a sibling template, or a directory-index template. A tag page comes
// from the paginated src/tags/tag.njk, at the tag's slug, but only while some
// post still carries the tag — otherwise there is no page and Lighthouse
// audits the 404.
function sourcesFor(url) {
  const slug = decodeURIComponent(new URL(url).pathname)
    .replace(/\/index\.html$/, '')
    .replace(/^\/|\/$/g, '');
  if (slug === '') {
    return [path.join(repoRoot, 'src', 'index.njk')];
  }
  const tag = slug.match(/^tags\/(.+)$/);
  if (tag) {
    return [...postTags()].some((t) => slugify(t) === tag[1])
      ? [path.join(repoRoot, 'src', 'tags', 'tag.njk')]
      : [];
  }
  return [
    path.join(repoRoot, 'src', `${slug}.md`),
    path.join(repoRoot, 'src', `${slug}.njk`),
    path.join(repoRoot, 'src', slug, 'index.njk'),
  ];
}

const urls = config.ci.collect.url;

test('every audited URL still has a source file', () => {
  for (const url of urls) {
    const candidates = sourcesFor(url);
    assert.ok(
      candidates.some((candidate) => fs.existsSync(candidate)),
      `lighthouserc.json audits ${url}, but none of ` +
        `${candidates.map((c) => path.relative(repoRoot, c)).join(', ')} exists — ` +
        `Lighthouse would audit the 404 page and report healthy scores`
    );
  }
});

test('a blog post page is among the audited URLs', () => {
  const postUrls = urls.filter((url) => /\/blog\/.+\/index\.html$/.test(new URL(url).pathname));
  assert.ok(
    postUrls.length > 0,
    'no post page in lighthouserc.json — post-layout regressions (cover banner, LCP) go unmeasured'
  );
});

// #478: tag pages (the most cover thumbnails outside /blog/) and /reads/ (the
// second-largest HTML document) went unaudited — the same blind spot #371
// slipped through.
test('a tag page and /reads/ are among the audited URLs', () => {
  const pathnames = urls.map((url) => new URL(url).pathname);
  assert.ok(
    pathnames.some((p) => /^\/tags\/[^/]+\/index\.html$/.test(p)),
    'no tag page in lighthouserc.json — tag-page regressions go unmeasured'
  );
  assert.ok(
    pathnames.includes('/reads/index.html'),
    'no /reads/ in lighthouserc.json — its document weight goes unmeasured'
  );
});

// The page-weight budgets, not just LCP and responsive images, must cover
// every audited URL. #532: the /blog/ entry silently lacked the stylesheet
// budget the general entry carried (trap 1 in decision 0002).
test('every audited URL is held to the image, stylesheet and document weight budgets', () => {
  const matrix = config.ci.assert.assertMatrix;
  for (const url of urls) {
    const pathname = new URL(url).pathname;
    const matching = matrix.filter((entry) =>
      new RegExp(entry.matchingUrlPattern).test(`http://localhost${pathname}`)
    );
    for (const audit of [
      'resource-summary:image:size',
      'resource-summary:stylesheet:size',
      'resource-summary:document:size',
    ]) {
      assert.ok(
        matching.some((entry) => entry.assertions[audit]?.[0] === 'error'),
        `${pathname} has no error-level "${audit}" budget`
      );
    }
  }
});

test('every audited URL is asserted on LCP and responsive images', () => {
  const matrix = config.ci.assert.assertMatrix;
  for (const url of urls) {
    const pathname = new URL(url).pathname;
    const matching = matrix.filter((entry) =>
      new RegExp(entry.matchingUrlPattern).test(`http://localhost${pathname}`)
    );
    assert.ok(matching.length > 0, `no assertMatrix entry matches ${pathname}`);
    for (const audit of ['largest-contentful-paint', 'image-delivery-insight']) {
      assert.ok(
        matching.some((entry) => audit in entry.assertions),
        `${pathname} has no "${audit}" assertion — the /blog/ regression in #371 went unseen ` +
          `precisely because that matrix entry lacked one`
      );
    }
  }
});

// #545: every tag page lazy-loaded its LCP image and CI stayed green — LCP was
// still under the warn line, and nothing asserted how the image was loaded.
// Unlike LCP's timing this is a pass/fail check on the markup, so it gates.
test('every audited URL hard-fails on a lazy-loaded LCP image', () => {
  const matrix = config.ci.assert.assertMatrix;
  for (const url of urls) {
    const pathname = new URL(url).pathname;
    const matching = matrix.filter((entry) =>
      new RegExp(entry.matchingUrlPattern).test(`http://localhost${pathname}`)
    );
    assert.ok(
      matching.some((entry) => entry.assertions['lcp-discovery-insight']?.[0] === 'error'),
      `${pathname} has no error-level "lcp-discovery-insight" assertion`
    );
  }
});

// #533: nothing asserted on JavaScript cost. /blog/ reached 329 ms of total
// blocking time unflagged, because main-thread work only showed through the
// warn-level performance score. Script bytes gate the PR; TBT is timing-based,
// so like LCP it only has to be asserted, at any level, on every URL.
test('every audited URL is asserted on script weight and total blocking time', () => {
  const matrix = config.ci.assert.assertMatrix;
  for (const url of urls) {
    const pathname = new URL(url).pathname;
    const matching = matrix.filter((entry) =>
      new RegExp(entry.matchingUrlPattern).test(`http://localhost${pathname}`)
    );
    assert.ok(
      matching.some((entry) => entry.assertions['resource-summary:script:size']?.[0] === 'error'),
      `${pathname} has no error-level "resource-summary:script:size" budget`
    );
    assert.ok(
      matching.some((entry) => 'total-blocking-time' in entry.assertions),
      `${pathname} has no "total-blocking-time" assertion — main-thread regressions go unseen`
    );
  }
});

test('scores are averaged over more than one run', () => {
  assert.ok(
    config.ci.collect.numberOfRuns > 1,
    'numberOfRuns must be > 1 — single-run scores flake on shared CI runners'
  );
});

// Accessibility, best-practices and SEO scores are near-deterministic for a
// static site (each is a pass/fail checklist, not a timing), so they gate the
// PR. Performance stays a warning: it is timing-based and flakes on shared
// runners. Like LCP above, a gate added to one assertMatrix entry and not the
// other silently exempts the URLs only the other matches.
test('every audited URL hard-fails on accessibility, best-practices and SEO', () => {
  const matrix = config.ci.assert.assertMatrix;
  for (const url of urls) {
    const pathname = new URL(url).pathname;
    const matching = matrix.filter((entry) =>
      new RegExp(entry.matchingUrlPattern).test(`http://localhost${pathname}`)
    );
    for (const category of ['accessibility', 'best-practices', 'seo']) {
      const key = `categories:${category}`;
      assert.ok(
        matching.some((entry) => entry.assertions[key]?.[0] === 'error'),
        `${pathname} has no error-level "${key}" assertion — a regression there would pass CI`
      );
    }
  }
});

// resource-summary:document:size counts *transfer* bytes, and the staticDistDir
// server gzips HTML at ~3.3x. The old 400/500 KB budgets therefore bound only at
// ~1.3-1.6 MB of raw HTML, and /blog/ grew to 332 KB raw unnoticed (#516, #517).
// Budgets are compressed bytes sized to current pages plus headroom; this keeps
// them from drifting back to raw-looking numbers.
const DOCUMENT_BUDGET_CEILING = 150000;
test('document budgets are sized in compressed bytes', () => {
  // An entry may only tighten one budget for some pages (tag images, #546);
  // the coverage test above already requires a document budget on every URL.
  for (const entry of config.ci.assert.assertMatrix) {
    if (!('resource-summary:document:size' in entry.assertions)) continue;
    const budget = entry.assertions['resource-summary:document:size'][1]?.maxNumericValue;
    assert.ok(
      typeof budget === 'number' && budget <= DOCUMENT_BUDGET_CEILING,
      `${entry.matchingUrlPattern}: document budget ${budget} exceeds ` +
        `${DOCUMENT_BUDGET_CEILING} — Lighthouse measures gzipped transfer, so that ` +
        `would only trip at roughly 3x the raw HTML (docs/decisions/0002-lighthouse-assertion-traps.md)`
    );
  }
});

// #594: Lighthouse 13 dropped these audits. LHCI still translates the old ids,
// but says it will stop, and the numbers changed unit (ms to bytes) with them.
test('no assertion names an audit Lighthouse has replaced', () => {
  const retired = ['lcp-lazy-loaded', 'uses-responsive-images'];
  const named = config.ci.assert.assertMatrix.flatMap((entry) => Object.keys(entry.assertions));
  assert.deepStrictEqual(
    named.filter((id) => retired.includes(id)),
    []
  );
});
