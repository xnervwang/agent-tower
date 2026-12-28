// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the list of files a Claude Code Grep or Glob found, which its count at the row's right folds under the row,
 * as the Claude Code panel's new look draws it: the engine gives the list with the count where the program's account
 * names the folder it searched from (src/engines/claude/search-count.js listOf), the page makes the count the button
 * that folds the row (media/claude-search-count.js foldOf, media/claude-ended-fold.js) and draws the list in the row's
 * box (paintList), and chat.js wires them.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const SCT = require('../../media/claude-search-count.js');
const EFOLD = require('../../media/claude-ended-fold.js');
const { Doc } = require('./home-dom');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..', '..');
const M = require(path.join(ROOT, 'src', 'engines', 'claude', 'mapper.js'));
const { searchCountOf, LISTED_MOST } = require(path.join(ROOT, 'src', 'engines', 'claude', 'search-count.js'));
const chatText = require('./page-text');
const MEDIA = path.join(ROOT, 'chat', 'media');
const PAGE = chatText.script();
const SHEET = fs.readFileSync(path.join(MEDIA, 'claude-search-count.css'), 'utf8');
const T = 1700000000000;
const SID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const CWD = '/w/ledger';

const TESTS = ['tests/test_a.py', 'tests/test_b.py', 'tests/test_c.py'];
const globMeta = (files, more = {}) => ({ filenames: files, durationMs: 4, numFiles: files.length, truncated: false, cwd: CWD, ...more });

test('the engine gives a Glob\'s and a Grep\'s list of files with their count where the program names its folder', () => {
  assert.deepEqual(searchCountOf('Glob', TESTS.join('\n'), globMeta(TESTS), false),
    { words: '3 files', opens: false, list: { folder: CWD, files: TESTS } }, 'a Glob');
  const grep = `Found 2 files\nsrc/a.py\nsrc/b.py`;
  assert.deepEqual(searchCountOf('Grep', grep, { mode: 'files_with_matches', filenames: ['src/a.py', 'src/b.py'], numFiles: 2, totalFiles: 2, cwd: CWD }, false),
    { words: '2 files', opens: false, list: { folder: CWD, files: ['src/a.py', 'src/b.py'] } }, 'a Grep\'s list of files, without its "Found" line');
  const cut = `${TESTS.slice(0, 2).join('\n')}\n(Results are truncated. Consider using a more specific path or pattern.)`;
  assert.deepEqual(searchCountOf('Glob', cut, globMeta(TESTS.slice(0, 2), { truncated: true }), false),
    { words: 'First 2 files', opens: false, list: { folder: CWD, files: TESTS.slice(0, 2) } }, 'a list cut short, without the program\'s note');
  const limited = `Found 2 files limit: 2\nsrc/a.py\nsrc/b.py`;
  assert.deepEqual(searchCountOf('Grep', limited, { mode: 'files_with_matches', numFiles: 2, totalFiles: 5, cwd: CWD }, false),
    { words: 'First 2 files', opens: false, list: { folder: CWD, files: ['src/a.py', 'src/b.py'] } }, 'a Grep\'s list cut at its limit');
});

test('the words open the result, with no list, where the panel\'s do', () => {
  const opens = (tool, text, meta, why) => assert.deepEqual(searchCountOf(tool, text, meta, false), { words: searchCountOf(tool, text, meta, false).words, opens: true }, why);
  opens('Glob', TESTS.join('\n'), globMeta(TESTS, { cwd: undefined }), 'no folder in the account');
  opens('Glob', TESTS.join('\n'), globMeta(TESTS, { timedOut: true }), 'a search that timed out');
  opens('Glob', TESTS.join('\n'), globMeta(TESTS, { numFiles: 4 }), 'an account counting other files than the text lists');
  opens('Grep', 'Found 2 files offset: 2\nsrc/c.py\nsrc/d.py', { mode: 'files_with_matches', numFiles: 2, totalFiles: 4, appliedOffset: 2, cwd: CWD }, 'a page of files further on');
  opens('Grep', '<persisted-output>\nsrc/a.py\n</persisted-output>', { mode: 'files_with_matches', numFiles: 2, totalFiles: 2, cwd: CWD }, 'a text in angle brackets');
  const many = Array.from({ length: LISTED_MOST + 1 }, (_, i) => `f${i}.py`);
  opens('Glob', many.join('\n'), globMeta(many), 'a list longer than the page is given');
  assert.deepEqual(searchCountOf('Grep', 'src/a.py:1:x\nsrc/b.py:2:y', { mode: 'content', numFiles: 0, numLines: 2, cwd: CWD }, false), { words: '2 lines', opens: true },
    'what a Grep printed in content mode opens the result');
  assert.deepEqual(searchCountOf('Grep', 'src/a.py:3\n\nFound 3 total occurrences across 1 file.', { mode: 'count', numFiles: 1, numMatches: 3, cwd: CWD }, false),
    { words: '3 matches', opens: true }, 'a count of matches opens the result');
  assert.deepEqual(searchCountOf('Glob', 'No files found', globMeta([]), false), { words: 'No files found', opens: false });
});

test('while the conversation runs, the list reaches the row, whose count then folds it', () => {
  const m = M.createMapper({ now: () => T, jobs: null, durable: () => [] });
  m.startTurn('turn-1');
  const evs = [{ type: 'turnStart', turnId: 'turn-1', at: T }];
  evs.push(...m.feed({ type: 'assistant', session_id: SID, parent_tool_use_id: null,
    message: { id: 'msg_1', role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_l1', name: 'Glob', input: { pattern: 'tests/test_*.py' } }] } }));
  evs.push(...m.feed({ type: 'user', session_id: SID, parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_l1', content: TESTS.join('\n') }] }, tool_use_result: globMeta(TESTS) }));
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(evs, s, T + 2);
  const row = s.items.find((i) => i.kind === 'tool' && i.name === 'Glob');
  const end = SCT.endOf(row);
  assert.deepEqual(end, { words: '3 files', opens: false, list: { folder: CWD, files: TESTS } });
  assert.equal(SCT.folds(end), true);
  assert.deepEqual(SCT.foldOf(end), { name: '3 files' }, 'the button is named by its words alone');
  assert.equal(SCT.foldOf({ words: '3 lines', opens: true }), false, 'a count that opens folds nothing');
  assert.equal(SCT.endOf({ ...row, display: { search: { words: '3 files', opens: false, list: { folder: CWD, files: [1, 2] } } } }).list, undefined,
    'a list that is not the engine\'s is no list');
});

test('a file\'s row names it and, after it, the folder it is in; a whole path is a link', () => {
  assert.equal(SCT.pathOf('tests/test_a.py', '/w/ledger'), '/w/ledger/tests/test_a.py');
  assert.equal(SCT.pathOf('/elsewhere/x.py', '/w/ledger'), '/elsewhere/x.py', 'a whole path stays as it is');
  assert.equal(SCT.pathOf('tests\\a.py', 'C:\\w\\ledger'), 'C:\\w\\ledger\\tests\\a.py', 'a Windows folder joins with its own separator');
  assert.equal(SCT.pathOf('a.py', 'C:\\w\\'), 'C:\\w\\a.py');
  assert.deepEqual(SCT.partsOf('tests/test_a.py', '/w/ledger/tests/test_a.py'), { name: 'test_a.py', place: 'tests' });
  assert.deepEqual(SCT.partsOf('README.md', '/w/ledger/README.md'), { name: 'README.md', place: '' }, 'a file in the folder searched has no folder after it');
  assert.deepEqual(SCT.partsOf('/x.py', '/x.py'), { name: 'x.py', place: '/' }, 'the root keeps its separator');
  assert.deepEqual(SCT.partsOf('src/app\\b.py', 'C:\\w\\src/app\\b.py'), { name: 'b.py', place: 'src/app' }, 'either separator on Windows');
  assert.equal(SCT.opensFile('/w/ledger/a.py'), true);
  assert.equal(SCT.opensFile('C:\\w\\a.py'), true);
  assert.equal(SCT.opensFile('\\\\server\\share\\a.py'), false, 'not a file through a server');
  assert.equal(SCT.opensFile('relative/a.py'), false);
});

/* A row's parts as chat.js makes them for paintList: its OUT box, the box's text and the foot with Open in editor. */
function rowParts() {
  const doc = new Doc();
  const outBox = doc.createElement('div');
  outBox.className = 'tool-row tool-out';
  const label = doc.createElement('div');
  label.className = 'tool-row-label';
  const wrap = doc.createElement('div');
  const outPre = doc.createElement('pre');
  const foot = doc.createElement('div');
  foot.className = 'out-foot';
  const outMore = doc.createElement('button');
  outMore.className = 'out-more';
  const outOpen = doc.createElement('button');
  outOpen.className = 'out-open';
  outOpen.hidden = true;
  foot.append(outMore, outOpen);
  wrap.append(outPre, foot);
  outBox.append(label, wrap);
  doc.body.append(outBox);
  return { doc, entry: { outBox, outPre, outMore, outOpen, outShown: 'what was there' } };
}
const names = (pre) => pre.querySelectorAll('.search-file').filter((r) => !r.closest('[hidden]')).map((r) => r.querySelector('.search-name').textContent);

test('the list shows each file in the row\'s box with Open in editor under it', () => {
  const { doc, entry } = rowParts();
  const posted = [];
  const ways = { openFile: (p) => posted.push(['file', p]), openResult: () => posted.push(['result']) };
  const end = { words: '3 files', opens: false, list: { folder: CWD, files: ['tests/test_a.py', 'tests/test_b.py', 'README.md'] } };
  SCT.paintList(entry, end, ways);
  assert.ok(entry.outBox.classList.contains(SCT.LIST));
  assert.deepEqual(names(entry.outPre), ['test_a.py', 'test_b.py', 'README.md']);
  const first = entry.outPre.querySelector('.search-file');
  assert.equal(first.querySelector('.search-name').tagName, 'A');
  assert.equal(first.querySelector('.search-name').getAttribute('data-path'), '/w/ledger/tests/test_a.py');
  assert.equal(first.querySelector('.search-name').getAttribute('aria-description'), 'tests');
  assert.equal(first.querySelector('.search-place').textContent, 'tests');
  assert.equal(first.querySelector('.search-place').title, 'tests');
  assert.equal(entry.outPre.querySelectorAll('.search-file')[2].querySelector('.search-place'), null, 'a file in the folder searched');
  assert.equal(entry.outOpen.hidden, false, 'Open in editor shows');
  assert.equal(entry.outMore.hidden, true, 'a command\'s count of more lines does not');
  assert.equal(entry.searchMore.hidden, true, 'three files need no button of their own');
  assert.equal(entry.outShown, 'what was there', 'chat.js\'s note of what it wrote is kept, so that it does not write it again over the list');
  assert.equal(entry.outPre.getAttribute('tabindex'), '0', 'Tab reaches the list');
  assert.equal(entry.outPre.getAttribute('aria-description'), SCT.HINT);
  first.querySelector('.search-name').dispatchEvent(doc.event('click', { detail: 1 }));
  assert.deepEqual(posted.shift(), ['file', '/w/ledger/tests/test_a.py'], 'a file\'s name opens it');
  first.querySelector('.search-place').dispatchEvent(doc.event('click', { detail: 1 }));
  assert.deepEqual(posted.shift(), ['result'], 'a click anywhere else on the list opens the whole result');
  entry.outPre.dispatchEvent(doc.event('keydown', { key: 'Enter' }));
  assert.deepEqual(posted.shift(), ['result'], 'and so does Enter on it');
  assert.equal(posted.length, 0);
  SCT.clearList(entry);
  assert.ok(!entry.outBox.classList.contains(SCT.LIST));
  assert.equal(entry.outPre.textContent, 'what was there', 'the output chat.js wrote is back');
  assert.equal(entry.outPre.getAttribute('tabindex'), null);
  entry.outPre.dispatchEvent(doc.event('click', { detail: 1 }));
  assert.equal(posted.length, 0, 'once the list is gone a click on the box is chat.js\'s again');
});

test('a list of more than seven files shows six, then "N more files", which shows the rest and turns into Show less', () => {
  const { entry } = rowParts();
  const files = Array.from({ length: 17 }, (_, i) => `expenses/f${i}.py`);
  SCT.paintList(entry, { words: '17 files', opens: false, list: { folder: CWD, files } }, {});
  assert.deepEqual(names(entry.outPre), files.slice(0, SCT.SHOWN).map((f) => f.slice(9)));
  const more = entry.searchMore;
  assert.equal(more.hidden, false);
  assert.equal(more.textContent, '11 more files');
  assert.equal(more.nextElementSibling, entry.outOpen, 'at the left of Open in editor');
  more.click();
  assert.equal(names(entry.outPre).length, 17);
  assert.equal(more.textContent, SCT.SHOW_LESS);
  assert.ok(more.classList.contains('less'));
  more.click();
  assert.equal(names(entry.outPre).length, SCT.SHOWN);
  const rest = entry.outPre.querySelector('.search-rest');
  assert.equal(rest.getAttribute('hidden'), 'until-found', 'the rest is hidden until found, for the page\'s find in session');
  rest.dispatchEvent(rest.ownerDocument.event('beforematch'));
  assert.equal(names(entry.outPre).length, 17, 'a match found in it shows the rest');
  assert.equal(more.textContent, SCT.SHOW_LESS, 'and the button says Show less');
  assert.equal(SCT.moreWords(SCT.SHOWN + 1, false), '1 more file');
  const seven = rowParts().entry;
  SCT.paintList(seven, { words: '7 files', opens: false, list: { folder: CWD, files: files.slice(0, 7) } }, {});
  assert.equal(names(seven.outPre).length, 7, 'seven files show whole');
  assert.equal(seven.searchMore.hidden, true);
});

test('the count that folds a list is the button with the caret, named by its words, and the head no button', () => {
  const doc = new Doc();
  const head = doc.createElement('div');
  head.className = 'tool-head';
  head.setAttribute('role', 'button');
  head.setAttribute('tabindex', '0');
  const state = doc.createElement('span');
  state.className = 'tool-state';
  state.textContent = '6 files';
  const chev = doc.createElement('span');
  chev.className = 'chev';
  head.append(state, chev);
  EFOLD.paint(state, SCT.foldOf({ words: '6 files', opens: false, list: { folder: CWD, files: ['a'] } }), false, doc);
  assert.equal(state.getAttribute('role'), 'button');
  assert.equal(state.getAttribute('aria-label'), '6 files', 'not "6 files, diff"');
  assert.equal(state.getAttribute('aria-expanded'), 'false');
  assert.ok(state.classList.contains(EFOLD.COUNT), 'drawn as a count, underlined under the pointer');
  assert.ok(!state.classList.contains(EFOLD.NAMED), 'its words take part in a selection');
  assert.ok(state.querySelector(`.${EFOLD.CARET}`) || [...state.childNodes].some((c) => c.getAttribute && c.getAttribute('class') === EFOLD.CARET), 'the caret after the words');
  assert.equal(chev.hidden, true, 'the row\'s own arrow gives way to it');
  assert.equal(EFOLD.headOf(head, state), true);
  assert.equal(head.getAttribute('role'), null);
  EFOLD.expand(state, true);
  assert.equal(state.getAttribute('aria-expanded'), 'true');
  EFOLD.paint(state, false, false, doc);
  assert.equal(state.getAttribute('role'), null, 'taken back once it folds nothing');
});

test('the page wires the list: the count folds it, the box shows it in place of the input and output', () => {
  assert.match(PAGE, /const listed = typeof SCT !== 'undefined' && !!SCT && SCT\.folds\(entry\.countEnd\);/);
  assert.match(PAGE, /entry\.el\.classList\.toggle\('search-listed', listed\);/);
  assert.match(PAGE, /if \(!paintRequest\(entry, item, mcp\)\) entry\.inBox\.hidden = true;\n\s+\/\* Nor under a search's count that folds its list of files \(SCT\)\. \*\/\n\s+if \(listed\) entry\.inBox\.hidden = true;/, 'no input box under a row that lists files');
  assert.match(PAGE, /else showOutput\(entry, result\);\n(\s+\/\*[^]*?\*\/\n)?\s+if \(listed\) \{\n\s+SCT\.paintList\(entry, entry\.countEnd, \{ openFile: \(path\) => api\.postMessage\(\{ type: 'openFile', path, line: 0, col: 0 \}\),/,
    'the list over the output chat.js has just written');
  assert.match(PAGE, /\} else if \(typeof SCT !== 'undefined' && SCT\) SCT\.clearList\(entry\);/);
  assert.match(PAGE, /openResult: \(\) => \{ if \(entry\.item\) api\.postMessage\(\{ type: 'openToolPart', itemId: entry\.item\.id, part: 'output' \}\); \}/,
    'Open in editor and the list open "Glob output" as the words of a count that opens do');
  assert.match(PAGE, /\|\| \(listed && SCT\.foldOf\(entry\.countEnd\)\), entry\.open\);/, 'the count is the button that folds the row');
  assert.ok(at('claude-search-count.css') > at('claude-call-box.css'), 'the sheet after the call box\'s, whose rules it replaces');
  assert.match(SHEET, /\.tool\.search-listed > \.tool-body \{\n\s+background: var\(--cc-well\);/);
  assert.match(SHEET, /font-size: calc\(var\(--vscode-chat-font-size, 13px\) \* 12 \/ 13\);/, 'the panel\'s secondary size');
  assert.match(SHEET, /line-height: round\(1\.6em, 1px\);/);
  assert.match(SHEET, /\.search-place \{[^}]*direction: rtl;[^}]*text-overflow: ellipsis;/);
  assert.match(SHEET, /\.search-name:not\(:last-child\) \{\n\s+max-width: 70%;/);
});
