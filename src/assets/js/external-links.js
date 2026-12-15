// Open off-site links in a new tab, without handing the new page a
// window.opener. Loaded with `defer` from base.njk, so it runs once the whole
// document is parsed. The site footer is skipped: when this was an inline
// script ahead of the footer it never reached those links, and overwriting
// their rel would drop the `rel="me"` profile links IndieWeb verification reads.
document.querySelectorAll('a[href^="http"]').forEach((a) => {
  if (a.hostname !== location.hostname && !a.closest('body > footer')) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
});
