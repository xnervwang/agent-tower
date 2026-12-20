// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The arrow at the end of a NotebookEdit's row, and of any row whose count is a whole text's lines alone, on a Claude
 * Code page, as the Claude Code panel's new look draws the row of an edit, a write and a notebook cell's edit alike:
 * whatever the row's end says (its count, "1 line", or how the call ended, Failed), it is a button with the caret after
 * it wherever the row has lines under it to fold (media/claude-ended-fold.js folds, counts and paint, wired in
 * media/chat.js). A failed row folds exactly where claude-edit-failure.js keeps its lines under the failure's words.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const EFAIL = require('../../media/claude-edit-failure.js');
const RC = require('../../media/claude-request-card.js');
const CL = require('../../media/claude-count-lead.js');
const vm = require('../../src/ui/view-model');
const { el, fakeEl } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const AGENT = 'Claude Code';

function pageLine(start) {
  const line = PAGE.split('\n').find((l) => l.startsWith(start));
  assert.ok(line, `chat.js has ${start.trim()}`);
  return line;
}
/* chat.js's changeLabel on a Claude Code page, with the helpers the page gives it. */
const changeLabel = (() => {
  const from = PAGE.indexOf('  function changeLabel(');
  const to = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function countRole(', from)) + 4;
  assert.ok(from > 0 && to > from, 'the page has changeLabel');
  const window = { ClaudeRequestCard: RC, ClaudeCountLead: CL };
  const MARKS = new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageLine('  const MARKS = ')}\nreturn MARKS;`)(AGENT, window);
  const LEAD = new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${pageLine('  const CLEAD = ')}\nreturn CLEAD;`)(AGENT, window);
  const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
  return new Function('document', 'el', 'AGENT', 'MARKS', 'CLEAD', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${PAGE.slice(from, to)}\nreturn changeLabel;`)(document, el, AGENT, MARKS, LEAD);
})();

/* The classes chat.js counts a state's children by when it asks whether the state shows a count (`counted`). */
const COUNTED = (() => {
  const line = PAGE.split('\n').find((l) => l.includes('EFOLD.counts({ counted: !!entry.state.querySelector('));
  assert.ok(line, 'chat.js asks EFOLD.counts whether the state is a count');
  const m = /:scope > :is\(([^)]*)\)/.exec(line);
  assert.ok(m, 'by the state\'s own children');
  return m[1].split(',').map((s) => s.trim().replace(/^\./, ''));
})();
const counted = (state) => state.children.some((c) => c.classList && COUNTED.some((k) => c.classList.contains(k)));

/* A row's head as chat.js makes it: its state, then the row's arrow. */
function head() {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = el('span', 'tool-state');
  const chev = el('span', 'chev');
  h.append(state, chev);
  return { h, state, chev };
}
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };
const caretOf = (state) => state.children.find((c) => c.getAttribute && c.getAttribute('class') === EF.CARET) || null;

const CELL = Object.freeze({ notebook_path: '/w/bench/read.ipynb', cell_id: 'cell-1', new_source: 'plot(sizes)' });
const cell = (over = {}) => vm.changeOf('NotebookEdit', { ...CELL, ...over }, 'claude');
const call = (over = {}) => ({ kind: 'tool', name: 'NotebookEdit', input: JSON.stringify(CELL), ...over });

test('a notebook cell\'s edit that went through: "1 line" and the caret are one button, named "1 line, diff"', () => {
  const change = cell();
  assert.equal(change.whole, true, 'the cell is a whole text');
  assert.equal(change.uncounted, true, 'with no figures');
  const { h, state, chev } = head();
  changeLabel(state, change);
  assert.equal(state.textContent, '1 line');
  assert.equal(counted(state), true, 'chat.js reads its count as a count');
  const on = EF.folds({ item: call({ state: 'done' }), words: state.textContent, declined: null, failed: false, change })
    || EF.counts({ counted: counted(state), lines: false, freed: false, waiting: false, change });
  assert.equal(on, true);
  EF.paint(state, on, true, DOC);
  assert.ok(caretOf(state), 'the caret after the words');
  assert.equal(state.getAttribute('role'), 'button');
  assert.equal(state.getAttribute('tabindex'), '0');
  assert.equal(state.getAttribute('aria-label'), '1 line, diff', 'named as the panel names it');
  assert.equal(state.getAttribute('aria-expanded'), 'true');
  assert.ok(state.classList.contains(EF.COUNT), "in a count's look");
  assert.equal(chev.hidden, true, "the row's own arrow gives way to the caret");
  assert.equal(EF.headOf(h, state), true, 'the head is no button of its own then');
});

test('so is a cell of several lines, and a write\'s whole file given without figures', () => {
  const three = cell({ new_source: 'import pandas\n\nplot(sizes)' });
  const s = el('span', 'tool-state');
  changeLabel(s, three);
  assert.equal(s.textContent, '3 lines');
  assert.equal(EF.counts({ counted: counted(s), change: three }), true);
  const whole = { kind: 'edit', path: '/w/docs/streaming.md', whole: true, lines: 3, uncounted: true, added: 0, removed: 0,
    rows: [{ k: ' ', t: '# Streaming', o: 1, n: 1 }, { k: ' ', t: '', o: 2, n: 2 }, { k: ' ', t: 'Files over 5 MB are read a line at a time.', o: 3, n: 3 }], more: 0 };
  const w = el('span', 'tool-state');
  changeLabel(w, whole);
  assert.equal(w.textContent, '3 lines');
  assert.equal(EF.counts({ counted: counted(w), change: whole }), true);
  EF.paint(w, true, false, DOC);
  assert.equal(w.getAttribute('aria-label'), '3 lines, diff');
  assert.equal(w.getAttribute('aria-expanded'), 'false');
});

test('a failed cell\'s edit: Failed and the caret are one button, as for a failed edit or write', () => {
  const change = cell();
  const item = call({ state: 'error', result: 'Notebook file does not exist.', change });
  const words = EFAIL.failedWord(item, AGENT);
  assert.equal(words, 'Failed');
  assert.equal(EF.folds({ item, words, declined: null, failed: true, change }), true);
  const { state } = head();
  state.textContent = words;
  EF.paint(state, true, true, DOC);
  assert.ok(caretOf(state));
  assert.equal(state.getAttribute('aria-label'), 'Failed, diff');
  assert.equal(state.classList.contains(EF.COUNT), false, 'Failed keeps its pill');
  const inserted = cell({ edit_mode: 'insert', cell_id: 'cell-0' });
  assert.equal(EF.folds({ item: call({ state: 'error', result: 'Notebook file does not exist.' }), words, failed: true, change: inserted }), true, 'and an insert\'s');
});

test('a failed row folds exactly where its lines stay under the failure\'s words (claude-edit-failure.js)', () => {
  const edit = vm.changeOf('Edit', { file_path: '/w/src/read.js', old_string: 'text.split("\\n")', new_string: 'lines(text)' }, 'claude');
  const write = vm.changeOf('Write', { file_path: '/w/docs/streaming.md', content: '# Streaming\n' }, 'claude');
  const same = { kind: 'edit', path: '/w/src/read.js', added: 0, removed: 0, rows: [{ k: ' ', t: 'let k = 1;' }], more: 0 };
  const cases = [['NotebookEdit', cell()], ['NotebookEdit', cell({ edit_mode: 'insert', cell_id: 'cell-0' })], ['Edit', edit], ['Write', write], ['Edit', same]];
  for (const [name, change] of cases) {
    const item = { kind: 'tool', name, state: 'error', result: 'Something went wrong.', change };
    const bodyBox = el('div', 'tool-body');
    const outBox = el('div', 'tool-out');
    const diffBox = el('div', 'tool-diff');
    bodyBox.append(outBox, diffBox);
    EFAIL.paint({ el: el('div', 'tool'), bodyBox, diffBox, outBox, inBox: el('div', 'tool-in') }, item, AGENT);
    const folds = EF.folds({ item, words: EFAIL.failedWord(item, AGENT), declined: null, failed: true, change });
    assert.equal(folds, !diffBox.hidden, `${name} ${JSON.stringify(change.rows.map((r) => r.k))}: folds as its lines show`);
  }
});

test('no button where the row has nothing to fold or its state is no count', () => {
  assert.equal(vm.changeOf('NotebookEdit', { ...CELL, edit_mode: 'delete' }, 'claude'), null, 'a deleted cell has no lines');
  assert.equal(vm.changeOf('NotebookEdit', { ...CELL, new_source: '' }, 'claude'), null, 'nor an emptied one');
  const blank = el('span', 'tool-state');
  assert.equal(EF.counts({ counted: counted(blank), change: cell() }), false, 'a running cell\'s state, empty, is no count');
  const said = el('span', 'tool-state', 'Deleted');
  assert.equal(EF.counts({ counted: counted(said), change: null }), false);
});
