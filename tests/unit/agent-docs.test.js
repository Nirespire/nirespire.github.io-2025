'use strict';

// Guards the agent context layout (docs/decisions/0004-agent-context-layout.md).
//
// CLAUDE.md is loaded into every agent session, so it has a line budget; the
// detail lives in path-scoped rules (.claude/rules/*.md) and skills
// (.claude/skills/*/SKILL.md). Those fail silently: a rule whose `paths:` no
// longer match any file simply never loads, a skill with bad frontmatter is
// never offered, and a renamed file leaves every doc that names it pointing
// nowhere. These tests turn each of those into a failure.

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const repoRoot = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');
const lines = (text) => text.replace(/\n$/, '').split('\n').length;

const CLAUDE_MD_MAX_LINES = 160;
const RULE_MAX_LINES = 150;
const SKILL_MAX_LINES = 500;

const RULES_DIR = '.claude/rules';
const SKILLS_DIR = '.claude/skills';
const DECISIONS_DIR = 'docs/decisions';

const rules = fs
  .readdirSync(path.join(repoRoot, RULES_DIR))
  .filter((f) => f.endsWith('.md'))
  .map((f) => `${RULES_DIR}/${f}`);
const skills = fs
  .readdirSync(path.join(repoRoot, SKILLS_DIR), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
const decisions = fs
  .readdirSync(path.join(repoRoot, DECISIONS_DIR))
  .filter((f) => f.endsWith('.md'))
  .map((f) => `${DECISIONS_DIR}/${f}`);
const agentDocs = [
  'CLAUDE.md',
  ...rules,
  ...skills.map((s) => `${SKILLS_DIR}/${s}/SKILL.md`),
  ...decisions,
];

// Tracked plus untracked-but-not-ignored files, so a new file counts locally.
const repoFiles = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  cwd: repoRoot,
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean);

// Minimal YAML frontmatter reader: `key: value` scalars and `key:` followed by
// `  - "item"` lists — the only shapes Claude Code's rule and skill files use.
function frontmatter(text, file) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(match, `${file} has no YAML frontmatter`);
  const data = {};
  let listKey = null;
  for (const line of match[1].split('\n')) {
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item && listKey) {
      data[listKey].push(item[1].replace(/^["']|["']$/g, ''));
      continue;
    }
    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    assert.ok(pair, `${file}: cannot parse frontmatter line "${line}"`);
    if (pair[2] === '') {
      listKey = pair[1];
      data[listKey] = [];
    } else {
      listKey = null;
      data[pair[1]] = pair[2].replace(/^["']|["']$/g, '');
    }
  }
  return data;
}

// GitHub's heading anchors: lowercase, punctuation dropped, spaces to hyphens.
function anchors(markdown) {
  return new Set(
    [...markdown.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) =>
      m[1]
        .trim()
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/\s/g, '-')
    )
  );
}

test(`CLAUDE.md stays within ${CLAUDE_MD_MAX_LINES} lines`, () => {
  const count = lines(read('CLAUDE.md'));
  assert.ok(
    count <= CLAUDE_MD_MAX_LINES,
    `CLAUDE.md is ${count} lines. It loads into every session: move detail into the ` +
      `.claude/rules/ file whose paths cover it, or compress, rather than raising the cap.`
  );
});

for (const rule of rules) {
  test(`${rule} is path-scoped to files that exist`, () => {
    const text = read(rule);
    assert.ok(lines(text) <= RULE_MAX_LINES, `${rule} exceeds ${RULE_MAX_LINES} lines`);
    const { paths } = frontmatter(text, rule);
    assert.ok(
      Array.isArray(paths) && paths.length > 0,
      `${rule} needs a non-empty \`paths:\` list — without one it loads in every session`
    );
    for (const glob of paths) {
      assert.ok(
        repoFiles.some((file) => path.matchesGlob(file, glob)),
        `${rule}: \`${glob}\` matches no file in the repo, so this rule would never load for it`
      );
    }
  });
}

for (const skill of skills) {
  test(`${SKILLS_DIR}/${skill}/SKILL.md is a well-formed skill`, () => {
    const file = `${SKILLS_DIR}/${skill}/SKILL.md`;
    const text = read(file);
    assert.ok(lines(text) <= SKILL_MAX_LINES, `${file} exceeds ${SKILL_MAX_LINES} lines`);
    const data = frontmatter(text, file);
    assert.strictEqual(data.name, skill, `${file}: \`name\` must match its directory`);
    assert.ok(data.description?.length >= 40, `${file}: \`description\` says when to use it`);
  });
}

test('the stacked-pr skill never runs without being invoked', () => {
  // It rewrites and force-pushes branches.
  const file = `${SKILLS_DIR}/stacked-pr/SKILL.md`;
  assert.strictEqual(frontmatter(read(file), file)['disable-model-invocation'], 'true');
});

test('CLAUDE.md points to every rule, skill and decision record', () => {
  const claudeMd = read('CLAUDE.md');
  for (const doc of [...rules, ...decisions, ...skills.map((s) => `${SKILLS_DIR}/${s}`)]) {
    assert.ok(
      claudeMd.includes(doc.replace(`${RULES_DIR}/`, '')),
      `CLAUDE.md does not mention ${doc}`
    );
  }
});

// Relative markdown links, with their #anchor when the target is markdown.
for (const doc of agentDocs) {
  test(`${doc}: relative links resolve`, () => {
    const text = read(doc);
    for (const [, target] of text.matchAll(/\]\((\.{1,2}\/[^)\s]+)\)/g)) {
      const [rel, anchor] = target.split('#');
      const resolved = path.join(repoRoot, path.dirname(doc), rel);
      assert.ok(fs.existsSync(resolved), `${doc} links to missing ${target}`);
      if (anchor && rel.endsWith('.md')) {
        assert.ok(
          anchors(fs.readFileSync(resolved, 'utf8')).has(anchor),
          `${doc} links to #${anchor}, which ${rel} has no heading for`
        );
      }
    }
  });
}

// Backticked repo paths (`scripts/compare-builds.js`, `.github/rulesets/main.json`).
// Globs and output paths are skipped; everything else must exist, so renaming a
// file fails here instead of leaving stale docs.
const PATH_ROOTS = /^(src|scripts|tests|static|archive|docs|\.github|\.githooks|\.claude)\//;
// Paths the docs name precisely because they must not exist in the tree.
const ABSENT_BY_DESIGN = {
  'src/assets/css/tailwind-built.css': 'build output, gitignored; docs say never edit it',
  '.github/ISSUE_TEMPLATE/': 'community health file the audit skill says not to add (#263)',
  '.github/PULL_REQUEST_TEMPLATE.md':
    'community health file the audit skill says not to add (#263)',
};
for (const doc of agentDocs) {
  test(`${doc}: backticked repo paths exist`, () => {
    for (const [, ref] of read(doc).matchAll(/`([^`\s]+)`/g)) {
      if (!PATH_ROOTS.test(ref) || /[*{}]/.test(ref) || ref in ABSENT_BY_DESIGN) continue;
      assert.ok(fs.existsSync(path.join(repoRoot, ref)), `${doc} names missing path ${ref}`);
    }
  });
}

// README.md is the human landing page; the agent docs own the mechanics, and a
// fact told in both drifts (#515). Prose can't be diffed, so catch the likeliest
// re-duplication instead: the README growing its own script reference, or
// re-describing how CI runs `verify`.
const README_MAX_NPM_SCRIPTS = 3;
test('README.md leaves the mechanics to the agent docs', () => {
  const readme = read('README.md');
  const scripts = new Set([...readme.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]));
  assert.ok(
    scripts.size <= README_MAX_NPM_SCRIPTS,
    `README.md names ${scripts.size} npm scripts (${[...scripts].join(', ')}); the script ` +
      `reference lives in CLAUDE.md — link to it instead`
  );
  assert.ok(
    !readme.includes('setup-and-test'),
    'README.md describes how CI runs verify; that belongs to .claude/rules/workflows.md'
  );
  for (const [, target] of readme.matchAll(/\]\((\.\/[^)\s#]+)(?:#[^)\s]*)?\)/g)) {
    assert.ok(fs.existsSync(path.join(repoRoot, target)), `README.md links to missing ${target}`);
  }
});
