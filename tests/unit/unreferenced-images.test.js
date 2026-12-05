const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// `src/assets/images` is passthrough-copied wholesale into every Pages deploy,
// so an image nothing references still ships and still counts toward repo
// weight. logo.webp sat there unused for months (#480). Every image must be
// named — by filename — somewhere in the site source outside the images
// directory itself (a template, post, stylesheet, script or data file).

const REPO_ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(REPO_ROOT, 'src');
const IMAGES = path.join(SRC, 'assets', 'images');
const TEXT_EXTENSIONS = new Set(['.njk', '.md', '.html', '.css', '.js', '.json', '.xml', '.txt']);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

test('every image under src/assets/images is referenced by the site source', () => {
  const corpus = walk(SRC)
    .filter((file) => !file.startsWith(IMAGES + path.sep))
    .filter((file) => TEXT_EXTENSIONS.has(path.extname(file).toLowerCase()))
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');

  const unreferenced = walk(IMAGES)
    .filter((file) => !corpus.includes(path.basename(file)))
    .map((file) => path.relative(REPO_ROOT, file));

  assert.deepEqual(
    unreferenced,
    [],
    'Unreferenced images ship in every deploy — delete them, or reference them from a template/post.'
  );
});
