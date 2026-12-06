import { test, expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// a11y.spec.ts scans a curated list of pages in all three browsers. This spec
// scans *every* route the site publishes, in both themes, in Chromium only (a
// template regression is not browser-specific, and the curated suite already
// covers engine differences). A regression on any of the ~70 routes outside the
// curated list — one post's markdown, one tag page — is caught here.
//
// Routes are discovered at run time from what the server actually serves: the
// sitemap, plus every tag the tag cloud links to (the sitemap has not always
// listed tag pages). The work is split into fixed shards so the four CI workers
// share it instead of one test scanning ~80 pages serially.

const SHARDS = 8;
const THEMES = ['dark', 'light'] as const;
const FAILING_IMPACTS = ['critical', 'serious'];

async function discoverRoutes(page: Page, request: APIRequestContext): Promise<string[]> {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const routes = new Set(
    [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname)
  );

  await page.goto('/tags/');
  const tagPaths = await page
    .locator('#tagCloud a')
    .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname));
  for (const tagPath of tagPaths) routes.add(tagPath);

  routes.add('/404.html');
  return [...routes].sort();
}

async function scan(page: Page, route: string) {
  await page.goto(route);
  // Settle the theme transition before scanning (see a11y.spec.ts).
  await page.addStyleTag({
    content: '*, *::before, *::after { transition: none !important; animation: none !important; }',
  });
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations
    .filter((v) => FAILING_IMPACTS.includes(v.impact ?? ''))
    .map((v) => `${route}: ${v.id} (${v.impact}) — ${v.help}`);
}

for (const theme of THEMES) {
  test.describe(`Accessibility on every route (axe-core, ${theme} theme)`, () => {
    test.skip(({ browserName }) => browserName !== 'chromium', 'template-level; Chromium only');
    test.use({ colorScheme: theme });

    // giscus is third-party markup inside an iframe, styled by GitHub; its
    // "Loading comments…" placeholder fails contrast or not depending on how
    // far it has loaded when axe runs. Block it so this spec scans our pages,
    // deterministically. (The curated a11y.spec.ts leaves it unblocked.)
    test.beforeEach(async ({ page }) => {
      await page.route(/^https:\/\/giscus\.app\//, (route) => route.abort());
    });

    for (let shard = 0; shard < SHARDS; shard++) {
      test(`routes shard ${shard + 1}/${SHARDS} have no critical/serious violations`, async ({
        page,
        request,
      }) => {
        test.setTimeout(180_000);
        const routes = await discoverRoutes(page, request);
        // Guards the guard: an empty route list would pass vacuously.
        expect(routes.length).toBeGreaterThan(50);

        const mine = routes.filter((_, index) => index % SHARDS === shard);
        const violations: string[] = [];
        for (const route of mine) violations.push(...(await scan(page, route)));

        expect(violations, `${theme} theme`).toEqual([]);
      });
    }
  });
}
