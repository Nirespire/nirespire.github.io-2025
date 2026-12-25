import { test, expect } from '@playwright/test';

// #566: the theme was applied by a deferred script, after first paint, and the
// comments followed the OS instead of the toggle.
test.use({ colorScheme: 'dark' });

test('a stored light theme applies before any deferred script', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'light'));
  await page.route('**/*.js', (route) =>
    route.request().url().endsWith('/theme-init.js') ? route.continue() : route.abort()
  );
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveClass(/\blight\b/);
});

test('the comments frame is sent the site theme, and again on toggle', async ({ page }) => {
  // Stand-ins for giscus: a client that inserts its frame, and a frame that
  // announces itself then shows the theme it is told.
  await page.route('https://giscus.app/client.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `const f = document.createElement('iframe');
        f.className = 'giscus-frame';
        f.src = 'https://giscus.app/widget';
        document.querySelector('.giscus').appendChild(f);`,
    })
  );
  await page.route('https://giscus.app/widget', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<body><script>
        addEventListener('message', (e) => {
          document.body.textContent = e.data.giscus.setConfig.theme;
        });
        parent.postMessage({ giscus: {} }, '*');
      </script></body>`,
    })
  );
  await page.goto('/blog/');
  await page.locator('.post-title a').first().click();

  const frame = page.frameLocator('iframe.giscus-frame').locator('body');
  await expect(frame).toHaveText('dark');
  await page.locator('#theme-toggle').click();
  await expect(frame).toHaveText('light');
});
