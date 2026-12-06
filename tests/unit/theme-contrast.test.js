'use strict';

// WCAG AA contrast for the theme palettes, computed from the tokens themselves.
//
// The axe scan in tests/a11y.spec.ts does not check contrast on this site in
// practice: `body` carries a linear-gradient, so axe files `color-contrast` as
// *incomplete* (never a violation) on every page it scans. theme-tokens.test.js
// keeps templates on the CSS-variable tokens; this test checks that the tokens
// those templates use are themselves readable. It parses the `:root` (dark) and
// `html.light` palettes and the body gradient's end colour from styles.css, and
// requires every text token to reach 4.5:1 — AA for normal-size text — on every
// surface token, and on both ends of that theme's body gradient.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const CSS = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'assets', 'css', 'styles.css'),
  'utf8'
);
const AA = 4.5;

// Text drawn in these colours...
const FOREGROUNDS = [
  'color-text-main',
  'color-text-secondary',
  'color-accent',
  'color-link-text',
  'color-link-hover-text',
  'color-text-interactive-strong',
  'color-code-text',
];
// ...may sit on any of these.
const SURFACES = [
  'color-bg-main',
  'color-bg-interactive-soft',
  'color-bg-interactive-strong',
  'color-code-bg',
];

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function ruleBody(selector) {
  const start = CSS.search(new RegExp(`^${escapeRegExp(selector)} \\{`, 'm'));
  assert.ok(start >= 0, `styles.css has no "${selector} {" rule`);
  return CSS.slice(start, CSS.indexOf('}', start));
}

function palette(selector) {
  const tokens = {};
  for (const [, name, hex] of ruleBody(selector).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)) {
    tokens[name] = hex.toLowerCase();
  }
  return tokens;
}

// The hardcoded far end of the body gradient (`var(--color-bg-main)` -> #hex).
function gradientEnd(selector) {
  const match = /linear-gradient\([^)]*var\(--color-bg-main\),\s*(#[0-9a-f]{6})/i.exec(
    ruleBody(selector)
  );
  assert.ok(match, `could not find the body gradient in "${selector}"`);
  return match[1].toLowerCase();
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('contrast() matches known WCAG ratios', () => {
  assert.strictEqual(contrast('#000000', '#ffffff').toFixed(2), '21.00');
  assert.strictEqual(contrast('#777777', '#ffffff').toFixed(2), '4.48');
});

const THEMES = [
  { name: 'dark', tokens: palette(':root'), gradient: gradientEnd('body') },
  { name: 'light', tokens: palette('html.light'), gradient: gradientEnd('html.light body') },
];

for (const { name, tokens, gradient } of THEMES) {
  test(`${name} theme: every text token clears AA on every surface`, () => {
    const surfaces = [
      ...SURFACES.map((token) => [token, tokens[token]]),
      ['body gradient end', gradient],
    ];
    const failures = [];
    for (const fg of FOREGROUNDS) {
      assert.ok(tokens[fg], `${name} theme does not define --${fg}`);
      for (const [surface, bg] of surfaces) {
        assert.ok(bg, `${name} theme does not define --${surface}`);
        const ratio = contrast(tokens[fg], bg);
        if (ratio < AA) failures.push(`--${fg} on ${surface}: ${ratio.toFixed(2)}:1`);
      }
    }
    assert.deepStrictEqual(failures, [], `below ${AA}:1 in the ${name} theme`);
  });
}
