// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests that the folder the window step claude-creates-file expects on a Write's card (folderAsked of its stand-in
 * turn) is the one the card names for the path the turn asks to write, on Windows and on Linux or macOS alike: the
 * turn joins each file to the conversation's folder with the system's path module, and the card (RC.fileCard with the
 * page's inFolder) names the folder relative to the conversation's, its names between the slashes the path has.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { CREATES, folderAsked } = require('./helper/stand-in-turns/claude-creates-file');

const ROOT = path.join(__dirname, '..', '..', '..');
const RC = require(path.join(ROOT, 'chat', 'media', 'claude-request-card.js'));
const chatText = require('../../../chat/test/ui/page-text');
const PAGE = chatText.script();
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const inFolderOf = (cwd) => new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn inFolder;`)({ body: { dataset: { cwd } } });
const cardFolder = (file, cwd) => RC.fileCard({ tool: 'Write', path: file, hasDiff: true }, { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] }, null, false, inFolderOf(cwd)).folder;

const SYSTEMS = [
  ['Windows', path.win32, 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws'],
  ['Windows, the folder named with its drive in lower case', path.win32, 'c:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws'],
  ['Linux or macOS', path.posix, '/tmp/vsc-chat-Q3x9/ws'],
];

for (const [system, p, cwd] of SYSTEMS) {
  test(`${system}: the folder the step expects is the one the card names for the path the turn writes`, () => {
    assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
    for (const rel of [CREATES.short, CREATES.long]) {
      assert.equal(cardFolder(p.join(cwd, rel), cwd), folderAsked(rel, p), rel);
    }
  });
}

test('on Windows the long folder is between backslashes, on Linux or macOS between slashes', () => {
  assert.equal(folderAsked(CREATES.long, path.win32), 'created\\quarterly-reports\\regional-offices\\north-east-branch');
  assert.equal(folderAsked(CREATES.long, path.posix), 'created/quarterly-reports/regional-offices/north-east-branch');
  assert.equal(folderAsked(CREATES.short, path.win32), 'created');
});
