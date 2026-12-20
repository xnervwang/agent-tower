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
 *   the message box    keeps every control while the card is open, as the Claude Code panel's message box does under
 *                      its question card: nothing folds it to one row and no button is added to it
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CA = require('../../media/codex-ask.js');
const CM = require('../../media/codex-messages.js');
const { el, icon, findIn } = require('./codex-fake-page');
const chatText = require('./page-text');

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
  assert.match(read('media', 'codex-messages.css'), /body\[data-look="codex"\] \.msg\.user \.cx-reply-q \{\n\s+color: var\(--vscode-descriptionForeground, var\(--muted\)\);/);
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
  const page = chatText.script();
  assert.match(page, /const asked = !!head && head\.asking > 0 && LOOK === 'panel';/);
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

test('while the card is open the message box keeps every control, as the Claude Code panel\'s does under its question card', () => {
  const p = dock();
  const before = p.tools.children.slice();
  const part = CA.create({ api: { postMessage() {} }, el, icon, dock: p.d, form: p.form, input: p.input, busy: () => true, later: (fn) => fn });
  const paint = (s) => part.paint(s.items.map((item) => ({ el: el('div', ''), item, ask: CA.askOf(item) ? true : undefined })));
  paint(vm.reduceAll(asked, codex(), 10));
  assert.ok(p.d.classList.contains('cx-ask-open'), 'the card is open');
  assert.equal(findIn(p.tools, /\bcx-ask-more\b/), undefined, 'no Composer options button is added to the tools');
  assert.deepEqual(p.tools.children, before, 'the tools are as they were');
  assert.equal(p.d.classList.contains('cx-ask-full'), false);
  const css = read('media', 'codex-ask.css');
  assert.doesNotMatch(css, /#dock\.cx-ask-open[^{]*(#composer|#tools)/, 'no rule of the open card reaches into the message box');
  assert.doesNotMatch(css, /cx-ask-more|cx-ask-full/);
});
