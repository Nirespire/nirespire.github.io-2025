// Random quote on the 404 page, picked from the #quotes-data JSON block
// (src/_data/quotes.json). Loaded with `defer`, so the DOM is parsed by the time it
// runs. The src must stay absolute: 404.html is served at any missing path.
(function () {
  const quotesData = JSON.parse(document.getElementById('quotes-data').textContent);

  function getRandomQuote() {
    return quotesData[Math.floor(Math.random() * quotesData.length)];
  }

  function updateQuote() {
    const quote = getRandomQuote();
    const container = document.getElementById('quote-container');
    // Remove previous content
    container.innerHTML = '';
    // Create and append quote text
    const quoteP = document.createElement('p');
    quoteP.className = 'mt-8 text-lg';
    quoteP.textContent = `"${quote.text}"`;
    container.appendChild(quoteP);
    // Create and append quote author
    const authorP = document.createElement('p');
    authorP.className = 'mt-2 text-base italic';
    authorP.textContent = `- ${quote.author}`;
    container.appendChild(authorP);
  }

  updateQuote();
})();
