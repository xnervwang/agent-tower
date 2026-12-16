// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Paths under a conversation's folder on Windows, which the page writes relative to the folder (media/chat.js
 * inFolder): a Windows path matches the folder whatever the case of its letters and with either slash, as the Claude
 * Code panel compares one with its folder. VS Code gives the folder with its drive letter in lower case (d:\w), the
 * editor's getDiagnostics names a file by its URI's path (d:/w/src/a.ts), and a path a model writes may have the
 * letter in upper case (D:\w\src\a.ts). A POSIX folder still matches only as it is written.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const O = require('../../media/agent-own.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* The page's inFolder for the folders `cwd` names, as chat-panel.js gives them in data-cwd (one a line). */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
function inFolderOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn inFolder;`)({ body: { dataset: { cwd } } });
}

const WIN = 'd:\\a\\_temp\\run-1\\ws';

test('a path in a Windows folder is written from the folder, whatever the case of the drive letter and either slash', () => {
  const inFolder = inFolderOf(`${WIN}\nD:\\a\\_temp\\run-1\\ws`);
  assert.equal(inFolder('d:/a/_temp/run-1/ws/src/sum.js'), 'src/sum.js', "a file:// URI's path, as getDiagnostics names a file");
  assert.equal(inFolder('D:\\a\\_temp\\run-1\\ws\\src\\sum.js'), 'src\\sum.js', 'the separator after the folder is kept as written');
  assert.equal(inFolder('type D:\\A\\_TEMP\\Run-1\\WS\\notes.txt'), 'type notes.txt', 'inside a command too, its letters in any case');
  assert.equal(inFolder('d:\\a\\_temp\\run-1\\wsx\\a.js'), 'd:\\a\\_temp\\run-1\\wsx\\a.js', 'a folder that only starts the same is not the folder');
  assert.equal(inFolder('e:\\a\\_temp\\run-1\\ws\\a.js'), 'e:\\a\\_temp\\run-1\\ws\\a.js', 'nor one on another drive');
});

test('a share and a drive root are Windows folders too', () => {
  assert.equal(inFolderOf('\\\\server\\share\\proj')('//SERVER/share/proj/a.js'), 'a.js');
  assert.equal(inFolderOf('C:\\')('c:/notes.txt'), 'notes.txt');
});

test('a POSIX folder matches only as it is written', () => {
  const inFolder = inFolderOf('/w/proj');
  assert.equal(inFolder('/w/proj/src/a.ts'), 'src/a.ts');
  assert.equal(inFolder('/W/proj/src/a.ts'), '/W/proj/src/a.ts', 'another case is another folder');
  assert.equal(inFolder('/w/proj/../proj2/a.ts'), '../proj2/a.ts', 'as before, the folder and the separator after it go');
  assert.equal(inFolderOf('')('/w/proj/a.ts'), '/w/proj/a.ts', 'a page with no folder writes paths in full');
});

test("the problems of getDiagnostics name a file of a Windows folder from it, as the panel's box does", () => {
  const inFolder = inFolderOf(WIN);
  const v = O.diagnosticsView({ kind: 'tool', name: 'mcp__claude-vscode__getDiagnostics', state: 'done', input: '{}',
    result: JSON.stringify([{ uri: 'file:///d:/a/_temp/run-1/ws/src/sum.js', diagnostics: [{ message: 'Type mismatch.', severity: 'Error',
      range: { start: { line: 0, character: 6 }, end: { line: 0, character: 9 } }, source: 'ts', code: 2322 }] }]) });
  assert.deepEqual(v.rows[0], { file: 'd:/a/_temp/run-1/ws/src/sum.js' });
  assert.equal(inFolder(v.rows[0].file), 'src/sum.js');
});

test("a finding in a Windows folder links its file and names its folder, whatever the case of the drive letter", () => {
  const inFolder = inFolderOf(WIN);
  const [f] = P.findingsView([{ file: 'D:\\a\\_temp\\run-1\\ws\\src\\lib\\sum.js', line: 1, severity: 'nit', summary: 'Not checked.', failure_scenario: 'It adds text.' }],
    P.reviewResult(1), inFolder, true).findings;
  assert.deepEqual([f.place, f.path, f.folder], ['sum.js:1', 'src/lib/sum.js', 'src\\lib'], 'its link with forward slashes, as the panel builds its address, and its folder as the finding writes it');
});
