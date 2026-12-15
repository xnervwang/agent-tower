// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the row naming each file of a change of several files (a patch's "Update <path>", drawn by chat.js's
 * drawChange and splitRows on every page) names the file as the Claude Code panel names a file it edits: relative to
 * the conversation's folder when the file is in it, without "./", and in full when it is not, its whole path on hover.
 * A Codex patch gives every file's whole path; OpenCode's names its files as the model wrote them; Claude Code's edits
 * are of one file each and have no such row.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const { toolCallOf } = require('../../../src/engines/codex/mapper.js');
const { el, findAll } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The page's folders (the conversation's folder and its real path, as chat-panel.js gives them in data-cwd), the
   paths it writes relative to them, and the rows of a change as the page draws them. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function page(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd } } };
  return new Function('document', 'el', `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn { drawChange };`)(document, el);
}
/* What each file's row of a drawn change says, and its hover. */
function heads(pg, change, split) {
  const box = el('div', 'diff');
  pg.drawChange(box, change, split);
  return findAll(box, /\bd-file\b/).map((r) => [r.textContent, r.title]);
}

const WS = '/work/expense-tracker';
const OUT = '/data/elsewhere/outside.md';

test("a Codex patch of two files in the workspace and one outside it names the two relative to it and the third in full, side by side or not", () => {
  const call = toolCallOf({ type: 'fileChange', id: 'p1', status: 'completed', changes: [
    { path: `${WS}/NOTES.md`, kind: { type: 'update' }, diff: '@@ -5 +5 @@\n-Keep one statement per file.\n+Keep one statement per file, named by month.\n' },
    { path: `${WS}/tests/test_notes.py`, kind: { type: 'add' }, diff: 'def test_notes():\n    assert True\n' },
    { path: OUT, kind: { type: 'update' }, diff: '@@ -3 +3 @@\n-Line one.\n+Line one, edited.\n' },
  ] });
  const change = vm.changeOf(call.name, call.input);
  assert.deepEqual(change.rows.filter((r) => r.k === 'f').map((r) => r.t), [`Update ${WS}/NOTES.md`, `Add ${WS}/tests/test_notes.py`, `Update ${OUT}`],
    "the view model keeps the whole paths, which the Codex page's own file rows match against");
  const pg = page(WS);
  const want = [['Update NOTES.md', `Update ${WS}/NOTES.md`], ['Add tests/test_notes.py', `Add ${WS}/tests/test_notes.py`], [`Update ${OUT}`, '']];
  assert.deepEqual(heads(pg, change, true), want, 'side by side, as an edit with removed lines is drawn');
  assert.deepEqual(heads(pg, change, false), want, 'and in one column, as the request card draws it');
});

test("a file under the folder's real path is named relative to it too, a moved file's new place as well; a folder that only starts the same is not the folder", () => {
  const pg = page(`${WS}\n/real/expense-tracker`);
  const change = vm.changeOf('apply_patch', { patchText: ['*** Begin Patch', '*** Update File: /real/expense-tracker/a.py', `*** Move to: ${WS}/lib/a.py`, '@@', '-x', '+y',
    `*** Update File: ${WS}-old/b.py`, '@@', '-x', '+y', '*** End Patch'].join('\n') });
  assert.deepEqual(heads(pg, change, true).map((h) => h[0]), ['Update a.py', 'Move to lib/a.py', `Update ${WS}-old/b.py`]);
});

test("an OpenCode patch names its files as the model wrote them, a whole path in the folder relative to it; a page with no folder keeps every path", () => {
  const change = vm.changeOf('apply_patch', { patchText: ['*** Begin Patch', '*** Update File: src/app.ts', '@@', '-a', '+b', `*** Add File: ${WS}/src/new.ts`, '+c', '*** End Patch'].join('\n') });
  assert.deepEqual(heads(page(WS), change, true), [['Update src/app.ts', ''], ['Add src/new.ts', `Add ${WS}/src/new.ts`]]);
  assert.deepEqual(heads(page(''), change, true), [['Update src/app.ts', ''], [`Add ${WS}/src/new.ts`, '']]);
});

test("a turn's diff (git's form, Codex's View changes) already names its files relative to the folder, and they stay so", () => {
  const change = vm.changeOf('apply_patch', { patchText: ['diff --git a/NOTES.md b/NOTES.md', '--- a/NOTES.md', '+++ b/NOTES.md', '@@ -1 +1 @@', '-a', '+b'].join('\n') });
  assert.deepEqual(heads(page(WS), change, false), [['NOTES.md', '']]);
});

test("Claude Code's edits are of one file each: an Edit, a MultiEdit and a Write draw no row naming a file", () => {
  const pg = page(WS);
  for (const [name, input] of [['Edit', { file_path: OUT, old_string: 'a', new_string: 'b' }], ['MultiEdit', { file_path: `${WS}/a.py`, edits: [{ old_string: 'a', new_string: 'b' }, { old_string: 'c', new_string: 'd' }] }],
    ['Write', { file_path: `${WS}/b.py`, content: 'x\n' }]]) {
    const change = vm.changeOf(name, input);
    assert.ok(change, name);
    assert.deepEqual(heads(pg, change, true), [], name);
    assert.deepEqual(heads(pg, change, false), [], name);
  }
});
