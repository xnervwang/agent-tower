// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A git diff's files as the view model's change rows give them (src/ui/view-model.js patchOps), for the page of each
 * agent: every file the diff names has a row of its own, a deleted one named by its "--- a/" line and one git writes
 * no "---" and "+++" lines for (an empty file added or deleted, a file moved or made executable and nothing else) by
 * its "diff --git" line; the lines git writes between those (new file mode, index, rename from and the like) say what
 * was done to the file and are none of its lines. On a Codex page the turn's change card then splits the diff into the
 * files the engine lists for it (src/engines/codex/native.js diffFiles), each with its own lines and counts.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const vm = require('../../src/ui/view-model.js');
const CT = require('../../media/codex-timeline.js');
const native = require('../../../src/engines/codex/native.js');

const UPDATED = 'diff --git a/a.py b/a.py\nindex 1111111..2222222 100644\n--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-x = 1\n+x = 2\n';
const EMPTY_DELETED = 'diff --git a/empty.txt b/empty.txt\ndeleted file mode 100644\nindex e69de29..0000000\n';
const DELETED = 'diff --git a/old.py b/old.py\ndeleted file mode 100644\nindex 3333333..0000000\n--- a/old.py\n+++ /dev/null\n@@ -1,2 +0,0 @@\n-def gone():\n-    pass\n';
const ADDED = 'diff --git a/new.py b/new.py\nnew file mode 100644\nindex 0000000..4444444\n--- /dev/null\n+++ b/new.py\n@@ -0,0 +1 @@\n+print(1)\n';
const EMPTY_ADDED = 'diff --git a/pkg/__init__.py b/pkg/__init__.py\nnew file mode 100644\nindex 0000000..e69de29\n';
const MOVED = 'diff --git a/lib/old_name.py b/lib/new_name.py\nsimilarity index 90%\nrename from lib/old_name.py\nrename to lib/new_name.py\nindex 5555555..6666666 100644\n--- a/lib/old_name.py\n+++ b/lib/new_name.py\n@@ -1 +1 @@\n-a\n+b\n';
const MOVED_ONLY = 'diff --git a/docs/a.md b/docs/b.md\nsimilarity index 100%\nrename from docs/a.md\nrename to docs/b.md\n';
const MODE_ONLY = 'diff --git a/run.sh b/run.sh\nold mode 100644\nnew mode 100755\n';
const LAST = 'diff --git a/z.py b/z.py\nindex 7777777..8888888 100644\n--- a/z.py\n+++ b/z.py\n@@ -3,0 +4 @@\n+z = 3\n';
const ALL = [UPDATED, EMPTY_DELETED, DELETED, ADDED, EMPTY_ADDED, MOVED, MOVED_ONLY, MODE_ONLY, LAST].join('');

/* What git writes between a file's diff --git line and its --- line. */
const GIT_HEAD = /^(?:(?:new|deleted) file mode|(?:old|new) mode|index |(?:dis)?similarity index|(?:rename|copy) (?:from|to) )/;

const state = (engine) => vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
/* A Codex turn's change card for `text`, with the files the live engine lists for it. */
const turnDiff = (text) => vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 },
  { type: 'other', kind: 'turn/diff/updated', id: 'd1', title: 'Changes', text, detail: { files: native.diffFiles(text) }, at: 3 }], state('codex'), 1000)
  .items.find((it) => it.kind === 'other');
/* A call on a page of agent `engine` whose input is the patch `text`. */
const patchCall = (engine, text) => vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 },
  { type: 'toolCall', id: 'p1', name: 'apply_diff', input: { patch: text }, at: 2 }], state(engine), 1000)
  .items.find((it) => it.kind === 'tool');
const facts = (files) => files.map((f) => [f.path, f.kind, f.added, f.removed]);

test("a Codex turn's change card splits a diff into the files the engine lists for it, a deleted one among them", () => {
  const change = turnDiff(ALL).change;
  assert.deepEqual(facts(CT.diffFiles(change)), facts(native.diffFiles(ALL)), 'the same files, in the same order, each with its kind and counts');
  assert.deepEqual(facts(CT.diffFiles(change)), [
    ['a.py', 'update', 1, 1], ['empty.txt', 'delete', 0, 0], ['old.py', 'delete', 0, 2], ['new.py', 'add', 1, 0], ['pkg/__init__.py', 'add', 0, 0],
    ['lib/new_name.py', 'update', 1, 1], ['docs/b.md', 'update', 0, 0], ['run.sh', 'update', 0, 0], ['z.py', 'update', 1, 0]]);
  assert.deepEqual([change.added, change.removed], [4, 4], 'the card counts every line once');
});

test("a deleted file's lines are its own, not those of the file before it", () => {
  const change = turnDiff(`${UPDATED}${DELETED}`).change;
  assert.deepEqual(facts(CT.diffFiles(change)), [['a.py', 'update', 1, 1], ['old.py', 'delete', 0, 2]]);
  const gone = CT.fileChange(change, { path: 'old.py' }, 1);
  assert.notEqual(gone, change, 'the deleted file is found by its name');
  assert.deepEqual(CT.diffFiles(gone).map((f) => [f.path, f.kind, f.rows.map((r) => `${r.k}${r.t}`)]), [['old.py', 'delete', ['-def gone():', '-    pass']]]);
  assert.deepEqual(CT.fileCounts(change, { path: 'a.py' }, 0), { added: 1, removed: 1 }, 'the file before it counts only its own lines');
  assert.deepEqual(CT.fileCounts(change, { path: 'old.py' }, 1), { added: 0, removed: 2 });
  const first = turnDiff(`${DELETED}${UPDATED}`);
  assert.equal(first.change.path, 'old.py', 'a diff that starts with a deleted file is of that file first, not of the next');
  assert.deepEqual(facts(CT.diffFiles(first.change)), [['old.py', 'delete', 0, 2], ['a.py', 'update', 1, 1]]);
});

test('a file git writes no --- and +++ lines for has a row of its own and takes nothing of the next', () => {
  const change = turnDiff(`${UPDATED}${EMPTY_DELETED}${LAST}`).change;
  assert.deepEqual(facts(CT.diffFiles(change)), [['a.py', 'update', 1, 1], ['empty.txt', 'delete', 0, 0], ['z.py', 'update', 1, 0]],
    'the empty file deleted is a file of its own, and the file after it is not taken for deleted');
  const empty = CT.diffFiles(CT.fileChange(change, { path: 'empty.txt' }, 1));
  assert.deepEqual(empty.map((f) => [f.path, f.kind, f.rows.length]), [['empty.txt', 'delete', 0]], 'with no lines, so that its card says Contents deleted');
  const moved = turnDiff(`${MOVED_ONLY}${MODE_ONLY}`).change;
  assert.deepEqual(facts(CT.diffFiles(moved)), [['docs/b.md', 'update', 0, 0], ['run.sh', 'update', 0, 0]], 'a file only moved, and one only made executable');
});

test("git's head lines are none of a change's rows, on a page of any agent", () => {
  for (const engine of ['codex', 'claude', 'opencode']) {
    const change = engine === 'codex' ? turnDiff(ALL).change : patchCall(engine, ALL).change;
    assert.ok(change, `${engine}: the diff is a change`);
    const said = change.rows.filter((r) => r.k === ' ' && GIT_HEAD.test(String(r.t))).map((r) => r.t);
    assert.deepEqual(said, [], `${engine}: no line of the change is one of git's head lines`);
    assert.deepEqual(change.rows.filter((r) => r.k === 'f').map((r) => r.t), ['a.py', 'Delete empty.txt', 'Delete old.py', 'Add new.py', 'Add pkg/__init__.py',
      'lib/new_name.py', 'docs/b.md', 'run.sh', 'z.py'], `${engine}: a row names each file, saying when the diff adds or deletes it`);
    assert.deepEqual([change.added, change.removed, change.path], [4, 4, 'a.py'], `${engine}: its counts and its first file`);
  }
  assert.equal(patchCall('claude', DELETED).summary, 'old.py', "a call's row is summed up by the file its patch changes, a deleted one too");
});

/* Fails for a row named after the first file alone of a patch that changes several, as it was: the file it deletes after
   that one showed nowhere on the row, in Codex's everyday detail mode where the row does not open least of all. */
test("a call whose patch changes several files names each of them on its row, as Codex's page has a row for each", () => {
  for (const engine of ['codex', 'claude', 'opencode']) {
    const call = patchCall(engine, `${UPDATED}${ADDED}${DELETED}`);
    assert.equal(call.summary, 'a.py, new.py, old.py', `${engine}: every file, in the patch's order, the deleted one too`);
    assert.deepEqual(call.patchFiles, ['a.py', 'new.py', 'old.py'], `${engine}: the paths the patch names`);
    assert.equal(call.file, undefined, `${engine}: no one file the row opens or whose folder it shows`);
  }
  const apply = vm.reduceAll([{ type: 'turnStart', turnId: 't', at: 1 }, { type: 'toolCall', id: 'p2', name: 'apply_patch',
    input: { patchText: '*** Begin Patch\n*** Update File: /w/NOTES.md\n@@\n-a\n+b\n*** Add File: /w/tests/test_notes.py\n+c\n*** Delete File: /w/old.md\n*** End Patch', path: '/w/NOTES.md', offset: 1 }, at: 2 }],
  state('codex'), 1000).items.find((it) => it.kind === 'tool');
  assert.equal(apply.summary, 'NOTES.md, test_notes.py, old.md', "a Codex file change's paths by their names");
  assert.equal(apply.file, undefined, "nor the first file's path, which Codex gives beside the patch");
  const one = patchCall('codex', UPDATED);
  assert.deepEqual([one.summary, one.file && one.file.path, one.patchFiles], ['a.py', 'a.py', undefined], 'one file: its path and the file, as before');
});

test("Codex's row of a turn's steps counts each file a patch of several changes, as Codex's panel counts the files", () => {
  /* Codex's file change is its apply_patch call. */
  const call = { ...patchCall('codex', `${UPDATED}${ADDED}${DELETED}`), name: 'apply_patch' };
  const words = CT.focusWords('k', [{ ...call, state: 'done' }]);
  assert.equal(words.text, 'Edited 3 files', 'one call of three files');
  const one = { ...patchCall('codex', UPDATED), name: 'apply_patch' };
  assert.equal(CT.focusWords('k', [{ ...one, state: 'done' }]).text, 'Edited a.py', 'one call of one file says which');
  assert.equal(CT.focusWords('k', [{ ...call, state: 'done' }, { ...one, id: 'p9', state: 'done' }]).text, 'Edited 3 files', 'a file two calls change counts once');
});

test('a diff without git lines, and a patch of the other form, read as before', () => {
  const rowsOf = (text) => patchCall('opencode', text).change.rows.map((r) => `${r.k}${r.t || ''}`);
  assert.deepEqual(rowsOf('--- a/x.txt\n+++ b/x.txt\n@@ -1 +1 @@\n-a\n+b\n'), ['fx.txt', '@@@ -1 +1 @@', '-a', '+b']);
  assert.deepEqual(rowsOf('--- a/x.txt\n+++ /dev/null\n@@ -1 +0,0 @@\n-a\n--- not a head line\n'), ['fDelete x.txt', '@@@ -1 +0,0 @@', '-a', '--- not a head line'],
    'a deleted file is named by its --- line, and a removed line that starts with -- stays a removed line');
  assert.deepEqual(rowsOf('--- /dev/null\n+++ b/y.txt\n@@ -0,0 +1 @@\n+c\n'), ['fAdd y.txt', '@@@ -0,0 +1 @@', '+c']);
  assert.deepEqual(rowsOf('--- /dev/null\t2026-01-02 03:04:05.000000000 +0000\n+++ y.txt\t2026-01-02 03:04:05.000000000 +0000\n@@ -0,0 +1 @@\n+c\n'),
    ['fAdd y.txt', '@@@ -0,0 +1 @@', '+c'], "diff(1)'s times after a tab are not part of a file's name");
  assert.deepEqual(rowsOf('*** Begin Patch\n*** Update File: a.txt\n@@\n-a\n+b\n*** Delete File: b.txt\n*** Add File: c.txt\n+c\n*** End Patch'),
    ['fUpdate a.txt', '-a', '+b', 'fDelete b.txt', 'fAdd c.txt', '+c'], "a bare @@ under a file's row is no line of its own (view-model panelPatchRows)");
  assert.deepEqual(rowsOf('@@ -1 +1 @@\n index abc\n-a\n+b\n'), ['@@@ -1 +1 @@', ' index abc', '-a', '+b'], 'a kept line that reads like one of git\'s head lines stays a line');
});
