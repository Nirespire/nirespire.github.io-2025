import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Contract tests over the built site. They read _site/ straight from disk, so
// they cover every page the build emits — not the handful of routes the
// browser specs visit — and they need no browser: they run under one project
// only. The E2E web server builds _site/ before any test starts (`npm run dev`
// locally; under CI, `verify` has just built it).
//
// The checks are plain string/regex reads of the generated markup, which is
// enough for these structural facts and keeps the suite at well under a
// second. Each one guards a class of defect no other gate catches:
// html-validate checks well-formedness, axe checks a curated list of pages, and
// neither counts headings, resolves links or compares the CSP with what a page
// actually loads.

const SITE = path.join(process.cwd(), '_site');
const ORIGIN = 'https://sanjaynair.me';

interface Page {
  file: string;
  url: string;
  html: string;
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

// Every built file outside the wedding archive, which is frozen, vendored
// markup served as-is.
function siteFiles(): string[] {
  return walk(SITE).filter((file) => !file.startsWith(path.join(SITE, 'archive')));
}

function loadPages(): Page[] {
  return siteFiles()
    .filter((file) => file.endsWith('.html'))
    .map((file) => {
      const rel = path.relative(SITE, file).split(path.sep).join('/');
      const url = '/' + rel.replace(/(^|\/)index\.html$/, '$1');
      return { file: rel, url, html: fs.readFileSync(file, 'utf8') };
    });
}

// Resolve a site-relative path the way GitHub Pages does: the file itself, or
// a directory's index.html.
function resolves(urlPath: string): boolean {
  const decoded = decodeURIComponent(urlPath);
  const target = path.join(SITE, decoded);
  if (!target.startsWith(SITE)) return false;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return true;
  return fs.existsSync(path.join(target, 'index.html'));
}

// Remove HTML comments, repeating until none remain so a comment split around
// another (`<!-<!-- -->-`) cannot leave a new `<!--` behind.
function stripComments(html: string): string {
  let previous: string;
  do {
    previous = html;
    html = html.replace(/<!--[\s\S]*?-->/g, '');
  } while (html !== previous);
  return html;
}

function attr(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match?.[1];
}

function tags(html: string, name: string): string[] {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];
}

// The page's meta CSP as directive -> sources.
function cspDirectives(url: string, html: string): Map<string, string[]> {
  const csp = tags(html, 'meta').find(
    (tag) => attr(tag, 'http-equiv') === 'Content-Security-Policy'
  );
  expect(csp, `${url} has a CSP`).toBeTruthy();
  return new Map(
    (attr(csp as string, 'content') ?? '')
      .split(';')
      .map((directive) => directive.trim().split(/\s+/))
      .filter((parts): parts is [string, ...string[]] => Boolean(parts[0]))
      .map(([name, ...sources]) => [name, sources])
  );
}

// A redirect stub (src/tags/tag-redirect.njk) keeps a moved URL alive with a
// meta refresh, because GitHub Pages cannot send a 301. Returns its target.
function redirectTarget(html: string): string | undefined {
  const refresh = tags(html, 'meta').find((tag) => attr(tag, 'http-equiv') === 'refresh');
  return refresh && /url=(\S+)/.exec(attr(refresh, 'content') ?? '')?.[1];
}

test.describe('Built site contract', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'reads _site/ from disk; the result does not depend on the browser'
  );

  let pages: Page[] = [];
  test.beforeAll(() => {
    pages = loadPages();
  });

  test('the build emitted the pages these checks read', () => {
    // Guards the guard: an empty or missing _site/ would pass every loop below.
    expect(pages.length).toBeGreaterThan(50);
    expect(pages.map((p) => p.url)).toEqual(expect.arrayContaining(['/', '/blog/', '/404.html']));
  });

  test('every page has exactly one <h1>', () => {
    for (const { url, html } of pages) {
      expect(tags(html, 'h1'), `${url} should have exactly one <h1>`).toHaveLength(1);
    }
  });

  test('every page has a title, a description and a canonical URL', () => {
    for (const { url, html } of pages) {
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1].trim();
      expect(title, `${url} <title>`).toBeTruthy();

      const description = tags(html, 'meta').find((tag) => attr(tag, 'name') === 'description');
      expect(
        description && attr(description, 'content')?.trim(),
        `${url} description`
      ).toBeTruthy();

      // A page is its own canonical; a redirect stub names its target
      // instead, which must exist, and keeps itself out of the index. The
      // error page names none (#598, below).
      if (url === '/404.html') continue;
      const target = redirectTarget(html);
      const canonicals = tags(html, 'link').filter((tag) => attr(tag, 'rel') === 'canonical');
      expect(canonicals, `${url} should have one canonical link`).toHaveLength(1);
      expect(attr(canonicals[0], 'href'), `${url} canonical`).toBe(
        new URL(target ?? url, ORIGIN).toString()
      );
      if (target) {
        expect(resolves(target), `${url} redirects to missing ${target}`).toBe(true);
        const robots = tags(html, 'meta').find((tag) => attr(tag, 'name') === 'robots');
        expect(robots && attr(robots, 'content'), `${url} robots`).toContain('noindex');
      }
    }
  });

  // #598: /404.html is directly reachable, so it must say not to index it.
  test('the error page is noindex and names no canonical URL', () => {
    const notFound = pages.find((page) => page.file === '404.html');
    expect(notFound?.html).toMatch(/<meta name="robots" content="noindex[^"]*">/);
    expect(notFound?.html).not.toContain('rel="canonical"');
  });

  test('every page embeds JSON-LD that parses and names the page', () => {
    for (const { url, html } of pages) {
      const blocks = [
        ...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
      ];
      expect(blocks, `${url} should have one JSON-LD block`).toHaveLength(1);
      let data: Record<string, unknown> = {};
      expect(() => (data = JSON.parse(blocks[0][1])), `${url} JSON-LD parses`).not.toThrow();
      expect(data['@context'], `${url} @context`).toBe('https://schema.org');
      expect(typeof data['@type'], `${url} @type`).toBe('string');
      expect(typeof data.name === 'string' && data.name.length > 0, `${url} name`).toBe(true);
    }
  });

  // #596: a second `reverse` put the 2018 posts first, so anything taking the
  // first N entries as the latest showed the oldest ones.
  test('the Atom feed lists the newest entry first', () => {
    const feed = fs.readFileSync(path.join(SITE, 'feed.xml'), 'utf8');
    const dates = feed
      .split('<entry>')
      .slice(1)
      .map((entry) => /<published>([^<]+)<\/published>/.exec(entry)?.[1] ?? '');
    expect(dates.length).toBeGreaterThan(1);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  // #613: the sitemap and feed reported the publication date of edited posts.
  test('the sitemap, feed and JSON-LD agree on when each post was modified', () => {
    const feed = fs.readFileSync(path.join(SITE, 'feed.xml'), 'utf8');
    const sitemap = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
    const lastmod = new Map(
      [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [
        m[1],
        m[2],
      ])
    );
    const entries = feed.split('<entry>').slice(1);
    expect(entries.length).toBeGreaterThan(20);
    const updated: string[] = [];
    for (const entry of entries) {
      const loc = /<id>([^<]+)<\/id>/.exec(entry)?.[1] ?? '';
      const stamp = /<updated>([^<]+)<\/updated>/.exec(entry)?.[1] ?? '';
      updated.push(stamp);
      const page = pages.find((p) => new URL(p.url, ORIGIN).toString() === loc);
      const modified = /"dateModified":\s*"([^"]+)"/.exec(page?.html ?? '')?.[1];
      expect(modified, `${loc} JSON-LD dateModified`).toBeTruthy();
      expect(lastmod.get(loc), `${loc} sitemap lastmod`).toBe(modified);
      expect(stamp.slice(0, 10), `${loc} feed updated`).toBe(modified);
    }
    const feedUpdated = /<updated>([^<]+)<\/updated>/.exec(feed.split('<entry>')[0])?.[1] ?? '';
    expect(feedUpdated.slice(0, 10)).toBe(updated.sort().at(-1)?.slice(0, 10));
  });

  // #567: the home and tag-page cards printed a `readingTime` data key that
  // nothing defines, so the label was silently missing.
  test('every post card shows a reading time', () => {
    const problems: string[] = [];
    let cards = 0;
    for (const { url, html } of pages) {
      if (url !== '/' && url !== '/blog/' && !/^\/tags\/.+/.test(url)) continue;
      for (const [card] of html.matchAll(/<article\b[\s\S]*?<\/article>/g)) {
        // Post cards only: the home page's Latest Reads are articles too.
        if (!/href="\/blog\/\d{4}-/.test(card)) continue;
        cards++;
        if (!/\d+ min read/.test(card)) problems.push(url);
      }
    }
    expect(cards).toBeGreaterThan(20);
    expect(problems).toEqual([]);
  });

  // #616: only the first card was eager, so a listing whose newest post had no
  // cover lazy-loaded its LCP image.
  test('no listing page lazy-loads its first cover image', () => {
    const lazy: string[] = [];
    let checked = 0;
    for (const { url, html } of pages) {
      if (url !== '/blog/' && !/^\/tags\/.+/.test(url)) continue;
      const cover = tags(html, 'img').find((img) => /\bh-48\b/.test(attr(img, 'class') ?? ''));
      if (!cover) continue;
      checked++;
      if (attr(cover, 'loading') !== 'eager' || attr(cover, 'fetchpriority') !== 'high') {
        lazy.push(url);
      }
    }
    expect(checked).toBeGreaterThan(5);
    expect(lazy).toEqual([]);
  });

  test('every <img> has an alt attribute', () => {
    for (const { url, html } of pages) {
      for (const img of tags(html, 'img')) {
        expect(attr(img, 'alt'), `${url}: ${img}`).not.toBeUndefined();
      }
    }
  });

  test('every internal link and asset reference resolves', () => {
    const missing: string[] = [];
    for (const { url, html } of pages) {
      const refs = [
        ...[...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((match) => match[1]),
        ...[...html.matchAll(/\ssrcset="([^"]+)"/g)].flatMap((match) =>
          match[1].split(',').map((candidate) => candidate.trim().split(/\s+/)[0])
        ),
      ];
      for (const ref of refs) {
        // Site-relative only: absolute URLs are external, `//` is
        // protocol-relative, and fragments/mailto/data need no file.
        if (!ref.startsWith('/') || ref.startsWith('//')) continue;
        const urlPath = new URL(ref, ORIGIN).pathname;
        if (!resolves(urlPath)) missing.push(`${url} -> ${ref}`);
      }
    }
    expect(missing).toEqual([]);
  });

  // #569: GitHub Pages answers /blog with a 301 to /blog/, so a link without
  // the slash costs a round trip and disagrees with the canonical URL.
  test('every internal page link has a trailing slash or a file extension', () => {
    const redirecting = new Set<string>();
    for (const { url, html } of pages) {
      for (const tag of tags(html, 'a')) {
        const href = attr(tag, 'href');
        if (!href || !href.startsWith('/') || href.startsWith('//')) continue;
        const { pathname } = new URL(href, ORIGIN);
        if (!pathname.endsWith('/') && !/\.[A-Za-z0-9]+$/.test(pathname)) {
          redirecting.add(`${url} -> ${href}`);
        }
      }
    }
    expect([...redirecting]).toEqual([]);
  });

  // /blog/ once inlined every post's full text for search: 332 KB of HTML, 96%
  // of it corpus (#516). The corpus now lives in /blog/search-index.json; this
  // keeps it from creeping back. Raw bytes, because Lighthouse's document budget
  // counts gzipped transfer and only trips at ~3x the raw size (#517).
  test('the blog listing stays light: no inline search corpus', () => {
    const blog = pages.find((p) => p.url === '/blog/');
    expect(blog, 'the build emitted /blog/').toBeTruthy();
    const { html } = blog as Page;
    expect(html, '/blog/ must not inline post bodies').not.toMatch(/\sdata-content=/);
    expect(Buffer.byteLength(html), '/blog/index.html raw bytes').toBeLessThan(150_000);
    const index = JSON.parse(fs.readFileSync(path.join(SITE, 'blog', 'search-index.json'), 'utf8'));
    expect(index.length, 'the search index has an entry per listed post').toBe(
      tags(html, 'article').length
    );
  });

  // #534: passing through all of src/assets/css shipped the uncompiled
  // Tailwind source next to the built stylesheet. Like `unreferenced-images`
  // for images, every stylesheet and script the build publishes must be
  // loaded by some page.
  test('every built stylesheet and script is referenced by a page', () => {
    const referenced = new Set(
      pages.flatMap(({ html }) =>
        [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)]
          .map((match) => match[1])
          .filter((ref) => ref.startsWith('/') && !ref.startsWith('//'))
          .map((ref) => decodeURIComponent(new URL(ref, ORIGIN).pathname))
      )
    );
    const assets = ['assets/css', 'assets/js'].flatMap((dir) =>
      walk(path.join(SITE, dir)).map(
        (file) => '/' + path.relative(SITE, file).split(path.sep).join('/')
      )
    );
    expect(assets.length).toBeGreaterThan(0);
    expect(assets.filter((asset) => !referenced.has(asset))).toEqual([]);
  });

  // #530: tag pages published at their raw names (/tags/machine%20learning/),
  // and URLs with spaces break when pasted as plain text. Pages are lowercase
  // slugs; asset filenames (eleventy-img hashes, imported post images) may
  // carry capitals but never anything that needs percent-encoding. Only the
  // redirect stubs left at the old tag URLs are exempt.
  test('every built path is URL-safe and every page path a lowercase slug', () => {
    const bad = siteFiles()
      .map((file) => path.relative(SITE, file).split(path.sep).join('/'))
      .filter((rel) => {
        if (rel.endsWith('.html')) {
          if (redirectTarget(fs.readFileSync(path.join(SITE, rel), 'utf8'))) return false;
          return !/^[a-z0-9._/-]+$/.test(rel);
        }
        return !/^[A-Za-z0-9._/-]+$/.test(rel);
      });
    expect(bad).toEqual([]);

    const sitemap = fs.readFileSync(path.join(SITE, 'sitemap.xml'), 'utf8');
    const tagLocs = [...sitemap.matchAll(/<loc>([^<]*\/tags\/[^<]*)<\/loc>/g)].map((m) => m[1]);
    expect(tagLocs.length, 'sitemap lists tag pages').toBeGreaterThan(1);
    expect(tagLocs.filter((loc) => /%20|\s/.test(loc))).toEqual([]);
  });

  // #563: every post shipped the same site-wide description.
  test('each page has its own meta description', () => {
    const seen = new Map<string, string>();
    for (const { url, html } of pages) {
      if (url === '/404.html' || redirectTarget(html)) continue;
      const meta = tags(html, 'meta').find((tag) => attr(tag, 'name') === 'description');
      const description = meta ? (attr(meta, 'content') ?? '') : '';
      expect(description, `${url} uses the fallback description`).not.toMatch(
        /^Software engineering leader based in Atlanta/
      );
      expect(seen.get(description), `${url} repeats a description`).toBeUndefined();
      seen.set(description, url);
    }
  });

  // #562: every post shipped an extra copy of its body in a hidden element
  // that nothing read.
  test('every hidden copy-source element has a button that reads it', () => {
    for (const { url, html } of pages) {
      for (const tag of tags(html, 'div')) {
        const id = attr(tag, 'id');
        if (!id || attr(tag, 'class') !== 'hidden') continue;
        expect(html, `${url}: #${id} is shipped but never read`).toContain(
          `data-copy-target="${id}"`
        );
      }
    }
  });

  // #561: the copy block is built from the pre-template source.
  test('the "Copy for LLM" Markdown holds no template tags', () => {
    const leaked: string[] = [];
    let blocks = 0;
    for (const { url, html } of pages) {
      const block = /<div id="llm-markdown-content"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1];
      if (block === undefined) continue;
      blocks++;
      const prose = block.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1/gm, '');
      if (prose.includes('{%')) leaked.push(url);
    }
    expect(blocks).toBeGreaterThan(20);
    expect(leaked).toEqual([]);
  });

  test('the CSP allows every external script and frame a page loads', () => {
    for (const { url, html } of pages) {
      const directives = cspDirectives(url, html);
      const checks: [string, string][] = [
        ['script', 'script-src'],
        ['iframe', 'frame-src'],
      ];
      for (const [element, directive] of checks) {
        for (const tag of tags(html, element)) {
          const src = attr(tag, 'src');
          if (!src || !/^https?:\/\//.test(src)) continue;
          const { origin } = new URL(src);
          expect(directives.get(directive), `${url}: ${directive} must allow ${origin}`).toContain(
            origin
          );
        }
      }
    }
  });

  // #529: script-src has no 'unsafe-inline', so the browser blocks inline
  // executable script. Ratchet both halves: the policy never regains it, and no
  // page ships script code it would block (it belongs in src/assets/js/).
  // JSON-LD and application/json blocks are data, which script-src does not
  // govern. tests/unit/content-guards.test.js checks the templates pre-build.
  test("script-src has no 'unsafe-inline' and no page needs it", () => {
    const DATA_TYPES = ['application/ld+json', 'application/json'];
    const problems: string[] = [];
    for (const { url, html: page } of pages) {
      expect(cspDirectives(url, page).get('script-src'), `${url} script-src`).not.toContain(
        "'unsafe-inline'"
      );
      // Comments are inert, and base.njk's JSON-LD comment mentions <script>.
      const html = stripComments(page);
      for (const tag of tags(html, 'script')) {
        if (attr(tag, 'src') !== undefined) continue;
        if (!DATA_TYPES.includes(attr(tag, 'type') ?? '')) problems.push(`${url}: inline ${tag}`);
      }
      // Attribute names only, so prose inside a value (the /blog/ search index
      // in data-content) cannot match.
      for (const tag of html.match(/<[a-z][\w-]*\b[^>]*>/gi) ?? []) {
        for (const [, name, dq, sq, bare] of tag.matchAll(
          /\s([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
        )) {
          const value = dq ?? sq ?? bare ?? '';
          if (/^on/i.test(name)) problems.push(`${url}: event handler ${name} in ${tag}`);
          if (/^\s*javascript:/i.test(value)) problems.push(`${url}: javascript: URL in ${tag}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
