const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../../.github/workflows');

// #571: a job that installs dependencies runs third-party code, so it must not
// hold a write token. These are the exceptions, each with its reason.
const ALLOWED = {
  'generate-hallucinations.yml/generate-hallucinations': 'commits the generated data to main',
  'update-raindrop.reads.yml/update-raindrop-reads': 'commits the synced reads to main',
  'update-webmentions.yml/update-webmentions': 'commits the fetched mentions to main',
};

// A job's permissions block replaces the workflow-level one.
function writeScopes(block) {
  const match = /^( *)permissions:(.*)\n((?:\1 +.*\n|\s*\n)*)/m.exec(block);
  if (!match) return null;
  return /write/.test(match[2] + match[3]);
}

const installs = (body) =>
  /\bnpm (ci|install)\b|uses: \.\/\.github\/actions\/setup-and-test/.test(body);

test('jobs that install dependencies hold no write scope unless allow-listed', () => {
  const found = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.yml'))) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const start = src.search(/^jobs:/m);
    const top = writeScopes(src.slice(0, start));
    const jobs = src.slice(start);
    for (const [, id, body] of jobs.matchAll(/^ {2}([\w-]+):\n((?: {4}.*\n|\s*\n)*)/gm)) {
      if (installs(body) && (writeScopes(body) ?? top)) found.push(`${file}/${id}`);
    }
  }
  assert.deepEqual(found.sort(), Object.keys(ALLOWED).sort());
});
