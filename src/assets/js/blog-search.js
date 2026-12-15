// Client-side filter for the /blog/ listing: matches the search box against
// each card's data-title, data-content and data-tags (all lowercased at build).
(function () {
  const input = document.getElementById('searchInput');
  if (!input) return;

  const debounce = (fn, delay) => {
    let timeoutId;
    return (...args) => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => fn(...args), delay);
    };
  };

  input.addEventListener(
    'input',
    debounce(function (e) {
      const searchTerm = e.target.value.toLowerCase();
      const posts = document.getElementsByClassName('blog-post');

      Array.from(posts).forEach((post) => {
        const title = post.dataset.title;
        const content = post.dataset.content;
        const tags = post.dataset.tags;

        const isVisible =
          title.includes(searchTerm) || content.includes(searchTerm) || tags.includes(searchTerm);

        post.style.display = isVisible ? 'block' : 'none';
      });
    }, 250)
  );
})();
