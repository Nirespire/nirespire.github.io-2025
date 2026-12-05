const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.join(__dirname, '..', '..');

// `playwright install --with-deps` runs apt-get. On 2026-11-19 a stalled Ubuntu
// mirror hung it for 1,196 s until the job timeout cancelled a main deploy
// (#476). Every CI invocation must be bounded by timeout(1) — composite-action
// steps cannot take `timeout-minutes` — so a hung mirror costs one retry, not
// the run.
function ciFiles() {
  const workflows = path.join(repoRoot, '.github', 'workflows');
  const actions = path.join(repoRoot, '.github', 'actions');
  return [
    ...fs.readdirSync(workflows).map((f) => path.join(workflows, f)),
    ...fs
      .readdirSync(actions, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(actions, entry.name, 'action.yml'))
      .filter((file) => fs.existsSync(file)),
  ].filter((file) => /\.ya?ml$/.test(file));
}

function unboundedInstalls(src) {
  return src
    .split('\n')
    .map((line, i) => ({ line: i + 1, text: line }))
    .filter(({ text }) => /npx playwright install/.test(text) && !/^\s*#/.test(text))
    .filter(({ text }) => !/\btimeout\b[^|&;]*npx playwright install/.test(text));
}

for (const file of ciFiles()) {
  const rel = path.relative(repoRoot, file);
  test(`${rel}: every playwright install is bounded by timeout`, () => {
    const offenders = unboundedInstalls(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(
      offenders.map(({ line, text }) => `${rel}:${line}: ${text.trim()}`),
      [],
      'wrap `npx playwright install` in `timeout <secs>` — a stalled apt mirror otherwise hangs the job'
    );
  });
}

test('the scan flags a bare install and accepts a bounded one', () => {
  assert.strictEqual(unboundedInstalls('      run: npx playwright install --with-deps').length, 1);
  assert.strictEqual(
    unboundedInstalls('        timeout -k 30 300 npx playwright install --with-deps || {').length,
    0
  );
  assert.strictEqual(unboundedInstalls('  # npx playwright install in a comment').length, 0);
});
