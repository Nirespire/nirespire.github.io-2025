// Decorative fade-in for the tag pages (tags/tag.njk). The posts are rendered
// visible and only hidden here, so a reader without JavaScript (or with the
// script blocked) still gets the full list instead of a blank page — the markup
// must never depend on this running. Skipped entirely for
// prefers-reduced-motion, like the node-graph background.
//
// Loaded WITHOUT `defer`, right after the list: it must hide the posts before
// the first paint, or they would flash visible and then fade out and back in.
(function () {
  const posts = document.querySelectorAll('[data-post-id]');
  if (!posts.length) return;
  if (
    !('IntersectionObserver' in window) ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.style.opacity = '1';
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );

  posts.forEach((post) => {
    post.style.opacity = '0';
    observer.observe(post);
  });
})();
