// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words the window step of the subagent filter (test/vscode/chat/lib/claude-subagent-only-rows.js readRows) reads
 * from a Claude Code page's log. A row of the log that has been drawn is skipped while out of sight (chat.css
 * content-visibility: auto), and a row that comes back from display: none, as the last answer does when the filter goes
 * back to All, is skipped by the browser's innerText from that moment until the page's next frame finds it in sight,
 * though the page draws it in that frame. The step reads the log as soon as the pill says All, which can be before that
 * frame, so it reads the rows as drawn whether or not the browser is skipping them, and still leaves out a row under
 * display: none, as the main conversation's answer is while one subagent's rows show.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('vm');

const STEP = require(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-subagent-only-rows.js'));

/* A page whose log has `rows` ({ text, drawn, back, hidden }): `drawn`, drawn once and so under content-visibility:
   auto; `back`, given its box again since the page's last frame; `hidden`, under display: none. The log's innerText
   leaves out a hidden row, and a drawn row that came back unless its own style makes it visible, as the browser does
   before the next frame. */
function page(rows, { pill = 'Show: All', lines = ['Ran an agent'] } = {}) {
  const els = rows.map((r) => ({ ...r, style: { contentVisibility: '' } }));
  const skipped = (r) => r.drawn && r.back && r.style.contentVisibility !== 'visible';
  const log = { children: els, get innerText() { return els.filter((r) => !r.hidden && !skipped(r)).map((r) => r.text).join('\n'); } };
  const shownLines = lines.map((t) => ({ textContent: t, getClientRects: () => [{}] }));
  const document = {
    getElementById: (id) => (id === 'log' ? log : id === 'subBtn' ? { hidden: false, textContent: pill } : null),
    body: { classList: { contains: (c) => c === 'focus-view' } },
    querySelectorAll: (sel) => (sel === '#log .focus-line' ? shownLines : []),
  };
  return { els, context: { document, getComputedStyle: () => ({ display: 'flex' }) } };
}
const read = (p) => vm.runInNewContext(`(${STEP.readRows.toString()})()`, p.context);

test('back under All, the last answer is read in the frame it comes back in', () => {
  const p = page([{ text: '01:23:01 [turn:t3-replies-subagent]' }, { text: 'Ran an agent' }, { text: 'The helper found the README.', drawn: true, back: true }]);
  const got = read(p);
  assert.equal(got.pill, 'Show: All');
  assert.deepEqual([...got.lines], ['Ran an agent']);
  assert.ok(got.words.includes('The helper found the README.'), `the answer is among the words: ${got.words}`);
  assert.deepEqual(p.els.map((r) => r.style.contentVisibility), ['', '', ''], "each row gets its own content-visibility back");
});

test('a row under display: none is still left out of the words', () => {
  const p = page([{ text: 'The README holds one heading.', drawn: true }, { text: 'The helper found the README.', drawn: true, hidden: true }], { pill: 'Show: Look for the README', lines: [] });
  const got = read(p);
  assert.ok(got.words.includes('The README holds one heading.'), got.words);
  assert.ok(!got.words.includes('The helper found the README.'), `the hidden answer is not among the words: ${got.words}`);
});
