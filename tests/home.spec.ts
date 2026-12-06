import { test, expect } from '@playwright/test';

test.describe('Home page', () => {
  // Navigating away from the homepage by click while the node-graph rAF loop
  // runs wedges WebKit 27.2 (Playwright 1.64): whatever comes next — the next
  // click's "stable" check, or the next test's page setup — hangs until the
  // timeout. Reduced motion keeps the graph to a static frame, the same
  // trick node-graph.spec.ts uses for its Blog click. One test per link so a
  // failure names the link.
  const links = [
    { text: 'Blog', href: '/blog/' },
    { text: 'About', href: '/about/' },
  ];
  for (const link of links) {
    test(`should have a working ${link.text} navigation link`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');

      const nav = page.locator('nav');
      await expect(nav).toBeVisible();

      const navLink = nav.getByRole('link', { name: link.text });
      await expect(navLink).toBeVisible();
      await navLink.click();
      await expect(page).toHaveURL(link.href);
    });
  }

  test('should display latest blog post', async ({ page }) => {
    await page.goto('/');

    // Check latest post section
    const latestPost = page.getByRole('heading', { name: 'Latest Post' });
    await expect(latestPost).toBeVisible();

    // Verify post content
    const article = page.locator('article').first();
    await expect(article.getByRole('heading', { level: 2 }).getByRole('link')).toBeVisible();
    await expect(article.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);

    // Check post link works
    const postLink = article.getByRole('heading').getByRole('link');
    const href = await postLink.getAttribute('href');
    expect(href).toBeTruthy();
    await postLink.click();
    await expect(page.url()).toContain(href!);
  });

  test('should have working tag links', async ({ page }) => {
    await page.goto('/');

    // Check tags section
    const tags = page.locator('.post-tag');
    const tagCount = await tags.count();
    if (tagCount > 0) {
      const firstTag = tags.first();
      const href = await firstTag.getAttribute('href');
      expect(href).toBeTruthy();
      expect(href).toContain('/tags/');
      await firstTag.click();
      await expect(page.url()).toContain('/tags/');
    }
  });

  test('should render profile section', async ({ page }) => {
    await page.goto('/');

    // Check profile/bio section
    const profileImage = page.locator('img[alt="Sanjay Nair"]');
    await expect(profileImage).toBeVisible();

    // Check bio text
    const bio = page.getByText(/Hi, I'm Sanjay Nair — a software engineering leader/);
    await expect(bio).toBeVisible();

    // Verify profile content is meaningful
    const bioContent = await bio.textContent();
    expect(bioContent).toBeTruthy();
    expect(bioContent?.length).toBeGreaterThan(50);
  });

  test('should toggle light and dark themes', async ({ page }) => {
    // No stored choice + OS prefers dark → dark, and nothing is persisted yet
    // (persisting the resolved default would freeze the OS state on first visit).
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');

    const html = page.locator('html');
    const toggle = page.locator('#theme-toggle');

    let isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(false);
    let storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBeNull();

    // Switch to light mode
    await toggle.click();
    isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(true);
    storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBe('light');

    // Reload and ensure light mode persists
    await page.reload();
    isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(true);
    storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBe('light');

    // Switch back to dark mode
    await toggle.click();
    isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(false);
    storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBe('dark');

    // Reload and ensure dark mode persists
    await page.reload();
    isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(false);
    storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBe('dark');
  });

  test('follows OS prefers-color-scheme when no choice is stored', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');

    const html = page.locator('html');
    const isLight = await html.evaluate((el) => el.classList.contains('light'));
    expect(isLight).toBe(true);
    // Following the OS preference must not persist a choice.
    const storedTheme = await page.evaluate(() => localStorage.getItem('theme'));
    expect(storedTheme).toBeNull();
  });

  test('resolves and toggles the theme when localStorage throws', async ({ page }) => {
    // Disabled storage (private mode, blocked site data) throws on access
    // rather than returning null; the theme must still resolve and toggle.
    await page.addInitScript(() => {
      const deny = () => {
        throw new DOMException('Storage disabled', 'SecurityError');
      };
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get: () => ({ getItem: deny, setItem: deny, removeItem: deny, clear: deny }),
      });
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');

    const html = page.locator('html');
    await expect(html).toHaveClass(/\blight\b/);

    await page.locator('#theme-toggle').click();
    await expect(html).not.toHaveClass(/\blight\b/);
    expect(errors).toEqual([]);
  });
});
