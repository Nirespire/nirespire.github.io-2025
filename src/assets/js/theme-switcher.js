const themeToggleBtn = document.getElementById('theme-toggle');
const lightIcon = document.getElementById('theme-toggle-light-icon');
const darkIcon = document.getElementById('theme-toggle-dark-icon');
const htmlElement = document.documentElement;

// localStorage throws (rather than returning null) when storage is disabled —
// Safari private mode, blocked site data, sandboxed iframes. The theme must
// still toggle there, so a failed write only skips persisting.
function storeTheme(theme) {
  try {
    localStorage.setItem('theme', theme);
  } catch {
    // Not persisted; the toggle still applies for this page view.
  }
}

// Function to update icon visibility
function updateIcons(theme) {
  if (!lightIcon || !darkIcon) return;
  if (theme === 'light') {
    lightIcon.classList.remove('hidden');
    darkIcon.classList.add('hidden');
  } else {
    darkIcon.classList.remove('hidden');
    lightIcon.classList.add('hidden');
  }
}

// theme-init.js has already resolved the theme (stored choice, else the OS
// preference) from <head>. Only an explicit toggle persists one, so later OS
// changes are still picked up.
updateIcons(htmlElement.classList.contains('light') ? 'light' : 'dark');

// Event listener for the toggle button. The toggle is not guaranteed to exist
// on every page that loads this script, so guard before wiring it up —
// otherwise a missing button throws and kills every other script on the page.
if (themeToggleBtn) {
  themeToggleBtn.addEventListener('click', () => {
    htmlElement.classList.toggle('light');
    const newTheme = htmlElement.classList.contains('light') ? 'light' : 'dark';
    storeTheme(newTheme);
    updateIcons(newTheme);
    // Optional call: analytics.js may be absent or blocked (see its header).
    window.trackEvent?.('theme-toggle', { theme: newTheme });
  });
}
