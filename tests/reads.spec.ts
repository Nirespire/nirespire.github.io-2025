import { test, expect } from '@playwright/test';

test.describe('Reads page', () => {
  test('should load and display article list', async ({ page }) => {
    await page.goto('/reads/');

    // Check page title - includes site name
    await expect(page).toHaveTitle(/All Reads/);

    // Check source links are present
    const sourceLinks = [
      { text: 'Hacker News', href: 'https://news.ycombinator.com/' },
      { text: 'TLDR.tech', href: 'https://tldr.tech/' },
      { text: 'Software Lead Weekly', href: 'https://softwareleadweekly.com/' },
    ];

    for (const link of sourceLinks) {
      const sourceLink = page.getByRole('link', { name: link.text });
      await expect(sourceLink).toBeVisible();
      expect(await sourceLink.getAttribute('href')).toBe(link.href);
      expect(await sourceLink.getAttribute('target')).toBe('_blank');
      expect(await sourceLink.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  test('should display articles with correct structure', async ({ page }) => {
    await page.goto('/reads/');

    // Get all articles
    const articles = await page.locator('article').all();
    expect(articles.length).toBeGreaterThan(0);

    // Check first article structure
    const firstArticle = articles[0];

    // Title should be visible and clickable
    const title = firstArticle.getByRole('heading');
    await expect(title).toBeVisible();

    // Date should be present and in correct format
    const date = firstArticle.locator('p').filter({ has: page.locator('time') });
    await expect(date).toBeVisible();
    const dateText = await date.textContent();
    expect(dateText).toMatch(/Read on [A-Z][a-z]+ \d{1,2}, \d{4}/);
    await expect(date.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);

    // Article should have either excerpt or link
    const excerpt = firstArticle.getByRole('blockquote');
    const readMoreLink = firstArticle.getByRole('link', { name: 'Read more →' });

    if (await excerpt.isVisible()) {
      expect(await excerpt.textContent()).not.toBe('');
    }
    await expect(readMoreLink).toBeVisible();
    expect(await readMoreLink.getAttribute('target')).toBe('_blank');
    expect(await readMoreLink.getAttribute('rel')).toBe('noopener noreferrer');
  });

  test('should render note commentary for reads that have one', async ({ page }) => {
    await page.goto('/reads/');

    // Notes are authored in Raindrop and synced into raindrop.json, so their
    // presence depends on live data — assert structure only when one exists.
    const notes = page.locator('article .read-note');
    if ((await notes.count()) > 0) {
      const firstNote = notes.first();
      await expect(firstNote.getByText('My note')).toBeVisible();
      const body = (await firstNote.innerText()).replace('My note', '');
      expect(body.trim()).not.toBe('');
    }
  });
});
