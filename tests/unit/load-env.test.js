const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { loadEnv } = require('../../src/_lib/load-env.js');

// loadEnv replaced dotenv; these pin the two dotenv behaviours the scripts and
// the analytics data file rely on.

test('loads variables from the file without overriding ones already set', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-env-'));
  const file = path.join(dir, '.env');
  fs.writeFileSync(file, 'LOAD_ENV_TEST_PRESET=from-file\nLOAD_ENV_TEST_NEW=from-file\n');
  process.env.LOAD_ENV_TEST_PRESET = 'from-environment';
  t.after(() => {
    delete process.env.LOAD_ENV_TEST_PRESET;
    delete process.env.LOAD_ENV_TEST_NEW;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  loadEnv(file);

  assert.strictEqual(process.env.LOAD_ENV_TEST_PRESET, 'from-environment');
  assert.strictEqual(process.env.LOAD_ENV_TEST_NEW, 'from-file');
});

test('a missing file is not an error (CI has no .env)', () => {
  assert.doesNotThrow(() => loadEnv(path.join(os.tmpdir(), 'no-such-dir', '.env')));
});

test('other failures still surface', () => {
  // A directory where the file should be: EISDIR, not ENOENT.
  assert.throws(
    () => loadEnv(os.tmpdir()),
    (err) => err.code !== 'ENOENT'
  );
});
