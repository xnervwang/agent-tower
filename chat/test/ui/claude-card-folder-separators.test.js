// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the folder Claude Code's request card names for a file whose path has a run of separators or "." names in it
 * (RC.fileCard with the page's inFolder and the page's word on whether the conversation's folder is a Windows one), as
 * the Claude Code panel's new look names it: the run is written as its first separator before the folder is found.
 * A Windows path, or any path in a Windows conversation folder, runs over either slash and keeps the two a share
 * starts with; any other path runs over forward slashes only. ".." and names that start with a dot stay. The folder
 * line's hover is the path as Claude asked for it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { el, fakeDocument } = require('./codex-fake-page');
const chatText = require('./page-text');

const PAGE = chatText.script();
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The page's inFolder for the conversation's folder `cwd` (data-cwd), and whether it takes that folder for a Windows
   one, as chat.js's fileCardOf passes it to RC.fileCard. */
function pageOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0 };`)({ body: { dataset: { cwd } } });
}
/* The folder on the card of a Write of `file` in a conversation in `cwd`. */
function folderOn(file, cwd, tool = 'Write') {
  const { inFolder, windows } = pageOf(cwd);
  return RC.fileCard({ tool, path: file, hasDiff: true }, { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] }, null, false, inFolder, null, windows).folder;
}

const WS = 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-Q3x9\\ws';
const WSF = WS.replace(/\\/g, '/');

test('chat.js tells the card whether the conversation\'s folder is a Windows one', () => {
  assert.match(PAGE, /const out = RC\.fileCard\(req, change, review, claudes, inFolder, own, winCwds\.length > 0, CWDS\[0\] \|\| ''\);/);
  assert.equal(pageOf(WS).windows, true);
  assert.equal(pageOf('\\\\server\\share\\ws').windows, true, 'a share');
  assert.equal(pageOf('/w/proj').windows, false);
  assert.equal(pageOf('').windows, false, 'a page with no folder');
});

test('backslashes: two of them, or a "." name, between two names are one backslash', () => {
  assert.equal(folderOn(`${WS}\\created\\\\a\\notes.txt`, WS), 'created\\a');
  assert.equal(folderOn(`${WS}\\created\\.\\a\\notes.txt`, WS), 'created\\a');
  assert.equal(folderOn(`${WS}\\created\\\\\\a\\notes.txt`, WS), 'created\\a', 'three backslashes');
  assert.equal(folderOn(`${WS}\\created\\.\\.\\a\\notes.txt`, WS), 'created\\a', 'two "." names');
  assert.equal(folderOn(`${WS}\\\\created\\notes.txt`, WS), 'created', 'right after the conversation\'s folder');
  assert.equal(folderOn(`${WS}\\.\\created\\notes.txt`, WS), 'created');
  assert.equal(folderOn(`${WS}\\created\\.\\notes.txt`, WS), 'created', 'right before the file\'s name');
});

test('forward slashes in a Windows path: two of them, or a "." name, between two names are one slash', () => {
  assert.equal(folderOn(`${WSF}/created//a/notes.txt`, WS), 'created/a');
  assert.equal(folderOn(`${WSF}/created/./a/notes.txt`, WS), 'created/a');
  assert.equal(folderOn('C:\\ws\\created\\./\\.\\a/.\\\\b\\notes.txt', 'C:\\ws'), 'created\\a/b', 'a run of both slashes keeps its first');
});

test('in a Windows path a file right in the folder, a share, another drive, and names that start with a dot', () => {
  assert.equal(folderOn('C:\\ws\\\\notes.txt', 'C:\\ws'), 'C:\\ws', 'right in the conversation\'s folder, it is named in full');
  assert.equal(folderOn('C:\\ws\\.\\notes.txt', 'C:\\ws'), 'C:\\ws');
  assert.equal(folderOn('\\\\server\\share\\ws\\docs\\\\deep\\.\\x.md', '\\\\server\\share\\ws'), 'docs\\deep', 'a share keeps the two it starts with');
  assert.equal(folderOn('//server/share/ws/docs//deep/x.md', '\\\\server\\share\\ws'), 'docs/deep');
  assert.equal(folderOn('D:\\other\\\\place\\.\\notes.txt', 'C:\\ws'), 'D:\\other\\place', 'outside the conversation\'s folder, in full');
  assert.equal(folderOn('C:\\ws\\created\\\\a\\notes.txt', ''), 'C:\\ws\\created\\a', 'a page with no folder');
  assert.equal(folderOn('C:\\ws\\created\\.hidden\\notes.txt', 'C:\\ws'), 'created\\.hidden');
});

test('in a Windows conversation folder, a path that is not a Windows one runs over backslashes too', () => {
  assert.equal(folderOn('/c/ws/created\\\\a/notes.txt', 'C:\\ws'), '/c/ws/created\\a');
  assert.equal(folderOn('created\\\\a\\notes.txt', 'C:\\ws'), 'created\\a');
});

test('slashes elsewhere: two of them, or a "." name, between two names are one slash', () => {
  assert.equal(folderOn('/w/proj/created//a/notes.txt', '/w/proj'), 'created/a');
  assert.equal(folderOn('/w/proj/created/./a/notes.txt', '/w/proj'), 'created/a');
  assert.equal(folderOn('/w/proj//created/notes.txt', '/w/proj'), 'created', 'right after the conversation\'s folder');
  assert.equal(folderOn('/w/proj/./created/notes.txt', '/w/proj'), 'created');
  assert.equal(folderOn('/w/proj/a/.//./b//c.txt', '/w/proj'), 'a/b');
  assert.equal(folderOn('/w/proj//notes.txt', '/w/proj'), '/w/proj', 'right in the conversation\'s folder, it is named in full');
  assert.equal(folderOn('/other//place/./x.txt', '/w/proj'), '/other/place', 'outside the conversation\'s folder, in full');
  assert.equal(folderOn('/w//a/./b.txt', ''), '/w/a', 'a page with no folder');
  assert.equal(folderOn('/w/proj/a/.git/x', '/w/proj'), 'a/.git', 'a name that starts with a dot stays');
});

test('elsewhere backslashes are not separators to run over', () => {
  assert.equal(folderOn('/w/proj/a\\\\b/c.txt', '/w/proj'), 'a\\\\b');
  assert.equal(folderOn('/w/proj/a\\.\\b/c.txt', '/w/proj'), 'a\\.\\b');
});

test('the folder line\'s hover and the words it is read out as are the path as Claude asked for it', () => {
  const a = PAGE.indexOf('  function paintFileCard(entry, file) {');
  const b = PAGE.indexOf('\n  /* The second answer of Claude Code', a);
  assert.ok(a > 0 && b > a, 'the page has paintFileCard');
  const document = { ...fakeDocument(), createElement: (t) => el(t), defaultView: null };
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const paint = new Function('el', 'document', 'put', 'RC', 'fill', `${PAGE.slice(a, b)}\nreturn paintFileCard;`)(el, document, put, RC, () => {});
  for (const [file, cwd] of [[`${WS}\\created\\\\a\\notes.txt`, WS], ['/w/proj/created/./a/notes.txt', '/w/proj']]) {
    const entry = { cardDiff: el('div'), path: el('div'), what: el('div'), item: { request: { tool: 'Write', path: file } } };
    el('div').append(entry.cardDiff);
    const { inFolder, windows } = pageOf(cwd);
    paint(entry, RC.fileCard(entry.item.request, { kind: 'write', rows: [] }, null, false, inFolder, null, windows));
    assert.equal(entry.fileDir.textContent, file.includes('\\') ? 'created\\a' : 'created/a');
    assert.equal(entry.fileDir.title, file);
    assert.equal(entry.fileDir.getAttribute('aria-label'), file);
  }
});
