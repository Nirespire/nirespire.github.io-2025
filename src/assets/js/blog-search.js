// Client-side filter for the /blog/ listing: matches the search box against
// each card's data-title and data-tags (lowercased at build) and the post body.
// Body text comes from /blog/search-index.json, fetched the first time the
// field is used, not inlined in the page (#516; the raw-size guard is in
// tests/contract.spec.ts). Title and tags match while it loads, and a failed
// fetch leaves search on title and tags.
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

  let contentByUrl = new Map();
  let indexRequest;

  const filterPosts = () => {
    const searchTerm = input.value.toLowerCase();
    Array.from(document.getElementsByClassName('blog-post')).forEach((post) => {
      const content = contentByUrl.get(post.dataset.url) || '';
      const isVisible =
        post.dataset.title.includes(searchTerm) ||
        content.includes(searchTerm) ||
        post.dataset.tags.includes(searchTerm);
      post.style.display = isVisible ? 'block' : 'none';
    });
  };

  const loadIndex = () => {
    indexRequest ??= fetch('/blog/search-index.json')
      .then((response) => (response.ok ? response.json() : []))
      .then((entries) => {
        contentByUrl = new Map(entries.map((entry) => [entry.url, entry.content]));
        if (input.value) filterPosts();
      })
      .catch(() => {});
    return indexRequest;
  };

  input.addEventListener('focus', loadIndex, { once: true });
  input.addEventListener(
    'input',
    debounce(() => {
      loadIndex();
      filterPosts();
    }, 250)
  );
})();
