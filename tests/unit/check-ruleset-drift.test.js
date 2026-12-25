const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { findDrift } = require('../../scripts/check-ruleset-drift.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../.github', file), 'utf8');
const { rules } = JSON.parse(read('rulesets/main.json'));

test('no drift when main enforces what the file says', () => {
  assert.deepEqual(findDrift(rules, rules), []);
});

test('reports missing rules and checks', () => {
  const live = [{ type: 'deletion' }, { type: 'non_fast_forward' }];
  const problems = findDrift(rules, live);
  assert.ok(problems.includes('missing rule: required_status_checks'));
  assert.ok(problems.includes('check not required: test'));
});

test('auto-merge is only enabled once main requires status checks', () => {
  const src = read('workflows/dependabot-automerge.yml');
  const guard = src.indexOf('required_status_checks');
  assert.ok(guard !== -1 && guard < src.indexOf('gh pr merge --auto'));
});
