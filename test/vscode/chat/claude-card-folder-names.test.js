// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the window step claude-card-folder-names against the card on each system: the cases its stand-in turn asks
 * for there, and for each the folder line and data-has-name the step expects are the ones the card gives for that path
 * in that conversation's folder, with Windows separators and with forward slashes, so an expectation fixed to one system
 * fails here on Linux first.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../../chat/media/claude-request-card.js');
const { NAMES, namesFor, relOf, namesFile, lineOf } = require('./helper/stand-in-turns/claude-card-folder-names');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'chat', 'media', 'chat.js'), 'utf8');
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The card's folder line for a Write of `file` on a page whose conversation is in `cwd`, as chat.js's fileCardOf asks. */
function cardLine(file, cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  const { inFolder, windows } = new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0 };`)({ body: { dataset: { cwd } } });
  const c = RC.fileCard({ tool: 'Write', path: file, hasDiff: true }, { kind: 'write', rows: [] }, null, false, inFolder, null, windows);
  return { folder: c.folder, named: c.named };
}

const SYSTEMS = Object.freeze([['Windows', path.win32, 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Pq7z\\ws'], ['Linux or macOS', path.posix, '/tmp/vsc-chat-Pq7z/ws']]);

for (const [system, p, cwd] of SYSTEMS) {
  test(`${system}: the turn's cases, and the folder line the step expects for each is the card's`, () => {
    assert.deepEqual(namesFor(p.sep), p.sep === '\\' ? ['spaced', 'long', 'plain'] : ['spaced', 'long', 'plain', 'backslash']);
    for (const key of namesFor(p.sep)) {
      const file = p.join(cwd, relOf(key, p.sep));
      assert.deepEqual(cardLine(file, cwd), { folder: lineOf(key, p.sep), named: namesFile(key) }, key);
    }
    assert.equal(lineOf('spaced', p.sep), `created${p.sep}my notes.txt`);
    assert.equal(lineOf('plain', p.sep), 'created');
  });
}

test('the long name is long enough to need more than four lines of the title, and not plain', () => {
  assert.ok(NAMES.long[1].length > 130 && / /.test(NAMES.long[1]));
  assert.equal(RC.namesFile(`/w/${relOf('long', '/')}`), true);
  assert.equal(RC.namesFile(`/w/${relOf('plain', '/')}`), false);
  assert.ok(NAMES.plain[1].length > 24, 'a plain name over 24 characters still leaves the line');
});
