// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests the folder line of Claude Code's request card for a file whose name is not plain, as the Claude Code panel's
 * new look writes it (RC.namesFile, and RC.folderOf through RC.fileCard with the page's inFolder; chat.js
 * paintFileCard; claude-file-named.css). A name of one to 64 letters, digits, "_", ".", "@" or "-" after the path's last
 * separator is left out and the line names the folder. Any other name stays, and the line names the file by its whole
 * path, relative to the conversation's folder when the file is in it: a space, a letter of another script, a bracket,
 * a backslash in a name on Linux or macOS, more than 64 characters. On Windows either slash is a separator before a
 * name, and a name that with the backslash before it reads as a coded mark (\u200E) stays too. A slash a path starts
 * with is not one before a name. Such a line carries data-has-name, and the open card's title is then held to four
 * lines, the file's name inline in them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const { at } = require('./page-order');
const { el, fakeDocument } = require('./codex-fake-page');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = fs.readFileSync(path.join(MEDIA, 'chat.js'), 'utf8');
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
/* The page's inFolder for the conversation's folder `cwd` (data-cwd), and whether it takes that folder for a Windows
   one, as chat.js's fileCardOf passes them to RC.fileCard. */
function pageOf(cwd) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom, 'the page has its folders and inFolder');
  return new Function('document', `${PAGE.slice(cwdFrom, cwdTo)}\nreturn { inFolder, windows: winCwds.length > 0 };`)({ body: { dataset: { cwd } } });
}
/* The card's folder line for a request of `tool` on `file` in a conversation in `cwd`: { folder, named }. */
function lineOn(file, cwd, tool = 'Write') {
  const { inFolder, windows } = pageOf(cwd);
  const c = RC.fileCard({ tool, path: file, hasDiff: true }, { kind: 'write', rows: [{ k: '+', t: 'alpha', n: 1 }] }, null, false, inFolder, null, windows);
  return { folder: c.folder, named: c.named };
}

const L = '/w/proj';
const WS = 'C:\\Users\\dev\\AppData\\Local\\Temp\\vsc-chat-N4m3\\ws';
const SEVENTY = `${'a'.repeat(66)}.txt`;
const SIXTY_FOUR = `${'b'.repeat(60)}.txt`;
const SIXTY_FIVE = `${'b'.repeat(61)}.txt`;

test('Linux or macOS: a plain name is left out, any other stays and the line names the whole relative path', () => {
  const cases = [
    [`${L}/created/notes.txt`, 'created', false],
    [`${L}/created/@scope-x_1.2.txt`, 'created', false, 'an at sign, dashes, an underscore and dots'],
    [`${L}/created/quarterly-summary-for-the-north-east-region.txt`, 'created', false, 'a plain name over 24 characters'],
    [`${L}/created/${SIXTY_FOUR}`, 'created', false, '64 plain characters'],
    [`${L}/created/my notes.txt`, 'created/my notes.txt', true, 'a space'],
    [`${L}/created/笔记.txt`, 'created/笔记.txt', true, 'Chinese'],
    [`${L}/created/report (final).txt`, 'created/report (final).txt', true, 'brackets'],
    [`${L}/created/${SIXTY_FIVE}`, `created/${SIXTY_FIVE}`, true, '65 plain characters'],
    [`${L}/created/${SEVENTY}`, `created/${SEVENTY}`, true, '70 characters'],
    [`${L}/dir/we\\ird.txt`, 'dir/we\\ird.txt', true, 'a backslash in the name is not a separator'],
    [`${L}/a\\b/c.txt`, 'a\\b', false, 'a backslash in the folder, a plain name'],
  ];
  for (const [file, folder, named, what] of cases) assert.deepEqual(lineOn(file, L), { folder, named }, what || file);
});

test('Linux or macOS: an odd name right in the folder, outside it, at the root, and with no folder', () => {
  assert.deepEqual(lineOn(`${L}/my notes.txt`, L), { folder: 'my notes.txt', named: true }, 'right in the conversation\'s folder, the name alone');
  assert.deepEqual(lineOn(`${L}/notes.txt`, L), { folder: L, named: false }, 'a plain name there: the folder in full, as before');
  assert.deepEqual(lineOn('/other/place/my notes.txt', L), { folder: '/other/place/my notes.txt', named: true }, 'outside the conversation\'s folder, in full');
  assert.deepEqual(lineOn('/notes.txt', L), { folder: '/notes.txt', named: true }, 'the slash a path starts with is not one before a name');
  assert.deepEqual(lineOn('/w/created/my notes.txt', ''), { folder: '/w/created/my notes.txt', named: true }, 'a page with no folder');
  assert.deepEqual(lineOn(`${L}/created//my notes.txt`, L), { folder: 'created/my notes.txt', named: true }, 'a run of slashes is one first');
  assert.deepEqual(lineOn(`${L}/created/sub/`, L), { folder: 'created/sub/', named: true }, 'a path ending in a slash has no name to leave out');
  assert.deepEqual(lineOn('my notes.txt', ''), { folder: 'my notes.txt', named: true }, 'a relative path');
  assert.deepEqual(lineOn('notes.txt', ''), { folder: 'notes.txt', named: false }, 'a relative plain name is still named');
});

test('Windows: either slash is a separator, and a name that reads as a coded mark stays', () => {
  const cases = [
    [`${WS}\\created\\notes.txt`, 'created', false],
    [`${WS}\\created\\my notes.txt`, 'created\\my notes.txt', true, 'a space'],
    [`${WS}\\created\\笔记.txt`, 'created\\笔记.txt', true, 'Chinese'],
    [`${WS}\\created\\report (final).txt`, 'created\\report (final).txt', true, 'brackets'],
    [`${WS}\\created\\${SEVENTY}`, `created\\${SEVENTY}`, true, '70 characters'],
    [`${WS.replace(/\\/g, '/')}/created/my notes.txt`, 'created/my notes.txt', true, 'forward slashes'],
    [`${WS}\\created/notes.txt`, 'created', false, 'a forward slash before a plain name'],
    [`${WS}\\my notes.txt`, 'my notes.txt', true, 'right in the conversation\'s folder'],
    [`${WS}\\created\\u200E.txt`, 'created\\u200E.txt', true, 'a name that with its backslash reads as a coded mark'],
    [`${WS}\\created\\u202Cnotes.txt`, 'created\\u202Cnotes.txt', true, 'another coded mark'],
    [`${WS}\\created\\u200e.txt`, 'created', false, 'the same in lower case is a plain name'],
    ['\\\\server\\share\\ws\\docs\\my notes.txt', 'docs\\my notes.txt', true, 'a share'],
    ['D:\\other\\my notes.txt', 'D:\\other\\my notes.txt', true, 'another drive, in full'],
    ['C:\\notes.txt', 'C:', false, 'a drive\'s root keeps the drive'],
  ];
  for (const [file, folder, named, what] of cases) {
    const cwd = file.startsWith('\\\\') ? '\\\\server\\share\\ws' : WS;
    assert.deepEqual(lineOn(file, cwd), { folder, named }, what || file);
  }
});

test('the rule is the same for an edit, and namesFile reads the path as the card does', () => {
  assert.deepEqual(lineOn(`${L}/created/my notes.txt`, L, 'Edit'), { folder: 'created/my notes.txt', named: true });
  assert.deepEqual(lineOn(`${L}/created/notes.txt`, L, 'Edit'), { folder: 'created', named: false });
  assert.equal(RC.namesFile('/w/a b.txt'), true);
  assert.equal(RC.namesFile('/w/ab.txt'), false);
  assert.equal(RC.namesFile('C:\\w\\ab.txt'), false, 'a Windows path is read as one without the page\'s word');
  assert.equal(RC.namesFile('/w/x\\ab.txt'), true, 'a backslash elsewhere is part of the name');
  assert.equal(RC.namesFile('/w/x\\ab.txt', true), false, 'in a Windows conversation folder it is a separator');
  assert.equal(RC.namesFile(''), true, 'no path: nothing to leave out');
});

/* chat.js paintFileCard, run on the page's own source with stand-in elements. */
function painter() {
  const a = PAGE.indexOf('  function paintFileCard(entry, file) {');
  const b = PAGE.indexOf('\n  /* The second answer of Claude Code', a);
  assert.ok(a > 0 && b > a, 'the page has paintFileCard');
  const document = { ...fakeDocument(), createElement: (t) => el(t), defaultView: null };
  const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  return new Function('el', 'document', 'put', 'RC', 'fill', `${PAGE.slice(a, b)}\nreturn paintFileCard;`)(el, document, put, RC, () => {});
}

test('the folder line of a file it names carries data-has-name, and loses it for a plain name', () => {
  const paint = painter();
  const entry = { cardDiff: el('div'), path: el('div'), what: el('div'), item: { request: { tool: 'Write', path: `${L}/created/my notes.txt` } } };
  el('div').append(entry.cardDiff);
  const { inFolder, windows } = pageOf(L);
  paint(entry, RC.fileCard(entry.item.request, { kind: 'write', rows: [] }, null, false, inFolder, null, windows));
  assert.equal(entry.fileDir.textContent, 'created/my notes.txt');
  assert.equal(entry.fileLine.getAttribute('data-has-name'), '');
  assert.equal(entry.fileDir.title, `${L}/created/my notes.txt`, 'its hover is the path as asked');
  entry.item.request = { tool: 'Write', path: `${L}/created/notes.txt` };
  paint(entry, RC.fileCard(entry.item.request, { kind: 'write', rows: [] }, null, false, inFolder, null, windows));
  assert.equal(entry.fileDir.textContent, 'created');
  assert.equal(entry.fileLine.getAttribute('data-has-name'), null);
});

test('an open card whose folder line names the file holds its title to four lines, its name inline', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-file-named.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const card = 'body:not([data-agent="Codex"]) .permission:not(.settled):not(.folded):has(> .cc-file-line[data-has-name]) > .perm-title';
  const rule = (sel) => { const m = new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(css); return m ? m[1] : ''; };
  const title = rule(card);
  for (const decl of ['display: -webkit-box;', '-webkit-box-orient: vertical;', '-webkit-line-clamp: 4;', 'line-clamp: 4;', 'overflow: hidden;']) assert.ok(title.includes(decl), decl);
  const name = rule(`${card} .tool-name`);
  assert.ok(name.includes('display: inline;') && name.includes('text-wrap: inherit;'), 'the file\'s name runs on in the title\'s lines');
  assert.ok(at('claude-file-named.css') > at('claude-look.css'), 'after claude-look.css, whose display of the title it replaces');
  assert.ok(at('claude-file-named.css') > at('claude-folded-dot.css'), 'after the folded card\'s rules, which it leaves alone');
});
