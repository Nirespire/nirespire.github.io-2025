import { test, expect } from '@playwright/test';

test.describe('Tag cloud page', () => {
  test('should not have excessively large tags', async ({ page }) => {
    await page.goto('/tags');

    // Find the tag cloud container
    const tagCloud = page.locator('#tagCloud');
    await expect(tagCloud).toBeVisible();

    // Find the "ai" tag specifically.
    const tag = tagCloud.getByRole('link', { name: 'ai', exact: true });
    await expect(tag).toBeVisible();

    // Get the computed font size of the tag
    const fontSize = await tag.evaluate((element) => {
      return window.getComputedStyle(element).getPropertyValue('font-size');
    });

    // The font size is returned as a string, e.g., "48px".
    // I need to parse it to a number to compare it.
    const fontSizePx = parseFloat(fontSize);

    // The cap is 3rem. I need to convert this to pixels to compare.
    // The default font size of the root element is usually 16px.
    // So, 3rem = 3 * 16 = 48px.
    const maxSizePx = 3 * 16;

    // Assert that the font size is less than or equal to the max size.
    // I'll add a small tolerance to account for any minor rendering differences.
    expect(fontSizePx).toBeLessThanOrEqual(maxSizePx + 2);
  });
});

test.describe('Tag detail page', () => {
  // The breadcrumbs macro used Nunjucks' `slice` filter (which splits a list
  // into columns) as an array slice, so every intermediate crumb rendered
  // href="//" — a protocol-relative URL to no host. /blog/ was special-cased,
  // which hid it; the "Tags" crumb on every tag page was broken.
  test('breadcrumb links back to the tag index', async ({ page }) => {
    await page.goto('/tags');
    await page.locator('#tagCloud').getByRole('link', { name: 'ai', exact: true }).click();
    await expect(page).toHaveURL(/\/tags\/ai\/$/);

    const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(crumbs.getByRole('link', { name: 'Tags' })).toHaveAttribute('href', '/tags/');

    await crumbs.getByRole('link', { name: 'Tags' }).click();
    await expect(page).toHaveURL(/\/tags\/$/);
    await expect(page.locator('#tagCloud')).toBeVisible();
  });
});

test.describe('Sitemap', () => {
  // tag.njk is paginated, and Eleventy adds only the first page of a paginated
  // template to collections unless `addAllPagesToCollections` is set — so the
  // sitemap (built from collections.all) listed /tags/career/ and none of the
  // other tag pages. Every tag the cloud links to must be listed.
  test('lists every tag page linked from the tag cloud', async ({ page, request }) => {
    await page.goto('/tags');
    const hrefs = await page
      .locator('#tagCloud')
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).pathname));
    expect(hrefs.length).toBeGreaterThan(1);

    const sitemap = await (await request.get('/sitemap.xml')).text();
    const locs = new Set(
      [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(match[1]).pathname)
    );
    for (const href of hrefs) {
      expect(locs, `${href} missing from sitemap.xml`).toContain(href);
    }
  });
});
