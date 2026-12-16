// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the window step claude-card-folder-runs against the card on each system: the path its stand-in turn asks to
 * write keeps its run of separators as written, and the folder the step expects is the one the card names for that path
 * in that conversation's folder, with Windows separators and with forward slashes, so an expectation fixed to one
 * system fails here on Linux first.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../../chat/media/claude-request-card.js');
const { RUNS, pathAsked, folderShown } = require('./helper/stand-in-turns/claude-card-folder-runs');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'chat', 'media', 'chat.js'), 'utf8');
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The card's folder for a Write of `file` on a page whose conversation is in `cwd`, as chat.js's fileCardOf asks. */
function cardFolder(file, cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  const { inFolder, windows } = new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0 };`)({ body: { dataset: { cwd } } });
  return RC.fileCard({ tool: 'Write', path: file, hasDiff: true }, { kind: 'write', rows: [] }, null, false, inFolder, null, windows).folder;
}

const SYSTEMS = Object.freeze([['Windows', path.win32, 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Rk2w\\ws'], ['Linux or macOS', path.posix, '/tmp/vsc-chat-Rk2w/ws']]);

for (const [system, p, cwd] of SYSTEMS) {
  test(`${system}: the turn keeps the run in the path, and the step expects the folder the card names for it`, () => {
    assert.equal(pathAsked(cwd, RUNS.doubled, p.sep), `${cwd}${p.sep}created${p.sep}${p.sep}a${p.sep}notes.txt`);
    assert.equal(pathAsked(`${cwd}${p.sep}`, RUNS.dotted, p.sep), `${cwd}${p.sep}created${p.sep}.${p.sep}b${p.sep}notes.txt`, 'a folder with a separator at its end');
    for (const parts of [RUNS.doubled, RUNS.dotted]) {
      const want = folderShown(parts, p.sep);
      assert.equal(want, `created${p.sep}${parts[2]}`);
      assert.equal(cardFolder(pathAsked(cwd, parts, p.sep), cwd), want, parts.join(p.sep));
    }
  });
}
