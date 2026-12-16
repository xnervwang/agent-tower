// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the page writes a path under the conversation's folder relative to it (chat.js inFolder) on Windows as
 * the Claude Code panel writes it there: the folder, a drive's or a share's, is found whatever the case of its names
 * and with either slash between them, and what follows it stays as written; a path outside the folder, or in a folder
 * that only starts the same, stays whole. A Report findings card links a file in the folder by a path with forward
 * slashes, as the panel's link to it has. A folder on Linux or macOS matches as it is written.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The page's inFolder for the folders `cwd` (data-cwd: the conversation's folder, then its real path, a line each). */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
function inFolderOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn inFolder;`)({ body: { dataset: { cwd } } });
}

test('a Windows folder with its drive in lower case, as VS Code gives it, and paths with the drive in upper case, as programs and models write them', () => {
  const inFolder = inFolderOf('d:\\a\\_temp\\ws');
  assert.equal(inFolder('D:\\a\\_temp\\ws\\expenses\\budgets.py'), 'expenses\\budgets.py', 'what follows the folder keeps its backslashes');
  assert.equal(inFolder('Read D:\\a\\_temp\\ws\\src\\sum.js'), 'Read src\\sum.js', "in a row's words too");
  assert.equal(inFolder('d:\\a\\_temp\\ws\\src\\sum.js'), 'src\\sum.js', 'and a path in the same case');
});

test("a folder in upper case and paths in lower case, the folder's own names in another case too", () => {
  const inFolder = inFolderOf('C:\\Users\\Dev\\Expense-Tracker');
  assert.equal(inFolder('c:\\users\\dev\\expense-tracker\\NOTES.md'), 'NOTES.md');
  assert.equal(inFolder('Edit C:\\USERS\\DEV\\EXPENSE-TRACKER\\src\\App.ts'), 'Edit src\\App.ts');
});

test('either slash: the forward slashes of a path read from a file URI, a folder written with them, and the two mixed', () => {
  const inFolder = inFolderOf('d:\\a\\_temp\\ws');
  assert.equal(inFolder('d:/a/_temp/ws/src/sum.js'), 'src/sum.js', "an editor's problems name their file by its URI");
  assert.equal(inFolder('D:/a\\_temp/ws\\src/sum.js'), 'src/sum.js', 'the slashes mixed');
  assert.equal(inFolder('D:\\a\\_temp\\ws\\\\src\\x.js'), 'src\\x.js', 'two slashes after the folder');
  assert.equal(inFolderOf('C:/wr/ws')('C:\\wr\\ws\\a\\b.txt'), 'a\\b.txt', 'a folder written with forward slashes');
});

test('a path outside the folder, or in one that only starts the same, stays whole', () => {
  const inFolder = inFolderOf('d:\\a\\_temp\\ws');
  for (const p of ['D:\\a\\_temp\\ws2\\x.js', 'D:\\a\\_temp\\x.js', 'E:\\a\\_temp\\ws\\x.js', 'D:\\a\\_temp\\wsx', 'xD:\\a\\_temp\\ws\\y.js', 'D:\\a\\_temp\\ws']) {
    assert.equal(inFolder(p), p, p);
  }
});

test("several paths in one command, a quoted one, one under the folder's real path, a share, a drive's root", () => {
  const inFolder = inFolderOf('c:\\Projects\\ws\nC:\\Real\\ws');
  assert.equal(inFolder('copy "C:\\Projects\\ws\\a.txt" c:\\real\\WS\\b.txt'), 'copy "a.txt" b.txt');
  assert.equal(inFolderOf('\\\\fileserver\\share\\ws')('\\\\FILESERVER\\Share\\ws\\docs\\x.md'), 'docs\\x.md', 'a folder on a share');
  assert.equal(inFolderOf('C:\\')('c:\\x\\y.txt'), 'x\\y.txt', "a drive's root");
});

test('a folder on Linux or macOS matches as it is written', () => {
  const inFolder = inFolderOf('/work/expense-tracker');
  assert.equal(inFolder('/work/expense-tracker/src/a.js'), 'src/a.js');
  assert.equal(inFolder('Read /work/expense-tracker/NOTES.md'), 'Read NOTES.md');
  assert.equal(inFolder('/Work/expense-tracker/src/a.js'), '/Work/expense-tracker/src/a.js', 'a folder in another case is another folder');
  assert.equal(inFolder('/work/expense-tracker2/a.js'), '/work/expense-tracker2/a.js');
  assert.equal(inFolderOf('/Users/dev/proj\n/private/var/proj')('/private/var/proj/x'), 'x', "the folder's real path");
  assert.equal(inFolderOf('')('/work/x'), '/work/x', 'a page with no folder');
});

test("Report findings on Windows: the file named from the folder, its folder as written, and the link's path with forward slashes", () => {
  const inFolder = inFolderOf('d:\\a\\_temp\\ws');
  const one = (file, folder = inFolder) => {
    const [f] = P.findingsView([{ file, line: 1, summary: 'The sum does not check its numbers.', failure_scenario: 'x', severity: 'nit' }], '', folder, true).findings;
    return [f.place, f.path, f.folder];
  };
  assert.deepEqual(one('D:\\a\\_temp\\ws\\src\\sum.js'), ['sum.js:1', 'src/sum.js', 'src']);
  assert.deepEqual(one('d:\\a\\_temp\\ws\\src\\lib\\sum.js'), ['sum.js:1', 'src/lib/sum.js', 'src\\lib'], 'a folder of two names');
  assert.deepEqual(one('E:\\elsewhere\\x.js'), ['x.js:1', '', 'E:\\elsewhere'], 'outside the folder: no link, the folder in full');
  assert.deepEqual(one('\\\\fileserver\\share\\ws\\docs\\x.md', inFolderOf('\\\\fileserver\\share\\ws')), ['x.md:1', 'docs/x.md', 'docs'], 'a folder on a share');
  assert.deepEqual(one('/w/src/app.ts', inFolderOf('/w')), ['app.ts:1', 'src/app.ts', 'src'], 'on Linux as before');
});
