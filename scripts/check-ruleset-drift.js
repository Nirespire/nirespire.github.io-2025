// Compares the rules GitHub enforces on `main` with .github/rulesets/main.json
// (#559): GitHub never reads that file, so only a person importing it applies it.
const fs = require('fs');
const path = require('path');

const RULESET_PATH = path.join(__dirname, '../.github/rulesets/main.json');

// Live rules come from GET /repos/{owner}/{repo}/rules/branches/{branch}.
// Returns one message per rule or required check the file has and `main` lacks.
function findDrift(expected, live) {
  const problems = [];
  const contexts = (rules) =>
    rules
      .filter((rule) => rule.type === 'required_status_checks')
      .flatMap((rule) => rule.parameters.required_status_checks.map((check) => check.context));
  for (const rule of expected) {
    if (!live.some((other) => other.type === rule.type)) {
      problems.push(`missing rule: ${rule.type}`);
    }
  }
  const enforced = new Set(contexts(live));
  for (const context of contexts(expected)) {
    if (!enforced.has(context)) problems.push(`check not required: ${context}`);
  }
  return problems;
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || 'Nirespire/nirespire.github.io-2025';
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'ruleset-drift' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${repo}/rules/branches/main`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}`);
  const { rules } = JSON.parse(fs.readFileSync(RULESET_PATH, 'utf8'));
  const problems = findDrift(rules, await res.json());
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) {
    console.error('Re-import .github/rulesets/main.json (README: Branch ruleset).');
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { findDrift };
