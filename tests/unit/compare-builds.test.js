const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { compareBuilds } = require('../../scripts/compare-builds.js');

const UMAMI = {
  enabled: true,
  src: 'https://cloud.umami.is/script.js',
  websiteId: 'abc-123',
  origin: 'https://cloud.umami.is',
  domains: 'sanjaynair.me',
};
const OFF = { enabled: false };

// Mirrors base.njk's output with analytics off and on.
const page = (umami) => {
  const extra = umami ? ' https://cloud.umami.is' : '';
  const tracker = umami
    ? '\n  \n  <!-- umami (privacy-first). -->\n  <script src="https://cloud.umami.is/script.js" data-website-id="abc-123" data-domains="sanjaynair.me" data-do-not-track="true" defer=""></script>'
    : '';
  return (
    `<head>\n  <meta http-equiv="Content-Security-Policy" content="script-src 'self'${extra}; connect-src 'self'${extra}; object-src 'none'">\n` +
    `  <script src="/assets/js/analytics.js" defer=""></script>${tracker}\n</head><body>Hi</body>`
  );
};

function makeSite(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compare-builds-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

test('identical trees pass with analytics off', (t) => {
  const files = { 'index.html': page(false), 'assets/a.css': 'x' };
  const result = compareBuilds(makeSite(t, files), makeSite(t, files), OFF);
  assert.deepEqual(result.problems, []);
  assert.equal(result.files, 2);
});

test('a deploy build that differs only by umami analytics passes', (t) => {
  const tested = makeSite(t, { 'index.html': page(false), 'blog/index.html': page(false) });
  const deployed = makeSite(t, { 'index.html': page(true), 'blog/index.html': page(true) });
  assert.deepEqual(compareBuilds(tested, deployed, UMAMI).problems, []);
});

test('analytics-on differences fail when analytics is off for the deploy', (t) => {
  const tested = makeSite(t, { 'index.html': page(false) });
  const deployed = makeSite(t, { 'index.html': page(true) });
  assert.deepEqual(compareBuilds(tested, deployed, OFF).problems, [
    'differs beyond analytics: index.html',
  ]);
});

test('any other difference fails, in HTML or any other file', (t) => {
  const tested = makeSite(t, { 'index.html': page(false), 'a.css': 'x' });
  const deployed = makeSite(t, {
    'index.html': page(true).replace('Hi', 'Hello'),
    'a.css': 'y',
  });
  assert.deepEqual(compareBuilds(tested, deployed, UMAMI).problems.sort(), [
    'differs beyond analytics: index.html',
    'differs: a.css',
  ]);
});

test('added and missing files fail', (t) => {
  const tested = makeSite(t, { 'a.txt': '1', 'b.txt': '2' });
  const deployed = makeSite(t, { 'a.txt': '1', 'c.txt': '3' });
  assert.deepEqual(compareBuilds(tested, deployed, OFF).problems, [
    'missing from deploy: b.txt',
    'not in tested build: c.txt',
  ]);
});

test('a page missing the tracker fails when analytics is on', (t) => {
  const tested = makeSite(t, { 'index.html': page(false) });
  const deployed = makeSite(t, { 'index.html': page(false) });
  assert.deepEqual(compareBuilds(tested, deployed, UMAMI).problems, [
    'no umami tracker: index.html',
  ]);
});
