'use strict';

// Meta description for a page: an explicit `description`, else the post's
// `subtitle`, else the opening of its body as plain text (#563).
const MAX_LENGTH = 155;

function excerpt(markdown) {
  const text = String(markdown || '')
    // Editor's notes are about the post, not what it says.
    .replace(/\{%-?\s*call\b[\s\S]*?endcall\s*-?%\}/g, ' ')
    .replace(/\{%[\s\S]*?%\}|\{#[\s\S]*?#\}|<!--[\s\S]*?-->/g, ' ')
    .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, ' ')
    .replace(/^\s*#{1,6}\s.*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // One pass that consumes every `<`, so no partial tag can survive. Inline
    // tags join their text; other tags, and a stray `<`, separate it.
    .replace(/<\/?(a|b|i|em|strong|code|span)\b[^>]*>|<[^>]*>|</g, (_tag, inline) =>
      inline ? '' : ' '
    )
    .replace(/^\s*(?:>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/[*_`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= MAX_LENGTH) return text;
  const cut = text.slice(0, MAX_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

function metaDescription(data) {
  return data.description || data.subtitle || excerpt(data.page && data.page.rawInput);
}

module.exports = { excerpt, metaDescription };
