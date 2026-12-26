const { test } = require('node:test');
const assert = require('node:assert/strict');
const { excerpt, metaDescription } = require('../../src/_lib/description');

test('metaDescription prefers description, then subtitle, then the body', () => {
  const page = { rawInput: 'Body text.' };
  assert.equal(metaDescription({ description: 'D', subtitle: 'S', page }), 'D');
  assert.equal(metaDescription({ subtitle: 'S', page }), 'S');
  assert.equal(metaDescription({ page }), 'Body text.');
});

test('excerpt strips markup, template tags and editor notes', () => {
  const source = [
    '{% from "macros/editorial-note.njk" import editorial_note %}',
    '{% call editorial_note("June 2026") %}<p>Note.</p>{% endcall %}',
    '## Heading',
    'Some **bold** [link](https://example.com) ![alt](/a.png) <em>text</em>.',
  ].join('\n');
  assert.equal(excerpt(source), 'Some bold link text.');
  assert.equal(excerpt(undefined), '');
});

test('excerpt cuts long text at a word boundary', () => {
  const out = excerpt('word '.repeat(100));
  assert.ok(out.length <= 156);
  assert.ok(out.endsWith('word…'));
});

test('excerpt never leaves the start of a tag behind', () => {
  assert.doesNotMatch(excerpt('a <<b></b>iframe'), /</);
  assert.doesNotMatch(excerpt('a <iframe src=x'), /</);
});
