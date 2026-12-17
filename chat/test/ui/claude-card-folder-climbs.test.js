// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the folder Claude Code's request card names for a file whose path, past the conversation's folder, has a ".."
 * name in it (RC.fileCard with the page's inFolder and its word on whether the conversation's folder is a Windows one),
 * as the Claude Code panel's new look names it: such a path is taken to be outside the conversation's folder and the
 * card names its folder in full. In a Windows path, or any path in a Windows conversation folder, the names are
 * between either slash and a name of two dots or more with spaces around or among them counts; elsewhere the names are
 * between forward slashes and only ".." counts. Names that only start with dots, and a ".." in the conversation's
 * folder itself, leave the path relative.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The page's inFolder for the conversation's folder `cwd` (data-cwd), and whether it takes that folder for a Windows
   one, as chat.js's fileCardOf passes them to RC.fileCard. */
function pageOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0 };`)({ body: { dataset: { cwd } } });
}
/* The folder on the card of a Write of `file` in a conversation in `cwd`. */
function folderOn(file, cwd) {
  const { inFolder, windows } = pageOf(cwd);
  return RC.fileCard({ tool: 'Write', path: file, hasDiff: true }, { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] }, null, false, inFolder, null, windows).folder;
}

const L = '/w/proj';
const WS = 'C:\\ws';

test('Linux or macOS: a ".." name past the conversation\'s folder names the folder in full', () => {
  assert.equal(folderOn(`${L}/a/../b/x.txt`, L), '/w/proj/a/../b');
  assert.equal(folderOn(`${L}/../other/x.txt`, L), '/w/proj/../other', 'right after the folder');
  assert.equal(folderOn(`${L}/a/b/../x.txt`, L), '/w/proj/a/b/..', 'the last name of the folder');
  assert.equal(folderOn(`${L}/a//../b/x.txt`, L), '/w/proj/a/../b', 'with a run of slashes written as one first');
  assert.equal(folderOn(`${L}/a/../b/my notes.txt`, L), '/w/proj/a/../b/my notes.txt', 'a name the line names too, at the end');
});

test('Linux or macOS: names that are not ".." leave the path relative', () => {
  assert.equal(folderOn(`${L}/a/..b/x.txt`, L), 'a/..b', 'a name that starts with two dots');
  assert.equal(folderOn(`${L}/a/.../x.txt`, L), 'a/...', 'three dots');
  assert.equal(folderOn(`${L}/a/. ./x.txt`, L), 'a/. .', 'dots with a space among them');
  assert.equal(folderOn(`${L}/a/.hidden/x.txt`, L), 'a/.hidden');
  assert.equal(folderOn(`${L}/a/b\\..\\c/x.txt`, L), 'a/b\\..\\c', 'a backslash is no separator there');
  assert.equal(folderOn('/w/p/../proj/a/x.txt', '/w/p/../proj'), 'a', 'a ".." in the conversation\'s folder itself');
  assert.equal(folderOn(`${L}/a/b/x.txt`, L), 'a/b');
});

test('Windows: a ".." name between either slash names the folder in full, and so does any name of dots and spaces', () => {
  assert.equal(folderOn(`${WS}\\created\\..\\a\\notes.txt`, WS), 'C:\\ws\\created\\..\\a');
  assert.equal(folderOn(`${WS}\\created/../a\\notes.txt`, WS), 'C:\\ws\\created/../a', 'forward slashes');
  assert.equal(folderOn(`${WS}\\created\\...\\a\\notes.txt`, WS), 'C:\\ws\\created\\...\\a', 'three dots');
  assert.equal(folderOn(`${WS}\\created\\ . .\\a\\notes.txt`, WS), 'C:\\ws\\created\\ . .\\a', 'dots with spaces around and among them');
  assert.equal(folderOn('C:/ws/created/../a/notes.txt', WS), 'C:/ws/created/../a', 'the folder written with forward slashes');
});

test('Windows: names that only start with dots leave the path relative', () => {
  assert.equal(folderOn(`${WS}\\created\\..a\\notes.txt`, WS), 'created\\..a');
  assert.equal(folderOn(`${WS}\\created\\.git\\notes.txt`, WS), 'created\\.git');
  assert.equal(folderOn(`${WS}\\created\\a.\\notes.txt`, WS), 'created\\a.');
  assert.equal(folderOn(`${WS}\\created\\a\\notes.txt`, WS), 'created\\a');
});
