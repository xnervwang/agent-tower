// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rest of how a Codex page answers its model's questions as Codex's own page does:
 *   your answer        the message that answers (its questionReply, src/engines/contract.js) keeps the answers on
 *                      its log item, and Codex's page draws each question's line in a quieter colour over its answer
 *   what answers       while the turn that asked runs, only a message that answers the questions does; one written
 *                      meanwhile leaves the card open; once that turn is over the next message answers them
 *   under the box      no "Waiting for your answer" line on a Codex page once the turn is over
 *   the message box    one row while the card is open: "+", the box, Composer options and the stop or send button;
 *                      Composer options gives the box its other controls back until the card goes
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CA = require('../../media/codex-ask.js');
const CM = require('../../media/codex-messages.js');
const { el, icon, findIn } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const QUESTIONS = [{ id: 'q0', title: 'Which color?', options: ['Red', 'Green'] }];
const asked = [{ type: 'userMessage', text: 'Ask me.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 2 },
  { type: 'other', kind: 'agentMessage', id: 'questions:m1', title: 'Codex asks', status: 'done', text: 'Which color?', detail: { itemId: 'm1', questions: QUESTIONS }, at: 3 }];
const REPLY = { type: 'userMessage', text: 'Which color?\nRed', questionReply: [{ question: 'Which color?', answer: 'Red' }], at: 5 };
const ask = (s) => s.items.find((it) => it.kind === 'other' && it.otherKind === 'agentMessage');

test('the message that answers keeps its answers, and Codex\'s page draws each question\'s line quieter', () => {
  const s = vm.reduceAll([...asked, REPLY], codex(), 10);
  const mine = s.items.filter((it) => it.kind === 'user').pop();
  assert.deepEqual([mine.text, mine.questionReply], ['Which color?\nRed', [{ question: 'Which color?', answer: 'Red' }]]);
  assert.deepEqual(CM.replyParts([{ question: 'Which database?', answer: 'Postgres' }, { question: 'Name the table.', answer: 'users' }]), [
    { text: 'Which database?', question: true }, { text: '\n' }, { text: 'Postgres' }, { text: '\n\n' },
    { text: 'Name the table.', question: true }, { text: '\n' }, { text: 'users' }]);
  assert.equal(CM.replyParts([{ question: 'Which database?', answer: 'Postgres' }]).map((x) => x.text).join(''), 'Which database?\nPostgres', 'the parts read as the message\'s text');
  assert.equal(CM.replyParts(undefined), null);
  const part = CM.create({ el, icon });
  const entry = { el: el('div', 'msg user'), box: el('div', 'box'), body: el('div', 'body'), item: mine };
  entry.el.append(entry.box);
  part.userEntry(entry);
  assert.deepEqual(entry.body.children.map((c) => [c.className, c.textContent]), [['cx-reply-q', 'Which color?'], ['cx-reply-a', '\n'], ['cx-reply-a', 'Red']]);
  assert.match(read('media', 'codex-messages.css'), /body\[data-agent="Codex"\] \.msg\.user \.cx-reply-q \{\n\s+color: var\(--vscode-descriptionForeground, var\(--muted\)\);/);
});

test('while the turn that asked runs only the message that answers marks the questions answered', () => {
  const during = vm.reduceAll([...asked, { type: 'userMessage', text: 'Also check the tests.', at: 4 }], codex(), 10);
  assert.notEqual(ask(during).answered, true, 'a message written meanwhile leaves them open');
  const answered = vm.reduceAll([...asked, { type: 'userMessage', text: 'Also check the tests.', at: 4 }, REPLY], codex(), 10);
  assert.deepEqual([ask(answered).answered, ask(answered).answerText], [true, 'Which color?\nRed']);
  const after = vm.reduceAll([...asked, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }, { type: 'userMessage', text: 'Blue.', at: 7 }], codex(), 10);
  assert.deepEqual([ask(after).answered, ask(after).answerText, vm.head(after).asking], [true, 'Blue.', 0], 'once that turn is over the next message answers them');
});

test('a Codex page says nothing under the box of questions left open once the turn is over', () => {
  const page = read('media', 'chat.js');
  assert.match(page, /const asked = !!head && head\.asking > 0 && AGENT !== 'Codex';/);
});

/* A dock with Work locally and the message box, whose tools end with the send group. */
function dock() {
  const d = el('div', 'dock');
  d.root = true;
  d.insertBefore = (k, ref) => { if (!ref) d.append(k); else ref.before(k); };
  const where = el('div', 'cx-where');
  const form = el('form', 'composer');
  const tools = el('div', '');
  tools.id = 'tools';
  const attach = el('button', 'tool-btn');
  const group = el('span', 'send-group');
  tools.append(attach, group);
  const input = el('textarea');
  form.append(input, tools);
  d.append(where, form);
  return { d, form, tools, group, input };
}

test('while the card is open the message box is one row, and Composer options gives it its other controls back until the card goes', () => {
  const p = dock();
  const state = { busy: true };
  const part = CA.create({ api: { postMessage() {} }, el, icon, dock: p.d, form: p.form, input: p.input, busy: () => state.busy, later: (fn) => fn });
  const paint = (s) => part.paint(s.items.map((item) => ({ el: el('div', ''), item, ask: CA.askOf(item) ? true : undefined })));
  paint(vm.reduceAll(asked, codex(), 10));
  assert.ok(p.d.classList.contains('cx-ask-open'));
  const more = findIn(p.tools, /\bcx-ask-more\b/);
  assert.ok(more, 'Composer options is in the tools');
  assert.deepEqual([more.title, more.getAttribute('aria-label'), more.children[0].className, p.tools.children.indexOf(more), p.tools.children.indexOf(p.group)],
    ['Composer options', 'Composer options', 'codicon codicon-settings', 1, 2]);
  more.click();
  assert.ok(p.d.classList.contains('cx-ask-full'), 'the box has its controls back');
  state.busy = false;
  paint(vm.reduceAll([...asked, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }], codex(), 10));
  assert.deepEqual([p.d.classList.contains('cx-ask-open'), p.d.classList.contains('cx-ask-full')], [false, false], 'once the card goes the box is as it was');
  paint(vm.reduceAll([...asked, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }, { type: 'turnStart', turnId: 't2', at: 7 },
    { type: 'other', kind: 'agentMessage', id: 'questions:m2', title: 'Codex asks', status: 'done', text: 'Which size?', detail: { itemId: 'm2', questions: [{ id: 'q0', title: 'Which size?', options: ['S'] }] }, at: 8 }], codex(), 10));
  state.busy = true;
  paint(vm.reduceAll([...asked, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 6 }, { type: 'turnStart', turnId: 't2', at: 7 },
    { type: 'other', kind: 'agentMessage', id: 'questions:m2', title: 'Codex asks', status: 'done', text: 'Which size?', detail: { itemId: 'm2', questions: [{ id: 'q0', title: 'Which size?', options: ['S'] }] }, at: 8 }], codex(), 10));
  assert.deepEqual([p.d.classList.contains('cx-ask-open'), p.d.classList.contains('cx-ask-full'), p.tools.children.filter((c) => /cx-ask-more/.test(c.className)).length], [true, false, 1],
    'the next card folds the box again, with the one button');
  const css = read('media', 'codex-ask.css');
  for (const rule of ['#composer {\n  display: flex;', '#composer > .input-wrap,', '#tools {\n  display: contents;', '#tools > .cx-ask-more {\n  display: inline-flex;']) {
    assert.ok(css.includes(`body[data-agent="Codex"] #dock.cx-ask-open:not(.cx-ask-full) ${rule}`), rule);
  }
  assert.match(css, /#tools > :not\(#attach\):not\(\.cx-ask-more\):not\(\.send-group\),\n.*#tools > \.send-group > :not\(#stop\):not\(#send\) \{\n\s+display: none !important;/);
});
