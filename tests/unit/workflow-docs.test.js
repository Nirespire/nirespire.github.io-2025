const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.join(__dirname, '..', '..');
const dir = path.join(repoRoot, '.github', 'workflows');
const workflowDocs = fs.readFileSync(
  path.join(repoRoot, '.claude', 'rules', 'workflows.md'),
  'utf8'
);

// The agent docs "own the mechanics", workflows included. claude.yml — an agent
// holding `id-token: write` and an OAuth secret — went undocumented for two
// months (#475). Every workflow must be named in .claude/rules/workflows.md,
// which loads whenever a file under .github/ is read or edited, so a
// contributor changing triggers or permissions knows it exists and what it
// must keep.
for (const file of fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
  test(`${file} is documented in .claude/rules/workflows.md`, () => {
    assert.ok(
      workflowDocs.includes(`.github/workflows/${file}`),
      `${file} is missing from the Workflows list in .claude/rules/workflows.md`
    );
  });
}

// The @claude agent is limited to actors with write access only by
// claude-code-action's default. Either of these inputs widens that to anyone
// who can comment (or to bots), so neither may be set without revisiting this.
test('claude.yml keeps the default write-access check on who can invoke it', () => {
  const src = fs.readFileSync(path.join(dir, 'claude.yml'), 'utf8');
  for (const input of ['allowed_non_write_users', 'allowed_bots']) {
    assert.doesNotMatch(
      src,
      new RegExp(`^\\s*${input}\\s*:`, 'm'),
      `claude.yml sets ${input}, letting actors without write access run the agent`
    );
  }
});
