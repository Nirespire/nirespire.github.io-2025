const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const matter = require('gray-matter');

const { postProblems, validatePost } = require('../../src/_lib/post-schema.js');

const blogDir = path.join(__dirname, '..', '..', 'src', 'blog');

const valid = () => ({
  title: 'A post',
  date: new Date('2025-07-10T00:00:00Z'),
  layout: 'layouts/post.njk',
  tags: ['ai'],
  coverImage: '/assets/images/profile.png',
  coverImageAlt: 'A portrait',
  page: { inputPath: './src/blog/2025-07-10-a-post.md' },
});

test('every committed post satisfies the schema', () => {
  const posts = fs.readdirSync(blogDir).filter((name) => name.endsWith('.md'));
  assert.ok(posts.length > 0);
  for (const name of posts) {
    const { data } = matter(fs.readFileSync(path.join(blogDir, name), 'utf8'));
    const problems = postProblems({ ...data, page: { inputPath: `./src/blog/${name}` } });
    assert.deepStrictEqual(problems, [], `src/blog/${name}`);
  }
});

test('a valid post passes', () => {
  assert.deepStrictEqual(postProblems(valid()), []);
  assert.doesNotThrow(() => validatePost(valid()));
});

test('each required field is checked', () => {
  const cases = [
    [{ title: '  ' }, /`title`/],
    [{ date: 'yesterday' }, /`date` must be a valid date/],
    [{ date: new Date('invalid') }, /`date` must be a valid date/],
    [{ layout: 'layouts/base.njk' }, /`layout`/],
    [{ tags: [] }, /`tags`/],
    [{ tags: ['ai', ''] }, /`tags`/],
    [{ subtitle: '' }, /`subtitle`/],
  ];
  for (const [override, message] of cases) {
    const problems = postProblems({ ...valid(), ...override });
    assert.ok(
      problems.some((p) => message.test(p)),
      `${JSON.stringify(override)} -> ${problems}`
    );
  }
});

test('the date must match the file name (catches YAML date rollover)', () => {
  // js-yaml reads `date: 2025-13-45` as 2026-02-14 instead of rejecting it.
  const problems = postProblems({ ...valid(), date: new Date('2026-02-14T00:00:00Z') });
  assert.deepStrictEqual(problems, [
    "`date` (2026-02-14) must match the file name's date (2025-07-10)",
  ]);
});

test('a cover image must exist and carry alt text', () => {
  assert.deepStrictEqual(postProblems({ ...valid(), coverImageAlt: undefined }), [
    '`coverImageAlt` is required with `coverImage`',
  ]);
  assert.deepStrictEqual(postProblems({ ...valid(), coverImage: '/assets/images/nope.png' }), [
    '`coverImage` must name an existing file under /assets/images/',
  ]);
  assert.deepStrictEqual(postProblems({ ...valid(), coverImage: 'https://example.com/a.png' }), [
    '`coverImage` must name an existing file under /assets/images/',
  ]);
  const noCover = valid();
  delete noCover.coverImage;
  delete noCover.coverImageAlt;
  assert.deepStrictEqual(postProblems(noCover), []);
});

test('validatePost throws with every problem, and skips non-post pages', () => {
  assert.throws(
    () => validatePost({ ...valid(), title: '', tags: [] }),
    /Invalid front matter:\n {2}- `title`.*\n {2}- `tags`/s
  );
  assert.doesNotThrow(() => validatePost({ page: { inputPath: './src/blog/index.njk' } }));
});

test('dateModified is optional, but must be a date on or after `date`', () => {
  const problems = (dateModified) => postProblems({ ...valid(), dateModified });
  assert.deepStrictEqual(problems(new Date('2026-01-01T00:00:00Z')), []);
  assert.match(problems('December 2026').join(), /`dateModified`.*valid date/);
  assert.match(problems(new Date('2025-01-01T00:00:00Z')).join(), /not be earlier/);
});
