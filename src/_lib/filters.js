'use strict';

const markdownIt = require('markdown-it');

// Pure, unit-testable Eleventy filter implementations. Registered in
// `.eleventy.js`; kept here so their logic can be exercised directly in
// `tests/unit/eleventy-filters.test.js` instead of only through a full build.

// Count whitespace-separated words. Guards non-strings and, unlike a bare
// `''.split(/\s+/)` (which returns `['']`), reports an empty/blank string as
// 0 words rather than 1 — so an empty post no longer claims "1 min read".
function wordcount(text) {
  if (typeof text !== 'string') {
    return 0;
  }
  const words = text.trim().split(/\s+/).filter(Boolean);
  return words.length;
}

// Estimate reading time in whole minutes at 200 wpm.
function readingTime(wordCount) {
  const wordsPerMinute = 200;
  return Math.ceil(wordCount / wordsPerMinute);
}

// Month names come from Intl rather than a hard-coded table, in UTC so a
// build's output never depends on the machine's time zone.
const MONTH_LONG = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const MONTH_SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' });

// Strict ISO 8601 (date, optional time, optional offset), as luxon's
// `fromISO` accepted. `Date.parse` alone is far looser — it would happily
// read "December 5, 2025" — so the shape is checked first.
const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function parseIsoDate(str) {
  const match = ISO_DATE.exec(str);
  if (!match) return null;
  const [, year, month, day, hour, , , offset] = match;
  // A bare date or a time without an offset is read as UTC: the same wall
  // clock luxon produced on the UTC CI runners, but no longer dependent on
  // the local zone of whoever runs the build.
  const date = new Date(hour !== undefined && !offset ? `${str}Z` : str);
  if (Number.isNaN(date.getTime())) return null;
  // Reject calendar overflow (2025-02-30) rather than rolling it into March.
  if (
    !offset &&
    (date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() + 1 !== Number(month) ||
      date.getUTCDate() !== Number(day))
  ) {
    return null;
  }
  return date;
}

const pad = (n, width = 2) => String(n).padStart(width, '0');

// The luxon-style tokens the templates use. Longest first, so `MMMM` wins over
// `MM` and `yyyy` over `yy`.
const TOKENS = {
  yyyy: (d) => pad(d.getUTCFullYear(), 4),
  MMMM: (d) => MONTH_LONG.format(d),
  LLLL: (d) => MONTH_LONG.format(d),
  MMM: (d) => MONTH_SHORT.format(d),
  LLL: (d) => MONTH_SHORT.format(d),
  MM: (d) => pad(d.getUTCMonth() + 1),
  dd: (d) => pad(d.getUTCDate()),
  HH: (d) => pad(d.getUTCHours()),
  mm: (d) => pad(d.getUTCMinutes()),
  ss: (d) => pad(d.getUTCSeconds()),
  M: (d) => String(d.getUTCMonth() + 1),
  d: (d) => String(d.getUTCDate()),
};
const TOKEN_PATTERN = new RegExp(`'([^']*)'|${Object.keys(TOKENS).join('|')}`, 'g');

// Format an ISO string or JS Date with a luxon-style pattern
// ("MMMM d, yyyy", "yyyy-MM-dd", "yyyy-MM-dd'T'HH:mm:ss'Z'"); text in single
// quotes is literal. Always in UTC — Eleventy reads front-matter dates as UTC
// midnight. Bad input falls back to the original value rather than leaking a
// placeholder such as luxon's "Invalid DateTime" into the page.
function formatDate(dateObj, format = 'LLL d, yyyy') {
  if (!dateObj) {
    return '';
  }
  const date =
    typeof dateObj === 'string'
      ? parseIsoDate(dateObj)
      : dateObj instanceof Date && !Number.isNaN(dateObj.getTime())
        ? dateObj
        : null;
  if (!date) {
    return String(dateObj);
  }
  return format.replace(TOKEN_PATTERN, (token, literal) =>
    literal !== undefined ? literal : TOKENS[token](date)
  );
}

// The latest modification date across posts, for the feed-level <updated>: an
// edit to an old post changes the feed (#613).
function newestModified(posts) {
  return new Date(Math.max(...posts.map((post) => new Date(post.data.dateModified ?? post.date))));
}

// Split a string, guarding non-string input to an empty array.
function split(str, separator) {
  if (typeof str !== 'string') {
    return [];
  }
  return str.split(separator);
}

// Encode a value as a complete JSON string literal (quotes included) for
// embedding in a <script type="application/ld+json"> block.
//
// Nunjucks autoescaping is an HTML escaper, and JSON-LD is JSON, not HTML — a
// JSON parser does not decode HTML entities. Interpolating a title through
// autoescaping therefore *corrupts* the structured data: "Q&A" was emitted as
// "Q&amp;A" and search engines read that literal string. Encoding with
// JSON.stringify produces the correct value and quotes/escapes it properly, so
// a title containing a quote or newline can no longer break the block.
//
// The output is marked `| safe` at the call site (it is already JSON-escaped),
// which re-opens the HTML-context hole autoescaping was closing: an unescaped
// `</script>` inside a value would end the block early. `<`, `>` and `&` are
// therefore emitted as \uXXXX escapes — invisible to a JSON parser, which
// decodes them back to the original characters, but inert to an HTML parser.
// U+2028/U+2029 are escaped too so the block stays valid when read as JS.
function escapeJsonForHtml(json) {
  return json.replace(
    /[<>&\u2028\u2029]/g,
    (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')
  );
}

function jsonString(value) {
  const str = value === null || value === undefined ? '' : String(value);
  return escapeJsonForHtml(JSON.stringify(str));
}

// Encode any value (array, object, number…) as JSON for an inline
// <script type="application/json"> data block, with the same HTML-safe
// escaping as jsonString. Nunjucks' `dump` is a bare JSON.stringify, so
// `| dump | safe` there lets a `</script>` in the data end the block (#531).
function jsonValue(value) {
  return escapeJsonForHtml(JSON.stringify(value === undefined ? null : value));
}

// Render Markdown that arrives from a third-party API — the Raindrop "My
// note" text, committed to main by a bot with no review (#528). Posts are
// reviewed and render through the html-enabled library in `.eleventy.js`;
// remote text must not: with `html: false` any tag in a note is escaped
// rather than shipped, so its output is safe to mark `| safe`. markdown-it's
// link validator still drops `javascript:` and `data:` hrefs.
const untrustedMarkdown = markdownIt({ html: false, breaks: true, linkify: true });

function renderUntrustedMarkdown(str) {
  if (typeof str !== 'string') {
    return '';
  }
  return untrustedMarkdown.render(str);
}

// The "Copy for LLM" block holds a post's source Markdown, which is read before
// Nunjucks runs. Turn `editorial_note` calls into blockquotes and drop the
// macro imports so readers never paste template syntax (#561). Fenced code is
// left alone: a post may show Nunjucks as its subject.
const CODE_FENCE = /(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[^\n]*$)/m;
const MACRO_IMPORT = /^\{%-?\s*from\s[^%]*%\}[ \t]*\n?/gm;
const EDITORIAL_NOTE =
  /\{%-?\s*call\s+editorial_note\(\s*(?:"([^"]*)")?\s*\)\s*-?%\}([\s\S]*?)\{%-?\s*endcall\s*-?%\}/g;

function noteAsQuote(_match, date, body) {
  const header = `**Editor's note${date ? ` (${date})` : ''}**`;
  return [header, '', ...body.trim().split('\n')].map((line) => `> ${line}`.trimEnd()).join('\n');
}

function llmMarkdown(source) {
  if (typeof source !== 'string') {
    return '';
  }
  // split() with a capture group puts the fenced blocks at the odd indexes.
  return source
    .split(new RegExp(CODE_FENCE, 'gm'))
    .map((part, i) =>
      i % 2 ? part : part.replace(MACRO_IMPORT, '').replace(EDITORIAL_NOTE, noteAsQuote)
    )
    .join('');
}

// The webmentions whose `target` is this page, whatever the sender did with the
// trailing slash, query string or fragment (#564).
function pagePath(url) {
  try {
    return new URL(url, 'https://sanjaynair.me').pathname.replace(/\/+$/, '') || '/';
  } catch {
    return null;
  }
}

function mentionsFor(groups, url) {
  const wanted = pagePath(url);
  const forPage = (list = []) =>
    list.filter((m) => typeof m.target === 'string' && pagePath(m.target) === wanted);
  const likes = forPage(groups?.likes);
  const reposts = forPage(groups?.reposts);
  const replies = forPage(groups?.replies);
  return { likes, reposts, replies, total: likes.length + reposts.length + replies.length };
}

// The first post in a listing that has a cover: its image is the page's LCP
// element (#616).
function firstCoverUrl(posts) {
  return posts.find((post) => post.data.coverImage)?.url;
}

module.exports = {
  firstCoverUrl,
  llmMarkdown,
  mentionsFor,
  wordcount,
  readingTime,
  formatDate,
  split,
  jsonString,
  jsonValue,
  renderUntrustedMarkdown,
  newestModified,
};
