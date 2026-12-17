// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Where the low-view window step (lib/claude-view-under.js) starts and how it splits the editor area: one group laid
   out anew before the first split, whatever a step before it left, the chat's group the first cell of every split, its
   sizes the editor area's pixels so that a grid taking them as pixels lays out the same cells as one taking them as
   shares, and a try after the first splitting from one whole group again rather than asking for the same layout. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'lib', 'claude-view-under.js');
const { layoutOf, SINGLE } = require(FILE);
const SRC = fs.readFileSync(FILE, 'utf8');

/* The leaves of a layout in the order the editor area hands its groups out to them. */
const leaves = (n) => (n.groups ? n.groups.flatMap(leaves) : [n]);

test('the step starts from the editor area as one group', () => {
  assert.deepStrictEqual(SINGLE, { orientation: 0, groups: [{}] });
});

test('a split puts the chat\'s group first, as wide and as high as asked, with an empty group under it and one at the right', () => {
  const l = layoutOf(0.3, 0.72);
  assert.strictEqual(l.orientation, 0);
  assert.strictEqual(l.groups.length, 2);
  assert.strictEqual(l.groups[0].size, 0.3);
  assert.strictEqual(Math.round(l.groups[1].size * 100) / 100, 0.7);
  const cells = leaves(l);
  assert.strictEqual(cells.length, 3);
  assert.strictEqual(cells[0].size, 0.72);
  assert.strictEqual(Math.round(cells[1].size * 100) / 100, 0.28);
});

test('with the editor area\'s size the split is in its pixels, the same shares of it', () => {
  const l = layoutOf(0.3, 0.72, { width: 1000, height: 800 });
  assert.strictEqual(l.groups[0].size, 300);
  assert.strictEqual(Math.round(l.groups[1].size), 700);
  const cells = leaves(l);
  assert.strictEqual(Math.round(cells[0].size), 576);
  assert.strictEqual(Math.round(cells[1].size), 224);
  assert.deepStrictEqual(layoutOf(0.25, 1, { width: 1200, height: 900 }), { orientation: 0, groups: [{ size: 300 }, { size: 900 }] });
});

test('the step reads the editor area\'s size after laying it out as one group and splits with it', () => {
  const single = SRC.indexOf("SINGLE);");
  const read = SRC.indexOf('box = await page.evaluate(');
  /* The first split is the one that lays the chat's column out to its width (lib/editor-room.js widthTo). */
  const first = SRC.indexOf('await widthTo(t, f, WIDTH, { most: 0.8, layout: (s) => layout(s, 1) });');
  assert.ok(single > 0 && read > single && first > read, { single, read, first });
  assert.match(SRC, /const layout = \(left, high\) => call\([^\n]*layoutOf\(left, high, box\)\);/);
});

test('the whole height is the chat\'s column alone beside the empty group', () => {
  const l = layoutOf(0.25, 1);
  assert.deepStrictEqual(l, { orientation: 0, groups: [{ size: 0.25 }, { size: 0.75 }] });
});

test('the step lays the editor area out as one group after joining the groups and before its first split', () => {
  const join = SRC.indexOf('workbench.action.joinAllGroups');
  const single = SRC.indexOf('"vscode.setEditorLayout", arg); return true;\', SINGLE)');
  /* The first split is the one that lays the chat's column out to its width (lib/editor-room.js widthTo). */
  const first = SRC.indexOf('await widthTo(t, f, WIDTH, { most: 0.8, layout: (s) => layout(s, 1) });');
  assert.ok(join > 0 && single > join && first > single, { join, single, first });
});

test('a try after the first goes back to the whole column before it splits it again', () => {
  const body = SRC.slice(SRC.indexOf('const layoutTo = async'), SRC.indexOf('const checkAt ='));
  assert.match(body, /if \(i > 0 && high < 1\) await laidOut\(t, f, \(\) => layout\(share, 1\), 10000, \{ high: true \}\);\s*\n(?:\s*\/\*[^]*?\*\/\n)?\s*await laidOut\(t, f, \(\) => layout\(share, high\), 10000, \{ high: true \}\);/);
});
