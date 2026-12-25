const { test } = require('node:test');
const assert = require('node:assert/strict');
const { processWebmentions } = require('../../src/_data/webmentions.js');
const { mentionsFor } = require('../../src/_lib/filters');

// The shape of a `/api/mentions.json` entry, as captured from the live API on
// 2026-12-25; names and URLs replaced.
const mention = (type, target) => ({
  source: 'https://a.example/post',
  verified: true,
  id: 1,
  private: false,
  data: {
    author: { name: 'Ada', url: 'https://a.example/', photo: null },
    url: 'https://a.example/post',
    content: '<p>Nice &amp; <em>clear</em></p>',
  },
  activity: { type },
  target,
});

test('a page gets only the mentions that target it', () => {
  const groups = processWebmentions([
    mention('link', 'https://sanjaynair.me/blog/one?utm=x'),
    mention('like', 'https://sanjaynair.me/blog/two/'),
  ]);
  const one = mentionsFor(groups, '/blog/one/');
  assert.equal(one.total, 1);
  assert.equal(one.replies[0].author.name, 'Ada');
  assert.equal(one.replies[0].url, 'https://a.example/post');
  assert.equal(one.replies[0].content.text, 'Nice & clear');
  assert.equal(mentionsFor(groups, '/blog/two/').likes.length, 1);
  assert.equal(mentionsFor(groups, '/blog/three/').total, 0);
});
