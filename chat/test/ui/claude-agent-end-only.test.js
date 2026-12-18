// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagent's box under an open Agent row on a Claude Code page once the subagent ended (media/chat.js childBox and
 * fillChild, media/claude-running-rows.js endOnly and paintAgent): where it would say nothing but how the subagent
 * ended (Failed, Finished, Stopped), which the row's end says already, it is not drawn, as the Claude Code panel's new
 * look draws an open row of a failed subagent with its prompt and what came back and nothing after them. A box with
 * steps to open, or with the line of the subagent's last step, still shows, and shows again once it has either.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CR = require('../../media/claude-running-rows.js');
const { el, fakeEl } = require('./codex-fake-page');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* The text of chat.js from `from` up to `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `chat.js has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const pageLine = (start) => { const line = PAGE.split('\n').find((l) => l.startsWith(start)); assert.ok(line, `chat.js has ${start.trim()}`); return line; };

/* chat.js's childEnded and childLastShown, and its childBox and fillChild with the words it writes for a subagent's
   state, on a Claude Code page. */
const P = new Function(`${slice('  function childEnded(', '\n  /* For each step of')}\n${slice('  function childLastShown(', '\n  const FOLD_LINES')}\nreturn { childEnded, childLastShown };`)();
const BOX = new Function('el', 'P', 'AGENT', 'TOOL_STATE_WORDS', 'stamp', 'clock',
  `${pageLine('  const CHILD_STATE_WORDS = ')}\n${slice('  function childBox() {', '\n  /* The submitted values as one line')}\nreturn { childBox, fillChild, CHILD_STATE_WORDS };`)(
  el, P, 'Claude Code', {}, (t) => `t${t}`, (t) => `c${t}`);

/* An open Agent row as chat.js makes one, with the subagent's box at its end. */
function row() {
  const doc = { createElement: (t) => fakeEl(t), createElementNS: (ns, t) => fakeEl(t) };
  const log = el('div', 'log');
  const rowEl = el('div', 'tool tl open has-prompt');
  const head = el('div', 'tool-head');
  head.ownerDocument = doc;
  const summary = el('span', 'tool-summary', 'Check the other readers');
  const state = el('span', 'tool-state');
  head.append(el('span', 'tool-name', 'Agent'), summary, state);
  rowEl.append(head);
  log.append(rowEl);
  const entry = { el: rowEl, head, summary, state, childC: BOX.childBox() };
  rowEl.append(entry.childC.box);
  return entry;
}
/* What chat.js fill does for the row of call `item`: shows the box, fills it, then paints the subagent's row. */
function fill(entry, item) {
  entry.childC.box.hidden = false;
  BOX.fillChild(entry.childC, item.child, item.result, true);
  CR.paintAgent(entry, item, {});
}
const agent = (child, over = {}) => ({ kind: 'tool', name: 'Agent', state: 'error', summary: 'Check the other readers',
  result: 'Agent stopped: the subagent ran out of turns', child: { childId: 'toolu_a1', title: 'Check the other readers', since: 1000, ended: 4000, entries: [], dropped: 0, last: '', ...child }, ...over });
const step = { kind: 'tool', id: 'toolu_s1', name: 'Grep', summary: 'readFileSync', state: 'done', result: '2 files' };

test('a failed subagent with no steps and no last line has no box of its own: the row says Failed already', () => {
  const entry = row();
  fill(entry, agent({ status: 'failed' }));
  assert.equal(entry.childC.endState.textContent, 'Failed', 'the box would say only Failed');
  assert.equal(CR.endOnly(entry.childC), true);
  assert.equal(entry.childC.box.hidden, true);
});

test('nor does one that finished or was stopped, nor one whose end has no word', () => {
  for (const status of ['done', 'stopped', 'interrupted']) {
    const entry = row();
    fill(entry, agent({ status }, { state: 'done', result: 'Found two readers.' }));
    assert.equal(entry.childC.box.hidden, true, status);
  }
});

test('a box with steps to open, or with its last step\'s line, still shows', () => {
  const steps = row();
  fill(steps, agent({ status: 'failed', entries: [step] }));
  assert.equal(steps.childC.details.hidden, false, 'Its steps (1)');
  assert.equal(CR.endOnly(steps.childC), false);
  assert.equal(steps.childC.box.hidden, false);
  const last = row();
  fill(last, agent({ status: 'done', last: 'Grep · readFileSync' }, { state: 'done', result: 'Found two readers.' }));
  assert.equal(last.childC.last.hidden, false, 'a last line the result does not say');
  assert.equal(last.childC.box.hidden, false);
});

test('a hidden box shows again once its subagent has a step to open', () => {
  const entry = row();
  fill(entry, agent({ status: 'failed' }));
  assert.equal(entry.childC.box.hidden, true);
  fill(entry, agent({ status: 'failed', entries: [step] }));
  assert.equal(entry.childC.box.hidden, false);
});

test('a box that says more than how the subagent ended, or of one still running, is no box of the end alone', () => {
  const entry = row();
  fill(entry, agent({ status: 'failed' }));
  entry.childC.endState.textContent = 'Failed: the model was not available';
  assert.equal(CR.endOnly(entry.childC), false);
  const running = row();
  fill(running, agent({ status: 'running' }, { state: 'running', result: '' }));
  assert.equal(CR.endOnly(running.childC), false);
  assert.equal(running.childC.box.hidden, false);
  assert.equal(CR.endOnly(null), false);
});

test('the words of an end alone are chat.js\'s own for each end of a subagent', () => {
  for (const [status, words] of Object.entries(BOX.CHILD_STATE_WORDS)) {
    if (status === 'running') continue;
    assert.ok(CR.END_WORDS.has(words), `${status}: ${words}`);
  }
  assert.ok(CR.END_WORDS.has(''), 'and none');
});

test("chat.js fills the box, then paints the row, so the box's last word on whether it shows is the row's", () => {
  const block = PAGE.indexOf('        if (item.child) {\n          if (!entry.childC) { entry.childC = childBox(); entry.el.appendChild(entry.childC.box); }');
  assert.ok(block > 0, "the call's part of fill draws the subagent's box");
  const shown = PAGE.indexOf('          entry.childC.box.hidden = false;', block);
  const filled = PAGE.indexOf('          fillChild(entry.childC, item.child, result, true);', block);
  const painted = PAGE.indexOf('        if (CLR && NEW_LOOK) { CLR.paintBg(entry, item); paintAgentRow(entry, item); }', block);
  assert.ok(shown > block && filled > shown && painted > filled, 'shown, filled, then painted');
  assert.match(PAGE, /entry\.el = el\('div', 'tool tl'\);/, "a call's row is a step of the log from the start");
});

test("the box's line of start and end times is never drawn under a call's row, so it is no part of what the box says", () => {
  const sheet = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  assert.match(sheet, /body \.tool\.tl \.child\.ended > \.child-time \{\n  display: none;\n\}/);
});
