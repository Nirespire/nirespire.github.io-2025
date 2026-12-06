// scripts/compare-builds.js
//
// Proves the build that deploy.yml publishes is the build that was tested.
//
// `npm run verify` tests an analytics-off build: that is deliberate (the E2E
// suite asserts the analytics-off path, and tests, previews and Lighthouse must
// never load the tracker). The deploy job then rebuilds with the umami
// variables, and until this check that second build shipped unexamined — any
// difference between the two, intended or not, went straight to production.
//
// Usage: node scripts/compare-builds.js <tested-site-dir> <deploy-site-dir>
//
// Passes only if the two trees hold the same files and every file is
// byte-identical, except that, when analytics is enabled for the deploy build
// (the same UMAMI_* variables the build read), each HTML page may differ by
// exactly what analytics adds — the umami origin in the CSP's script-src and
// connect-src, and the tracker <script> — and every page that loads
// /assets/js/analytics.js must actually carry that tracker.

const fs = require('fs');
const path = require('path');
const { buildUmamiConfig } = require('../src/_data/analytics.js');

function listFiles(root) {
  const out = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  })(root);
  return out.sort();
}

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Remove what an analytics-on build adds to one HTML page. Returns the page as
// the analytics-off build would have rendered it, and whether a tracker was
// found, so the caller can require one.
function stripAnalytics(html, umami) {
  if (!umami.enabled) return { html, tracker: false };

  const tracker = new RegExp(
    // The blank line and comment that precede the tag in base.njk, if present.
    String.raw`(?:\n[ \t]*\n[ \t]*<!-- umami[\s\S]*?-->)?\n[ \t]*` +
      `<script src="${escapeRegExp(umami.src)}" data-website-id="${escapeRegExp(umami.websiteId)}"[^>]*></script>`,
    'g'
  );
  const trackers = html.match(tracker) ?? [];
  let stripped = html.replace(tracker, '');

  // The origin is appended to script-src and connect-src inside the CSP meta.
  stripped = stripped.replace(
    /<meta http-equiv="Content-Security-Policy" content="[^"]*">/g,
    (meta) => meta.split(` ${umami.origin};`).join(';')
  );

  return { html: stripped, tracker: trackers.length === 1 };
}

function compareBuilds(testedDir, deployDir, umami = buildUmamiConfig()) {
  const problems = [];
  const tested = listFiles(testedDir);
  const deployed = listFiles(deployDir);

  const testedSet = new Set(tested);
  const deployedSet = new Set(deployed);
  for (const file of tested)
    if (!deployedSet.has(file)) problems.push(`missing from deploy: ${file}`);
  for (const file of deployed)
    if (!testedSet.has(file)) problems.push(`not in tested build: ${file}`);

  for (const file of deployed) {
    if (!testedSet.has(file)) continue;
    const a = fs.readFileSync(path.join(testedDir, file));
    const b = fs.readFileSync(path.join(deployDir, file));
    const isHtml = file.endsWith('.html') && !file.startsWith('archive/');

    if (!isHtml) {
      if (!a.equals(b)) problems.push(`differs: ${file}`);
      continue;
    }

    const { html, tracker } = stripAnalytics(b.toString('utf8'), umami);
    if (html !== a.toString('utf8')) {
      problems.push(`differs beyond analytics: ${file}`);
    } else if (umami.enabled && a.includes('/assets/js/analytics.js') && !tracker) {
      problems.push(`no umami tracker: ${file}`);
    }
  }

  return { files: deployed.length, problems };
}

if (require.main === module) {
  const [testedDir, deployDir] = process.argv.slice(2);
  if (!testedDir || !deployDir) {
    console.error('Usage: node scripts/compare-builds.js <tested-site-dir> <deploy-site-dir>');
    process.exit(2);
  }
  const umami = buildUmamiConfig();
  const { files, problems } = compareBuilds(testedDir, deployDir, umami);
  if (problems.length) {
    console.error(`The deploy build is not the tested build (${problems.length} problems):`);
    for (const problem of problems.slice(0, 50)) console.error(`  ${problem}`);
    process.exit(1);
  }
  console.log(
    `Deploy build matches the tested build: ${files} files` +
      (umami.enabled
        ? `, differing only by umami analytics (${umami.origin}).`
        : ', byte-identical.')
  );
}

module.exports = { compareBuilds, stripAnalytics, listFiles };
