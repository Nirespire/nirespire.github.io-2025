const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const script = fs.readFileSync(path.join(root, 'src/assets/js/force-https.js'), 'utf8');

// Where the script sends a page loaded from `href`, or null if it stays.
function redirectFor(href) {
  let target = null;
  const { protocol, hostname } = new URL(href);
  const location = { protocol, hostname, href, replace: (url) => (target = url) };
  vm.runInNewContext(script, { window: { location } });
  return target;
}

test('plain HTTP on the live domain moves to the same URL over HTTPS', () => {
  assert.equal(
    redirectFor('http://sanjaynair.me/blog/?q=a#b'),
    'https://sanjaynair.me/blog/?q=a#b'
  );
});

test('HTTPS, localhost and other hosts stay put', () => {
  for (const href of [
    'https://sanjaynair.me/',
    'http://localhost:8080/',
    'http://127.0.0.1:8080/',
  ]) {
    assert.equal(redirectFor(href), null, href);
  }
});

test('the base layout loads it, blocking, ahead of the other scripts', () => {
  const base = fs.readFileSync(path.join(root, 'src/_includes/layouts/base.njk'), 'utf8');
  const first = base.indexOf('<script src=');
  assert.ok(base.startsWith('<script src="/assets/js/force-https.js"></script>', first));
});
