const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const pkg = require(path.join(root, 'package.json'));

// #573: types for a newer Node let `tsc` accept APIs the runtime lacks.
test('@types/node and engines follow the major in .nvmrc', () => {
  const major = fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim().split('.')[0];
  const majorOf = (range) => /\d+/.exec(range)[0];
  assert.equal(majorOf(pkg.devDependencies['@types/node']), major);
  assert.equal(majorOf(pkg.engines.node), major);
});
