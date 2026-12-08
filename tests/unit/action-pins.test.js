const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.join(__dirname, '..', '..');
const github = path.join(repoRoot, '.github');

// Every file whose `uses:` lines Dependabot is expected to keep current: the
// workflows plus each composite action under .github/actions/.
function actionFiles() {
  const files = fs
    .readdirSync(path.join(github, 'workflows'))
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => path.join('.github', 'workflows', f));
  const actionsDir = path.join(github, 'actions');
  for (const name of fs.existsSync(actionsDir) ? fs.readdirSync(actionsDir) : []) {
    for (const f of ['action.yml', 'action.yaml']) {
      if (fs.existsSync(path.join(actionsDir, name, f))) {
        files.push(path.join('.github', 'actions', name, f));
      }
    }
  }
  return files;
}

// Remote `uses:` references (local `./…` actions carry no pin).
function remoteUses(src) {
  const refs = [];
  for (const m of src.matchAll(/^\s*(?:-\s+)?uses:\s*([^\s#]+)(?:\s*#\s*(\S+))?/gm)) {
    if (m[1].startsWith('./')) continue;
    const [action, ref] = m[1].split('@');
    refs.push({ action, ref, comment: m[2] });
  }
  return refs;
}

// The `directory:` / `directories:` values of the github-actions entry.
function dependabotActionDirs(src) {
  const entries = src.split(/^\s*- package-ecosystem:/m).slice(1);
  const entry = entries.find((e) => /^\s*"?github-actions"?/.test(e));
  assert.ok(entry, 'dependabot.yml has no github-actions entry');
  const dirs = [];
  const single = entry.match(/^\s*directory:\s*"?([^"\n]+)"?/m);
  if (single) dirs.push(single[1].trim());
  const list = entry.match(/^\s*directories:\s*\n((?:\s*-\s*.+\n?)+)/m);
  if (list) {
    for (const m of list[1].matchAll(/-\s*"?([^"\n]+)"?/g)) dirs.push(m[1].trim());
  }
  return dirs;
}

function covers(pattern, dir) {
  if (pattern === dir) return true;
  if (pattern.endsWith('/*')) {
    const parent = pattern.slice(0, -2);
    return path.posix.dirname(dir) === parent;
  }
  return false;
}

test('every remote uses: is pinned to a full commit SHA with a # vN comment', () => {
  for (const file of actionFiles()) {
    const src = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    for (const { action, ref, comment } of remoteUses(src)) {
      assert.match(ref ?? '', /^[0-9a-f]{40}$/, `${file}: ${action} is not SHA-pinned`);
      assert.match(comment ?? '', /^v\d+/, `${file}: ${action} pin lacks a # vN comment`);
    }
  }
});

// Two SHAs for one action means Dependabot bumped one copy and missed the
// other — exactly how the composite's setup-node drifted (#512).
test('each action resolves to a single SHA across workflows and composite actions', () => {
  const seen = new Map();
  for (const file of actionFiles()) {
    const src = fs.readFileSync(path.join(repoRoot, file), 'utf8');
    for (const { action, ref } of remoteUses(src)) {
      if (!seen.has(action)) seen.set(action, new Map());
      seen.get(action).set(ref, file);
    }
  }
  for (const [action, refs] of seen) {
    assert.equal(
      refs.size,
      1,
      `${action} is pinned to ${refs.size} SHAs: ` +
        [...refs].map(([ref, file]) => `${ref} (${file})`).join(', ')
    );
  }
});

test("dependabot's github-actions entry scans every composite action", () => {
  const dirs = dependabotActionDirs(fs.readFileSync(path.join(github, 'dependabot.yml'), 'utf8'));
  assert.ok(dirs.includes('/'), 'the github-actions entry must still scan "/"');
  const actionsDir = path.join(github, 'actions');
  for (const name of fs.existsSync(actionsDir) ? fs.readdirSync(actionsDir) : []) {
    const dir = `/.github/actions/${name}`;
    assert.ok(
      dirs.some((d) => covers(d, dir)),
      `dependabot.yml never scans ${dir}; its pins would drift from the workflows'`
    );
  }
});

test('the parsers read inline, named and list forms', () => {
  const uses = remoteUses(
    [
      '  - uses: actions/checkout@' + 'a'.repeat(40) + ' # v7',
      '    uses: ./.github/actions/local',
      '    uses: owner/repo/sub@' + 'b'.repeat(40) + ' # v1',
    ].join('\n')
  );
  assert.deepEqual(
    uses.map((u) => u.action),
    ['actions/checkout', 'owner/repo/sub']
  );
  assert.deepEqual(
    dependabotActionDirs(
      [
        'updates:',
        '  - package-ecosystem: "npm"',
        '    directory: "/"',
        '  - package-ecosystem: "github-actions"',
        '    directories:',
        '      - "/"',
        '      - "/.github/actions/*"',
        '    schedule:',
      ].join('\n')
    ),
    ['/', '/.github/actions/*']
  );
  assert.ok(covers('/.github/actions/*', '/.github/actions/x'));
  assert.ok(!covers('/', '/.github/actions/x'));
});
