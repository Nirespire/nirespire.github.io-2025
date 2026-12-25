// Sets the theme class before first paint. Loaded from <head> without `defer`,
// so keep it tiny (#566). An IIFE: a classic script's top-level names are
// global and would collide with the deferred theme-switcher.js.
(() => {
  let theme = null;
  try {
    theme = localStorage.getItem('theme');
  } catch {
    // Storage disabled: fall back to the OS preference.
  }
  if (!theme) {
    theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  document.documentElement.classList.toggle('light', theme === 'light');
})();
