import { test, expect } from '@playwright/test';

test.describe('Sitemap', () => {
  // A page without a front-matter `date` gets Eleventy's fallback — the file's
  // creation time, which in CI is the checkout time — so its <lastmod> changed
  // on every deploy. Only dated pages (the posts) may carry one.
  test('only dated posts carry a <lastmod>', async ({ request }) => {
    const sitemap = await (await request.get('/sitemap.xml')).text();
    const entries = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((match) => match[1]);
    expect(entries.length).toBeGreaterThan(1);

    let dated = 0;
    for (const entry of entries) {
      const loc = new URL(/<loc>([^<]+)<\/loc>/.exec(entry)?.[1] ?? '').pathname;
      const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(entry)?.[1];
      const isPost = /^\/blog\/\d{4}-\d{2}-\d{2}-/.test(loc);
      if (isPost) {
        dated++;
        // A post's publication date is part of its slug. <lastmod> may be later
        // (`dateModified`, #613; contract.spec.ts checks the value), not earlier.
        expect(lastmod, `${loc} has no <lastmod>`).toBeTruthy();
        expect((lastmod ?? '') >= loc.slice(6, 16), `${loc} <lastmod> ${lastmod}`).toBe(true);
      } else {
        expect(lastmod, `${loc} has an unstable <lastmod>`).toBeUndefined();
      }
    }
    expect(dated).toBeGreaterThan(0);
  });
});
