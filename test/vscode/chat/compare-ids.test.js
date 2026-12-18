// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The comparisons' cases (lib/cx-compare.js casesOf over test/vscode/chat/compare/): a conversation id two modules
 * both give is refused, since the copy written last would take the other's place in both pages; cases of one module
 * may share a conversation.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { casesOf } = require('./lib/cx-compare');

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cx-compare-ids-'));
const conv = (id) => ({ rollouts: [{ id, lines: [] }] });
const module_ = (dir, name, cases) => fs.writeFileSync(path.join(dir, `${name}.js`),
  `'use strict';\nmodule.exports = { cases: () => ${JSON.stringify(cases)} };\n`);

test('no two modules of the comparisons give one conversation id', () => {
  const cwd = scratch();
  const cases = casesOf({ cwd, now: Date.now() });
  const owner = new Map();
  for (const c of cases) for (const r of c.rollouts) {
    const was = owner.get(r.id);
    assert.ok(!was || was === c.module, `${r.id}: ${was} and ${c.module}`);
    owner.set(r.id, c.module);
  }
  assert.ok(cases.some((c) => c.module === 'jumps'), 'the jump watch\'s cases are among them');
});

test('a conversation id another module gives is refused, and one shared by cases of one module is not', () => {
  const dir = scratch();
  const id = '01a2c0de-0000-7000-8000-000000000001';
  module_(dir, 'a', [{ name: 'one', ...conv(id) }, { name: 'two', ...conv(id) }]);
  assert.strictEqual(casesOf({ cwd: dir, now: 0, dir }).length, 2);
  module_(dir, 'b', [{ name: 'three', ...conv(id.toUpperCase()) }]);
  assert.throws(() => casesOf({ cwd: dir, now: 0, dir }), /b\/three: its conversation .* is also a\/one's/);
});
