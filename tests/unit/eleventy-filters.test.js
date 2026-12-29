const { test } = require('node:test');
const assert = require('node:assert');

const {
  llmMarkdown,
  wordcount,
  readingTime,
  formatDate,
  newestModified,
  split,
  jsonString,
  jsonValue,
  renderUntrustedMarkdown,
  firstCoverUrl,
} = require('../../src/_lib/filters.js');

test('newestModified prefers dateModified over the publication date', () => {
  const posts = [
    { date: new Date('2026-06-01'), data: {} },
    { date: new Date('2018-01-01'), data: { dateModified: new Date('2026-12-25') } },
  ];
  assert.strictEqual(newestModified(posts).toISOString(), '2026-12-25T00:00:00.000Z');
});

test('wordcount counts whitespace-separated words', () => {
  assert.strictEqual(wordcount('one two three'), 3);
  assert.strictEqual(wordcount('  leading and   collapsed\tspacing\nhere  '), 5);
});

test('wordcount reports empty or blank content as 0 (not 1)', () => {
  assert.strictEqual(wordcount(''), 0);
  assert.strictEqual(wordcount('   '), 0);
  assert.strictEqual(wordcount('\n\t'), 0);
});

test('wordcount guards non-string input', () => {
  assert.strictEqual(wordcount(undefined), 0);
  assert.strictEqual(wordcount(null), 0);
  assert.strictEqual(wordcount(42), 0);
});

test('readingTime rounds up at the 200 wpm boundary', () => {
  assert.strictEqual(readingTime(0), 0);
  assert.strictEqual(readingTime(1), 1);
  assert.strictEqual(readingTime(200), 1);
  assert.strictEqual(readingTime(201), 2);
  assert.strictEqual(readingTime(400), 2);
});

test('empty content yields a 0-minute read (regression for the empty-split bug)', () => {
  assert.strictEqual(readingTime(wordcount('')), 0);
});

test('formatDate formats ISO strings and JS Dates', () => {
  assert.strictEqual(formatDate('2024-01-15', 'yyyy-MM-dd'), '2024-01-15');
  assert.strictEqual(formatDate(new Date('2024-01-15T00:00:00Z'), 'yyyy-MM-dd'), '2024-01-15');
});

test('formatDate returns empty string for falsy input', () => {
  assert.strictEqual(formatDate(null), '');
  assert.strictEqual(formatDate(undefined), '');
  assert.strictEqual(formatDate(''), '');
});

test('formatDate falls back to the raw value instead of leaking "Invalid DateTime"', () => {
  assert.strictEqual(formatDate('not-a-date', 'yyyy-MM-dd'), 'not-a-date');
});

// formatDate replaced luxon with Intl; these pin every pattern the templates
// use to the output luxon produced for them.
test('formatDate renders each template pattern', () => {
  const date = new Date('2024-03-05T07:08:09Z');
  assert.strictEqual(formatDate(date, 'MMMM d, yyyy'), 'March 5, 2024');
  assert.strictEqual(formatDate(date, 'yyyy-MM-dd'), '2024-03-05');
  assert.strictEqual(formatDate(date, "yyyy-MM-dd'T'HH:mm:ss'Z'"), '2024-03-05T07:08:09Z');
  assert.strictEqual(formatDate(date), 'Mar 5, 2024');
});

test('formatDate reads ISO strings, with or without a time or offset, in UTC', () => {
  assert.strictEqual(formatDate('2026-12-05T14:18:23.305Z', 'MMMM d, yyyy'), 'December 5, 2026');
  assert.strictEqual(formatDate('2025-06-01T10:00:00', 'HH:mm'), '10:00');
  assert.strictEqual(
    formatDate('2025-06-01T23:30:00-04:00', 'yyyy-MM-dd HH:mm'),
    '2025-06-02 03:30'
  );
  assert.strictEqual(formatDate('2024-02-29', 'MMMM d'), 'February 29');
});

test('formatDate rejects non-ISO and impossible dates like luxon did', () => {
  for (const input of ['December 5, 2025', '2025-1-5', '2025-02-30', '2025-13-01']) {
    assert.strictEqual(formatDate(input, 'yyyy-MM-dd'), input);
  }
  assert.strictEqual(formatDate(new Date('invalid'), 'yyyy-MM-dd'), 'Invalid Date');
});

test('split guards non-string input to an empty array', () => {
  assert.deepStrictEqual(split('a,b,c', ','), ['a', 'b', 'c']);
  assert.deepStrictEqual(split(undefined, ','), []);
  assert.deepStrictEqual(split(null, ','), []);
});

// jsonString backs the Schema.org JSON-LD block in base.njk. Nunjucks
// autoescaping is an HTML escaper and JSON-LD is JSON, so entity-escaping there
// corrupted the published value ("Q&A" -> "Q&amp;A"). Each case below asserts
// on the *parsed* value, which is what a search engine actually reads.
const parse = (value) => JSON.parse(jsonString(value));

test('jsonString round-trips an ampersand instead of HTML-escaping it', () => {
  assert.strictEqual(jsonString('Q&A'), '"Q\\u0026A"');
  assert.strictEqual(parse('Q&A'), 'Q&A');
});

test('jsonString emits a complete, quoted JSON string literal', () => {
  assert.strictEqual(jsonString('plain'), '"plain"');
});

test('jsonString escapes quotes and newlines that would break the JSON', () => {
  assert.strictEqual(parse('He said "hi"'), 'He said "hi"');
  assert.strictEqual(parse('line one\nline two'), 'line one\nline two');
  assert.strictEqual(parse('back\\slash'), 'back\\slash');
});

test('jsonString neutralizes a </script> that would close the block early', () => {
  const encoded = jsonString('</script><img src=x onerror=alert(1)>');
  assert.ok(!encoded.includes('<'), 'no raw < may reach the HTML parser');
  assert.ok(!encoded.includes('>'), 'no raw > may reach the HTML parser');
  // ...while still decoding back to the original text for a JSON consumer.
  assert.strictEqual(JSON.parse(encoded), '</script><img src=x onerror=alert(1)>');
});

test('jsonString escapes U+2028/U+2029 so the block stays valid as JS', () => {
  assert.ok(!jsonString('a\u2028b').includes('\u2028'));
  assert.strictEqual(parse('a\u2028b'), 'a\u2028b');
});

test('jsonString renders null and undefined as an empty JSON string', () => {
  assert.strictEqual(jsonString(null), '""');
  assert.strictEqual(jsonString(undefined), '""');
});

// jsonValue backs inline <script type="application/json"> data blocks (the
// 404 page's quotes). `| dump | safe` left `<` raw there (#531).
test('jsonValue neutralizes a </script> inside an array value', () => {
  const quotes = [{ text: '</script><img src=x onerror=alert(1)>', author: 'A & B' }];
  const encoded = jsonValue(quotes);
  assert.ok(!/[<>&]/.test(encoded), 'no raw < > & may reach the HTML parser');
  assert.deepStrictEqual(JSON.parse(encoded), quotes);
});

test('jsonValue escapes U+2028/U+2029 and encodes undefined as null', () => {
  assert.ok(!jsonValue(['a\u2028b']).includes('\u2028'));
  assert.deepStrictEqual(JSON.parse(jsonValue(['a\u2028b'])), ['a\u2028b']);
  assert.strictEqual(jsonValue(undefined), 'null');
  assert.strictEqual(jsonValue(42), '42');
});

// renderUntrustedMarkdown renders Raindrop notes, which a bot commits to main
// unreviewed and /reads/ marks `| safe` (#528). Markup in a note must come out
// escaped, not live.
test('renderUntrustedMarkdown escapes raw HTML instead of passing it through', () => {
  const html = renderUntrustedMarkdown(
    'nice read <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>'
  );
  assert.ok(!html.includes('<img'), html);
  assert.ok(!html.includes('<script'), html);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), html);
  assert.ok(html.includes('&lt;script&gt;'), html);
});

test('renderUntrustedMarkdown still renders Markdown and drops javascript: links', () => {
  assert.strictEqual(renderUntrustedMarkdown('**bold**'), '<p><strong>bold</strong></p>\n');
  assert.ok(
    renderUntrustedMarkdown('see https://example.com').includes('<a href="https://example.com">')
  );
  assert.ok(!renderUntrustedMarkdown('[x](javascript:alert(1))').includes('href'));
  assert.strictEqual(renderUntrustedMarkdown(undefined), '');
});

test('llmMarkdown turns editorial notes into blockquotes and drops imports', () => {
  const source = [
    '{% from "macros/editorial-note.njk" import editorial_note %}',
    '{% call editorial_note("June 2026") %}',
    '<p>Updated.</p>',
    '{% endcall %}',
    '',
    'Body.',
  ].join('\n');
  assert.equal(
    llmMarkdown(source),
    ["> **Editor's note (June 2026)**", '>', '> <p>Updated.</p>', '', 'Body.'].join('\n')
  );
});

test('llmMarkdown leaves fenced code untouched and tolerates non-strings', () => {
  const source = ['```njk', '{% from "a.njk" import b %}', '```'].join('\n');
  assert.equal(llmMarkdown(source), source);
  assert.equal(llmMarkdown(undefined), '');
});

test('firstCoverUrl skips posts without a cover', () => {
  const posts = [
    { url: '/a/', data: {} },
    { url: '/b/', data: { coverImage: '/b.png' } },
    { url: '/c/', data: { coverImage: '/c.png' } },
  ];
  assert.strictEqual(firstCoverUrl(posts), '/b/');
  assert.strictEqual(firstCoverUrl([posts[0]]), undefined);
});
