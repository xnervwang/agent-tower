// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the line Claude Code's request card for a file has under its folder when the file is outside the
 * conversation's folder, as the Claude Code panel's new look writes it: "Outside the <folder> folder.", <folder> the
 * last name of the conversation's folder. The file is outside when its path is a full one the folder does not start,
 * or when the part past the folder climbs out of it (a ".." name). The line is left out when the request's suggestions
 * switch to accepting edits and open no folder (the panel's staysInFolders), and on a page with no folder. chat.js
 * paintFileCard draws it after the folder line, in the card's secondary size with the warning sign before it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const RC = require('../../media/claude-request-card.js');
const chatText = require('./page-text');

const PAGE = chatText.script();
const CSS = chatText.style();
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The page's inFolder, whether it takes the conversation's folder for a Windows one and that folder, for data-cwd
   `cwd`, as chat.js's fileCardOf passes them to RC.fileCard. */
function pageOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0, folder: CWDS[0] || '' };`)({ body: { dataset: { cwd } } });
}
const WRITE = { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] };
/* What the card of a Write of `file` in a conversation in `cwd` says of the file being outside its folder, with
   `grant` the request's allowSession. */
function outsideOf(file, cwd, grant) {
  const { inFolder, windows, folder } = pageOf(cwd);
  const req = { tool: 'Write', path: file, hasDiff: true, ...(grant ? { allowSession: grant } : {}) };
  return RC.fileCard(req, WRITE, null, false, inFolder, null, windows, folder).outside;
}

const L = '/home/u/ws';
const WS = 'C:\\Users\\u\\ws';
const NAMED = { label: 'Write(/elsewhere/a/**) for this session', rules: [], directories: ['/elsewhere/a'], destination: 'session', where: 'this session', file: '' };
const EDITS = { label: 'all edits and deletes this session', rules: [], directories: [], mode: 'acceptEdits', destination: 'session', where: 'this session', file: '' };

test('a file outside the conversation\'s folder has the folder\'s last name for the line under its folder', () => {
  assert.equal(outsideOf('/elsewhere/a/notes.txt', L, NAMED), 'ws', 'a full path the folder does not start');
  assert.equal(outsideOf('/elsewhere/a/notes.txt', L), 'ws', 'with no grant named either');
  assert.equal(outsideOf(`${L}/created/../a/notes.txt`, L), 'ws', 'a ".." name past the folder climbs out of it');
  assert.equal(outsideOf(`${L}-two/notes.txt`, L), 'ws', 'a folder whose name only starts with the conversation\'s');
  assert.equal(outsideOf(`${L}/../ws-old/notes.txt`, `${L}/`), 'ws', 'the folder written with a slash at its end');
  assert.equal(outsideOf('D:\\other\\notes.txt', WS), 'ws', 'a Windows path on another drive');
  assert.equal(outsideOf(`${WS}\\created\\..\\a\\notes.txt`, WS), 'ws', 'a Windows path that climbs out');
});

test('a file in the conversation\'s folder, a request that stays in its folders and a page with no folder have no such line', () => {
  assert.equal(outsideOf(`${L}/created/a/notes.txt`, L), '', 'in the folder');
  assert.equal(outsideOf(`${L}/created//a/notes.txt`, L), '', 'in the folder, with a run of slashes');
  assert.equal(outsideOf('created/a/notes.txt', L), '', 'a path relative to the folder');
  assert.equal(outsideOf(`${WS}\\created\\a\\notes.txt`, WS), '', 'in a Windows folder');
  assert.equal(outsideOf('c:\\users\\U\\WS\\notes.txt', WS), '', 'in a Windows folder written in another case');
  assert.equal(outsideOf(`${L}/created/../a/notes.txt`, L, EDITS), '', 'a request whose suggestions accept edits and open no folder stays in its folders');
  assert.equal(outsideOf('/elsewhere/a/notes.txt', L, { ...EDITS, directories: ['/elsewhere/a'] }), 'ws', 'one that opens a folder too does not');
  assert.equal(outsideOf('/elsewhere/a/notes.txt', ''), '', 'a page with no folder');
  const { inFolder, windows } = pageOf(L);
  assert.equal(RC.fileCard({ tool: 'Write', path: '/elsewhere/a/notes.txt', hasDiff: true }, WRITE, null, false, inFolder, null, windows).outside, '',
    'no folder given to the card');
});

test('the page draws "Outside the <folder> folder." under the folder line, after the warning sign in the card\'s secondary size', () => {
  assert.match(PAGE, /RC\.fileCard\(req, change, review, claudes, inFolder, own, winCwds\.length > 0, CWDS\[0\] \|\| ''\)/,
    'fileCardOf gives the card the conversation\'s folder');
  assert.match(PAGE, /entry\.fileOutside = el\('div', 'cc-file-outside'\);/, 'the line has a class of its own');
  assert.match(PAGE, /put\(entry\.fileOutside, file\.outside \? `Outside the \$\{RC\.pathShown\(file\.outside\)\} folder\.` : ''\);/,
    'in the panel\'s words, the folder\'s unseen characters by their code');
  assert.match(PAGE, /entry\.fileOutside\.hidden = !file\.outside;/, 'and only for a file outside the folder');
  assert.match(PAGE, /entry\.fileLine\.after\(entry\.fileOutside\);/, 'right under the folder line');
  assert.match(CSS, /\.cc-file-outside \{[^}]*padding-left: calc\(var\(--cc-icon, 16px\) \+ 4px\);[^}]*font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/,
    'room for the sign at its left, in the secondary size');
  assert.match(CSS, /\.cc-file-outside::before \{[^}]*mask: var\(--cc-sign-warning\) center \/ contain no-repeat;/, 'the warning sign');
  assert.match(CSS, /\.cc-file-outside\[hidden\][^{]*\{\s*display: none;/, 'hidden when the file is in the folder');
});
