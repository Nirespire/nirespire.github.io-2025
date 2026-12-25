const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// #565: no workflow ran the sender. It must run before the fetch (receivers
// verify against the deployed page) and its record must be committed.
test('the Raindrop workflow sends webmentions and keeps the record', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '../../.github/workflows/update-raindrop.reads.yml'),
    'utf8'
  );
  const send = src.indexOf('node scripts/send-webmentions.js');
  assert.ok(send !== -1, 'the workflow never sends webmentions');
  assert.ok(send < src.indexOf('node scripts/fetch-raindrop.js'), 'send before fetching');
  assert.match(src, /git add .*src\/_data\/sent-webmentions\.json/);
});
