const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', '..', '.github', 'workflows');
const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));

// A push or merge made with GITHUB_TOKEN starts no workflow, so anything that
// lands on main that way has to get deploy.yml dispatched for it (#544).
const dispatchesDeploy = (src) =>
  /createWorkflowDispatch\([^)]*workflow_id:\s*'deploy\.yml'/.test(src);
const pushes = (src) => /^\s*(?:if\s.*)?git push\b/m.test(src) || /&& git push\b/.test(src);
const merges = (src) => /\bgh pr merge\b/.test(src);

for (const file of files.filter((f) => pushes(read(f)))) {
  test(`${file}: a workflow that pushes dispatches deploy.yml`, () => {
    assert.ok(
      dispatchesDeploy(read(file)),
      `${file} pushes but never dispatches deploy.yml, so the commit is not deployed`
    );
  });
}

// An auto-merge lands after the job that queued it has finished, and raises no
// event, so only a schedule that compares main's HEAD with deploy.yml's runs can
// deploy it. The sync workflows' dispatches do not count: they fire only when
// their own data changed.
const backstops = (src) =>
  /^ {2}schedule:/m.test(src) && dispatchesDeploy(src) && /\bhead_sha\b/.test(src);

test('workflows that merge PRs are backed by a scheduled deploy of main', () => {
  if (!files.some((f) => merges(read(f)))) return;
  assert.ok(
    files.some((f) => backstops(read(f))),
    'a workflow runs gh pr merge, but no schedule deploys a main HEAD that was missed'
  );
});

// Run the backstop's inline script against a fake API.
async function runBackstop(conclusions) {
  const block = read('deploy-backstop.yml').split(/^ +script: \|\n/m)[1];
  const AsyncFunction = (async () => {}).constructor;
  const dispatched = [];
  const github = {
    rest: {
      repos: { getBranch: async () => ({ data: { commit: { sha: 'abc' } } }) },
      actions: {
        listWorkflowRuns: async ({ head_sha }) => {
          assert.equal(head_sha, 'abc');
          return { data: { workflow_runs: conclusions.map((conclusion) => ({ conclusion })) } };
        },
        createWorkflowDispatch: async (args) => dispatched.push(args),
      },
    },
  };
  await new AsyncFunction('github', 'context', 'core', block)(
    github,
    { repo: { owner: 'o', repo: 'r' } },
    { info() {}, notice() {} }
  );
  return dispatched;
}

test('the backstop deploys a HEAD that no run covers', async () => {
  for (const conclusions of [[], ['cancelled']]) {
    const dispatched = await runBackstop(conclusions);
    assert.deepEqual(dispatched, [
      { owner: 'o', repo: 'r', workflow_id: 'deploy.yml', ref: 'main' },
    ]);
  }
});

test('the backstop leaves a HEAD alone once a run covers it', async () => {
  // null is a queued or running deploy.
  for (const conclusion of ['success', 'failure', null]) {
    assert.deepEqual(await runBackstop([conclusion]), []);
  }
});
