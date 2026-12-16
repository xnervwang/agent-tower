// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the folder Claude Code's request card names for a Write or an Edit of a file on Windows (RC.fileCard with the
 * page's inFolder), as the Claude Code panel's new look names it there: the folder relative to the conversation's
 * folder, found whatever the case of its names and with either slash between them, its names between the slashes
 * the path has, so a path written with backslashes keeps them; a file right in the conversation's folder, or outside
 * it, names its folder in full. A path of more than 200 characters is not cut first.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The page's inFolder for the conversation's folder `cwd` (data-cwd). */
function inFolderOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn inFolder;`)({ body: { dataset: { cwd } } });
}
/* The folder on the card of a Write of `file` in a conversation in `cwd`. */
const folderOn = (file, cwd, tool = 'Write') => RC.fileCard({ tool, path: file, hasDiff: true }, { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] }, null, false, inFolderOf(cwd)).folder;

const WS = 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws';
const DEEP = 'created\\quarterly-reports\\regional-offices\\north-east-branch';

test('a new file in a folder under the conversation\'s: the folder relative to it, with the backslashes the path has', () => {
  assert.equal(folderOn(`${WS}\\${DEEP}\\notes.txt`, WS), DEEP);
  assert.equal(folderOn(`${WS}\\created\\notes.txt`, WS), 'created', 'a folder of one name');
  assert.equal(folderOn(`${WS}\\${DEEP}\\notes.txt`, `c${WS.slice(1)}`), DEEP, 'the conversation\'s folder with its drive in lower case, as VS Code gives it');
  assert.equal(folderOn(`${WS}\\${DEEP}\\notes.txt`, `${WS}\\`), DEEP, 'the conversation\'s folder written with a slash at its end');
  assert.equal(folderOn(`${WS.toUpperCase()}\\src\\app\\a.ts`, WS, 'Edit'), 'src\\app', 'an Edit, the path\'s names in another case');
});

test('either slash: a path with forward slashes keeps them, mixed ones stay as written', () => {
  assert.equal(folderOn(`${WS.replace(/\\/g, '/')}/created/quarterly-reports/notes.txt`, WS), 'created/quarterly-reports');
  assert.equal(folderOn(`${WS}/created\\quarterly-reports/notes.txt`, WS), 'created\\quarterly-reports');
  assert.equal(folderOn(`${WS}\\created\\a\\notes.txt`, WS.replace(/\\/g, '/')), 'created\\a', 'the conversation\'s folder written with forward slashes');
});

test('a file right in the conversation\'s folder, or outside it, names its folder in full', () => {
  assert.equal(folderOn(`${WS}\\notes.txt`, WS), WS);
  assert.equal(folderOn('D:\\other\\place\\notes.txt', WS), 'D:\\other\\place', 'another drive');
  assert.equal(folderOn(`${WS}2\\created\\notes.txt`, WS), `${WS}2\\created`, 'a folder whose name only starts the same');
  assert.equal(folderOn('C:\\Users\\DEV~1\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws\\created\\notes.txt', WS),
    'C:\\Users\\DEV~1\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws\\created', 'the short name of a folder is another name');
});

test('a share, a drive\'s root, and a path of more than 200 characters', () => {
  assert.equal(folderOn('\\\\FileServer\\share\\ws\\docs\\deep\\x.md', '\\\\fileserver\\share\\ws'), 'docs\\deep');
  assert.equal(folderOn('C:\\x\\y\\z.txt', 'C:\\'), 'x\\y');
  const far = `C:\\${'long-folder-name\\'.repeat(9)}ws`;
  const file = `${far}\\${DEEP}\\notes.txt`;
  assert.ok(file.length > 200, 'the path is longer than 200 characters');
  assert.equal(folderOn(file, far), DEEP);
});

test('the folder line wraps after each backslash as after a slash', () => {
  assert.deepEqual(RC.folderParts(DEEP), ['created\\', 'quarterly-reports\\', 'regional-offices\\', 'north-east-branch']);
});
