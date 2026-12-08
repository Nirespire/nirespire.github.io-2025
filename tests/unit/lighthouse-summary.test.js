const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  pagePath,
  summaryRows,
  renderSummary,
  summarize,
} = require('../../scripts/lighthouse-summary.js');

// Shapes mirror LHCI 0.15's filesystem upload: manifest.json entries and the
// Lighthouse result JSON they point at.
const lhr = (lcp, docBytes) => ({
  audits: {
    'largest-contentful-paint': { numericValue: lcp },
    'cumulative-layout-shift': { numericValue: 0.0123 },
    'resource-summary': {
      details: {
        items: [
          { resourceType: 'document', transferSize: docBytes },
          { resourceType: 'image', transferSize: 1 },
        ],
      },
    },
  },
});

function writeReports(dir, entries) {
  const manifest = entries.map(({ url, representative, report, file }) => {
    if (report) fs.writeFileSync(path.join(dir, file), JSON.stringify(report));
    return {
      url,
      isRepresentativeRun: representative,
      // Absolute path from another machine: only the basename is trusted.
      jsonPath: `/home/runner/work/x/.lighthouseci/reports/${file}`,
      summary: { performance: 0.874, accessibility: 1 },
    };
  });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
}

test('pagePath drops the random LHCI port and decodes the path', () => {
  assert.equal(pagePath('http://localhost:36457/tags/a%20b/index.html'), '/tags/a b/index.html');
  assert.equal(pagePath('not a url'), 'not a url');
});

test('summarize reports only representative runs, resolving reports next to the manifest', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-summary-'));
  writeReports(dir, [
    {
      url: 'http://localhost:1/index.html',
      representative: true,
      report: lhr(1234.4, 6386),
      file: 'a.json',
    },
    {
      url: 'http://localhost:1/index.html',
      representative: false,
      report: lhr(9999, 1),
      file: 'b.json',
    },
    {
      url: 'http://localhost:1/blog/index.html',
      representative: true,
      report: null,
      file: 'missing.json',
    },
  ]);
  const out = summarize(dir);
  assert.match(out, /\| `\/index\.html` \| 87 \| 100 \| 1234 ms \| 0\.012 \| 6\.2 KB \|/);
  assert.match(out, /\| `\/blog\/index\.html` \| 87 \| 100 \| — \| — \| — \|/);
  assert.doesNotMatch(out, /9999/);
  assert.match(out, /lighthouse-reports/);
});

test('summarize says so when Lighthouse CI wrote no manifest', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-summary-'));
  assert.match(summarize(dir), /did not finish/);
});

test('rows tolerate a report without the audits', () => {
  const rows = summaryRows(
    [{ url: 'http://localhost:1/a/', isRepresentativeRun: true, summary: {} }],
    () => ({})
  );
  assert.deepEqual(rows, [
    {
      page: '/a/',
      performance: undefined,
      accessibility: undefined,
      lcp: undefined,
      cls: undefined,
      document: undefined,
    },
  ]);
  assert.match(renderSummary(rows), /\| `\/a\/` \| — \| — \| — \| — \| — \|/);
});
