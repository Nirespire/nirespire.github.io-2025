const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// .github/rulesets/main.json is the branch ruleset for `main`, kept as code so
// the settings README.md calls required are reviewed like any other change
// instead of drifting in the UI. It is applied by importing it (README:
// "Branch ruleset"). A required check whose name no job produces would block
// every PR forever, and a renamed job would silently stop being required — so
// every required context must be a check some pull_request workflow emits.

const repoRoot = path.join(__dirname, '..', '..');
const ruleset = JSON.parse(
  fs.readFileSync(path.join(repoRoot, '.github', 'rulesets', 'main.json'), 'utf8')
);
const rule = (type) => ruleset.rules.find((r) => r.type === type);
const GITHUB_ACTIONS_APP_ID = 15368;

// Check-run names the PR workflows produce: the job's `name:` if it sets one,
// else its id, with a `(value)` suffix per entry of a one-key matrix.
function pullRequestCheckNames() {
  const names = new Set();
  const dir = path.join(repoRoot, '.github', 'workflows');
  for (const file of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const on = /^on:\n([\s\S]*?)^\S/m.exec(src)?.[1] ?? '';
    if (!/^\s+pull_request:/m.test(on)) continue;
    const jobs = src.slice(src.search(/^jobs:/m));
    for (const [, id, body] of jobs.matchAll(/^ {2}([\w-]+):\n((?: {4}.*\n|\s*\n)*)/gm)) {
      const name = /^ {4}name:\s*(.+)$/m.exec(body)?.[1].trim() ?? id;
      const matrix = /^ {8}[\w-]+:\s*\[([^\]]+)\]/m.exec(body);
      if (matrix) {
        for (const value of matrix[1].split(',')) names.add(`${name} (${value.trim()})`);
      } else {
        names.add(name);
      }
    }
  }
  return names;
}

test('the ruleset targets the default branch and is enforced', () => {
  assert.strictEqual(ruleset.target, 'branch');
  assert.strictEqual(ruleset.enforcement, 'active');
  assert.deepStrictEqual(ruleset.conditions.ref_name.include, ['~DEFAULT_BRANCH']);
});

test('every required status check is produced by a pull_request workflow', () => {
  const produced = pullRequestCheckNames();
  const required = rule('required_status_checks').parameters.required_status_checks;
  assert.ok(required.length > 0);
  for (const { context, integration_id } of required) {
    assert.ok(produced.has(context), `no pull_request workflow job emits "${context}"`);
    assert.strictEqual(integration_id, GITHUB_ACTIONS_APP_ID, `${context} must come from Actions`);
  }
});

test('the verify gate (pr-test.yml) is required', () => {
  const contexts = rule('required_status_checks').parameters.required_status_checks.map(
    (c) => c.context
  );
  assert.ok(contexts.includes('test'));
});

test('only merge commits are allowed, so stacked PRs are never squashed', () => {
  assert.deepStrictEqual(rule('pull_request').parameters.allowed_merge_methods, ['merge']);
});

test('deletion and force-pushes stay blocked', () => {
  assert.ok(rule('deletion'));
  assert.ok(rule('non_fast_forward'));
});

// Not the GitHub Actions app: GitHub rejects it as a bypass actor on a
// repository owned by a person, so the content-sync jobs push with a deploy key.
test('only a deploy key may bypass (content-sync pushes)', () => {
  assert.deepStrictEqual(
    ruleset.bypass_actors.map((a) => [a.actor_type, a.actor_id]),
    [['DeployKey', null]]
  );
});
