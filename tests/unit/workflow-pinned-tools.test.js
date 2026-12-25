const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const github = path.join(__dirname, '../../.github');

// #570: a workflow fetched the newest release of a CLI and ran it with the API
// key, bypassing the lockfile and the Dependabot cooldown.
const EXACT = /@\d+\.\d+\.\d+(?![\w.])/;
const unpinned = (line) =>
  /\bnpm (?:install|i|add)\s+(?:-\S+\s+)*[@a-z]|\bnpx\s+(?:--yes|-y)\s/.test(line) &&
  !EXACT.test(line);

test('no workflow installs or runs an unpinned package', () => {
  const dirs = [path.join(github, 'workflows'), path.join(github, 'actions', 'setup-and-test')];
  for (const dir of dirs) {
    for (const file of fs.readdirSync(dir)) {
      const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n');
      assert.deepEqual(lines.filter(unpinned), [], `${file}: pin it in .github/tools/`);
    }
  }
});

test('the check catches the forms #570 reported', () => {
  assert.ok(unpinned('run: npm install --no-save @anthropic-ai/claude-code'));
  assert.ok(unpinned('run: npx --yes @lhci/cli@0.15.x autorun'));
  assert.ok(!unpinned('run: npx --yes @lhci/cli@0.15.1 autorun'));
  assert.ok(!unpinned('run: npm ci --prefix .github/tools/lhci'));
});

test('every CI tool is pinned to an exact version with a lockfile', () => {
  for (const name of fs.readdirSync(path.join(github, 'tools'))) {
    const dir = path.join(github, 'tools', name);
    const { devDependencies } = require(path.join(dir, 'package.json'));
    for (const [dep, version] of Object.entries(devDependencies)) {
      assert.match(version, /^\d+\.\d+\.\d+$/, `${name}: ${dep}`);
    }
    assert.ok(fs.existsSync(path.join(dir, 'package-lock.json')), `${name} has no lockfile`);
  }
});
