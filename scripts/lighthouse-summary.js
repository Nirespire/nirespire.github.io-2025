// scripts/lighthouse-summary.js
//
// Writes a per-URL table of the Lighthouse CI results to the job summary.
//
// The performance score, LCP and uses-responsive-images assertions are `warn`
// (timing-based, flaky on shared runners), and a warning does not fail the
// job — so without this a performance regression on a PR is visible only in
// the raw log of a green check (#518). lighthouse.yml also uploads the full
// reports as an artifact; this table puts the numbers on the run page.
//
// Usage: node scripts/lighthouse-summary.js [reports-dir]
// Appends to $GITHUB_STEP_SUMMARY when set, else prints to stdout. Never
// fails the job: a missing manifest (LHCI died before writing) is reported in
// the table's place.

const fs = require('fs');
const path = require('path');

const pct = (score) => (typeof score === 'number' ? String(Math.round(score * 100)) : '—');
const ms = (value) => (typeof value === 'number' ? `${Math.round(value)} ms` : '—');
const kb = (bytes) => (typeof bytes === 'number' ? `${(bytes / 1024).toFixed(1)} KB` : '—');

// The path part of an audited URL; LHCI serves staticDistDir on a random port.
function pagePath(url) {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return url;
  }
}

// One row per representative run (the median of numberOfRuns) from LHCI's
// filesystem-upload manifest. `readReport(entry)` returns the parsed LHR JSON
// or null.
function summaryRows(manifest, readReport) {
  return manifest
    .filter((entry) => entry.isRepresentativeRun)
    .map((entry) => {
      const lhr = readReport(entry);
      const audits = (lhr && lhr.audits) || {};
      const items = audits['resource-summary']?.details?.items || [];
      const doc = items.find((item) => item.resourceType === 'document');
      return {
        page: pagePath(entry.url),
        performance: entry.summary?.performance,
        accessibility: entry.summary?.accessibility,
        lcp: audits['largest-contentful-paint']?.numericValue,
        cls: audits['cumulative-layout-shift']?.numericValue,
        document: doc?.transferSize,
      };
    });
}

function renderSummary(rows) {
  const lines = [
    '### Lighthouse',
    '',
    '| Page | Performance | Accessibility | LCP | CLS | Document (transfer) |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const row of rows) {
    const cls = typeof row.cls === 'number' ? row.cls.toFixed(3) : '—';
    lines.push(
      `| \`${row.page}\` | ${pct(row.performance)} | ${pct(row.accessibility)} | ` +
        `${ms(row.lcp)} | ${cls} | ${kb(row.document)} |`
    );
  }
  lines.push(
    '',
    'Median of the configured runs. Performance and LCP are warn-only: compare ' +
      'with the base branch, and download the `lighthouse-reports` artifact for the full reports.',
    ''
  );
  return lines.join('\n');
}

function summarize(reportsDir) {
  const manifestPath = path.join(reportsDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    return `### Lighthouse\n\nNo report manifest at \`${manifestPath}\`; Lighthouse CI did not finish.\n`;
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  // jsonPath is absolute on the machine that ran LHCI; resolve it next to the
  // manifest so a downloaded artifact summarizes too.
  const readReport = (entry) => {
    const file = path.join(reportsDir, path.basename(entry.jsonPath || ''));
    return entry.jsonPath && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  };
  return renderSummary(summaryRows(manifest, readReport));
}

if (require.main === module) {
  const out = summarize(process.argv[2] || '.lighthouseci/reports');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out);
  else process.stdout.write(out);
}

module.exports = { pagePath, summaryRows, renderSummary, summarize };
