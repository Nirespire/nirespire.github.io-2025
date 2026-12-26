// Stopgap while GitHub Pages and Cloudflare still answer plain HTTP with 200
// (#592). It cannot stop someone on the path from stripping it, so it does not
// replace the server redirect. Only the live domain: localhost and previews
// are served over HTTP on purpose. An IIFE, as in theme-init.js.
(() => {
  const { protocol, hostname, href } = window.location;
  if (protocol === 'http:' && hostname === 'sanjaynair.me') {
    window.location.replace(href.replace(/^http:/, 'https:'));
  }
})();
