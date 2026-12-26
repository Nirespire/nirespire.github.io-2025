const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', '.github', 'workflows');

// A `push`-triggered run checks out the pushing commit by default. When runs
// queue in a concurrency group, a later run then regenerates from a stale base
// and its push conflicts with what the earlier run committed (#513). Jobs that
// push to main from a push trigger must check out `ref: main`; scheduled runs
// already start from the default-branch HEAD.
function triggersOnPush(src) {
  const on = src.match(/^on:\s*\n((?:[ \t]+.*\n|\s*\n)*)/m);
  return Boolean(on && /^ {2}push:/m.test(on[1]));
}

function checkoutBodies(src) {
  const lines = src.split('\n');
  const bodies = [];
  lines.forEach((line, i) => {
    if (!/uses:\s*actions\/checkout@/.test(line)) return;
    const indent = line.search(/\S/);
    const body = [];
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      if (next.trim() === '') continue;
      if (next.search(/\S/) < indent || /^\s*- /.test(next)) break;
      body.push(next);
    }
    bodies.push(body.join('\n'));
  });
  return bodies;
}

for (const file of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
  const src = fs.readFileSync(path.join(dir, file), 'utf8');
  const pushes = /^\s*(?:if\s.*)?git push\b/m.test(src) || /&& git push\b/.test(src);
  if (!pushes) continue;

  test(`${file}: pushes to main with the deploy key the ruleset lets through`, () => {
    assert.match(src, /SYNC_DEPLOY_KEY: \$\{\{ secrets\.SYNC_DEPLOY_KEY \}\}/);
    assert.match(src, /GIT_CONFIG_KEY_1="url\.git@github\.com:\.pushInsteadOf"/);
    assert.match(src, /^ {4}environment: github-pages$/m, 'the secret lives in that environment');
  });

  if (triggersOnPush(src)) {
    test(`${file}: a push-triggered job that pushes checks out ref: main`, () => {
      for (const body of checkoutBodies(src)) {
        assert.match(
          body,
          /^\s*ref:\s*['"]?main['"]?\s*$/m,
          `${file} pushes to main from a push trigger but checks out the pushing commit`
        );
      }
    });
  }

  if (/git pull --rebase/.test(src)) {
    test(`${file}: a git pull --rebase retry loop aborts a conflicting rebase`, () => {
      assert.match(
        src,
        /git rebase --abort/,
        `${file} retries git pull --rebase without git rebase --abort; ` +
          'a rebase stuck mid-conflict fails every later attempt'
      );
    });
  }
}

test('the trigger scan tells push from schedule', () => {
  assert.ok(triggersOnPush('on:\n  push:\n    branches: [main]\njobs:\n'));
  assert.ok(!triggersOnPush('on:\n  schedule:\n    - cron: "0 0 * * *"\njobs:\n'));
  assert.deepEqual(
    checkoutBodies('  - uses: actions/checkout@abc # v7\n    with:\n      ref: main\n  - run: x'),
    ['    with:\n      ref: main']
  );
});
