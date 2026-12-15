// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model's questions in a reply on a Codex page, as Codex's own page answers them (media/codex-ask.js): a card over
 * the message box while the turn that asked runs, Send disabled until something is picked or typed, an option that
 * answers on its own, Skip and the ×, several questions one at a time, and the answers sent to the conversation at
 * once (codexAnswerQuestions), never as a message that would wait in the queue; in the log the questions read as the
 * reply's words, with Answer question while the turn that asked runs and the card is put away. The host's side
 * (src/host/codex-ask.js) hands the answers to the conversation's answerQuestions and says when it could not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('../../src/ui/view-model.js');
const CA = require('../../media/codex-ask.js');
const host = require('../../src/host/codex-ask.js');
const { el, icon, findIn, findAll, fire } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const codex = () => vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' });
const ONE = [{ id: 'q0', title: 'Which color?', options: ['Red', 'Green', 'Blue'] }];
const TWO = [{ id: 'q0', title: 'Which database?', options: ['Postgres', 'SQLite'] }, { id: 'q1', title: 'Name the table.', options: [] }];
const asked = (questions, itemId = 'm1', turnId = 't1') => [{ type: 'userMessage', text: 'Ask me.', at: 1 }, { type: 'turnStart', turnId, at: 2 },
  { type: 'other', kind: 'agentMessage', id: `questions:${itemId}`, title: 'Codex asks', status: 'done', text: questions.map((q) => q.title).join('\n\n'),
    detail: { itemId, questions }, at: 3 }];

/* The page part over a dock that holds Work locally and the message box, and the entries chat.js gives it: each
   question row an entry with `ask` set, as chat.js's createAsk marks it. */
function page({ busy = true } = {}) {
  const dock = el('div', 'dock');
  dock.root = true;
  dock.insertBefore = (k, ref) => { if (!ref) dock.append(k); else ref.before(k); };
  const where = el('div', 'cx-where');
  const form = el('form', 'composer');
  dock.append(where, form);
  const posted = [];
  const timers = [];
  const state = { busy };
  const part = CA.create({ api: { postMessage: (m) => posted.push(m) }, el, icon, dock, form, input: el('textarea'), busy: () => state.busy,
    later: (fn) => { timers.push(fn); return timers.length; } });
  const entries = new Map();
  const paint = (s) => {
    const list = s.items.map((item) => {
      if (!entries.has(item.id)) entries.set(item.id, { el: el('div', item.kind === 'other' ? 'question q-async' : 'msg'), ask: CA.askOf(item) ? true : undefined });
      const e = entries.get(item.id);
      e.item = item;
      return e;
    });
    part.paint(list);
    return list;
  };
  const flush = () => { while (timers.length) timers.shift()(); };
  return { dock, where, form, posted, part, paint, flush, state, card: () => findIn(dock, /\bcx-ask-card\b/) };
}

test('a question asked while the turn runs waits in a card over the message box, Send disabled until something is picked', () => {
  const p = page();
  const s = vm.reduceAll(asked(ONE), codex(), 10);
  const list = p.paint(s);
  const card = p.card();
  assert.ok(card, 'the card is drawn');
  assert.equal(p.dock.children.indexOf(card), p.dock.children.indexOf(p.where) - 1, 'over the message box, above Work locally, which gives way to it');
  assert.ok(p.dock.classList.contains('cx-ask-open'));
  assert.match(findIn(card, /\bcx-ask-label\b/).textContent, /Question/);
  assert.equal(findIn(card, /\bcx-ask-title\b/).textContent, 'Which color?');
  assert.deepEqual(findAll(card, /\bcx-ask-opt\b/).map((r) => r.textContent), ['1Red', '2Green', '3Blue']);
  assert.equal(findIn(card, /\bcx-ask-own\b/).placeholder, 'Or write your own response');
  const send = findIn(card, /\bcx-ask-send\b/);
  assert.equal(send.textContent, 'Send');
  assert.equal(send.disabled, true, 'Send is disabled with nothing picked or typed');
  assert.equal(findIn(card, /\bcx-ask-pages\b/).hidden, true, 'one question has no pages');
  const row = list.find((e) => e.ask);
  assert.equal(findIn(row.el, /\bcx-ask-text\b/).textContent, 'Which color?', 'the log reads the question as the reply\'s words');
  assert.equal(findIn(row.el, /\bcx-ask-answer\b/).hidden, true, 'no Answer question while the card shows it');
});

test('an option picked answers at once: the answers go to the conversation, not as a message for the queue', () => {
  const p = page();
  p.paint(vm.reduceAll(asked(ONE), codex(), 10));
  findAll(p.card(), /\bcx-ask-opt\b/)[0].click();
  assert.ok(findAll(p.card(), /\bcx-ask-opt\b/)[0].classList.contains('picked'));
  assert.equal(p.posted.length, 0, 'it goes a moment after the pick');
  p.flush();
  assert.deepEqual(p.posted, [{ type: 'codexAnswerQuestions', itemId: 'm1', answers: [{ index: 0, question: 'Which color?', answer: 'Red' }] }]);
  assert.equal(p.posted.some((m) => m.type === 'send'), false, 'never the page\'s message, which waits in the queue while the turn runs');
  assert.equal(findIn(p.card(), /\bcx-ask-send\b/).disabled, true, 'nothing goes twice while the answers are on their way');
  /* The answer comes back as the user's message: the questions read answered and the card goes. */
  const s = vm.reduceAll([...asked(ONE), { type: 'userMessage', text: 'Which color?\nRed', questionReply: [{ question: 'Which color?', answer: 'Red' }], at: 11 }], codex(), 12);
  const list = p.paint(s);
  assert.equal(p.card(), undefined);
  assert.equal(p.dock.classList.contains('cx-ask-open'), false);
  assert.equal(findIn(list.find((e) => e.ask).el, /\bcx-ask-answer\b/).hidden, true, 'answered, the question offers no Answer question');
});

test('words of one\'s own enable Send, and Enter sends them', () => {
  const p = page();
  p.paint(vm.reduceAll(asked(ONE), codex(), 10));
  const own = findIn(p.card(), /\bcx-ask-own\b/);
  own.value = '  Purple ';
  fire(own, 'input');
  assert.equal(findIn(p.card(), /\bcx-ask-send\b/).disabled, false);
  const ev = fire(own, 'keydown', { key: 'Enter' });
  assert.equal(ev.prevented, true, 'Enter does not reach the message box\'s form');
  assert.deepEqual(p.posted, [{ type: 'codexAnswerQuestions', itemId: 'm1', answers: [{ index: 0, question: 'Which color?', answer: 'Purple' }] }]);
});

test('several questions go one at a time, Next before the last, and Skip on the last sends the answers before it', () => {
  const p = page();
  p.paint(vm.reduceAll(asked(TWO), codex(), 10));
  const card = p.card();
  assert.equal(findIn(card, /\bcx-ask-of\b/).textContent, '1 of 2');
  assert.equal(findIn(card, /\bcx-ask-pages\b/).hidden, false);
  assert.equal(findIn(card, /\bcx-ask-send\b/).textContent, 'Next');
  fire(card, 'keydown', { key: '2' });
  p.flush();
  assert.equal(findIn(card, /\bcx-ask-of\b/).textContent, '2 of 2', 'a pick goes on to the next question');
  assert.equal(findIn(card, /\bcx-ask-title\b/).textContent, 'Name the table.');
  assert.equal(findIn(card, /\bcx-ask-options\b/).hidden, true);
  assert.equal(findIn(card, /\bcx-ask-own\b/).placeholder, 'Reply…', 'a question with no options asks for a reply');
  assert.equal(findIn(card, /\bcx-ask-send\b/).textContent, 'Send');
  assert.equal(p.posted.length, 0);
  findIn(card, /\bcx-ask-skip\b/).click();
  assert.deepEqual(p.posted, [{ type: 'codexAnswerQuestions', itemId: 'm1', answers: [{ index: 0, question: 'Which database?', answer: 'SQLite' }] }]);
});

test('Skip with no answer puts the card away, and Answer question in the log opens it again', () => {
  const p = page();
  const s = vm.reduceAll(asked(ONE), codex(), 10);
  const list = p.paint(s);
  findIn(p.card(), /\bcx-ask-x\b/).click();
  assert.equal(p.card(), undefined);
  assert.equal(p.posted.length, 0, 'nothing is sent');
  const btn = findIn(list.find((e) => e.ask).el, /\bcx-ask-answer\b/);
  assert.equal(btn.hidden, false);
  assert.equal(btn.textContent, 'Answer question');
  btn.click();
  assert.ok(p.card(), 'the card again');
  assert.equal(btn.hidden, true);
});

test('once the turn that asked is over the card goes, and Answer question with it, unless something was picked or typed', () => {
  const p = page();
  const s = vm.reduceAll(asked(ONE), codex(), 10);
  p.paint(s);
  p.state.busy = false;
  const list = p.paint(s);
  assert.equal(p.card(), undefined, 'nothing picked or typed: the card goes with the turn');
  assert.equal(findIn(list.find((e) => e.ask).el, /\bcx-ask-answer\b/).hidden, true, 'and there is no Answer question: the next message answers them');

  const q = page();
  q.paint(s);
  const own = findIn(q.card(), /\bcx-ask-own\b/);
  own.value = 'Teal';
  fire(own, 'input');
  q.state.busy = false;
  q.paint(s);
  assert.ok(q.card(), 'words typed while the turn ran keep the card once it is over');
  findIn(q.card(), /\bcx-ask-send\b/).click();
  assert.deepEqual(q.posted.map((m) => [m.type, m.answers[0].answer]), [['codexAnswerQuestions', 'Teal']], 'and Send still sends them');
});

test('a failure to send is said in the card, and the answers can go again', () => {
  const p = page();
  p.paint(vm.reduceAll(asked(ONE), codex(), 10));
  findAll(p.card(), /\bcx-ask-opt\b/)[1].click();
  p.flush();
  assert.equal(p.part.onMessage({ type: 'codexAnswerFailed', itemId: 'm1' }), true);
  assert.equal(findIn(p.card(), /\bcx-ask-note\b/).hidden, false);
  assert.equal(findIn(p.card(), /\bcx-ask-note\b/).textContent, 'Couldn’t send response');
  findIn(p.card(), /\bcx-ask-send\b/).click();
  assert.equal(p.posted.length, 2);
});

test('a row without the message it belongs to, or another page\'s question, is not one of these', () => {
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'other', kind: 'agentMessage', id: 'x', title: 'Asks', status: 'done', text: 'Which?', detail: { questions: ONE }, at: 2 }], codex(), 5);
  assert.equal(CA.askOf(s.items.find((i) => i.kind === 'other')), null);
  assert.equal(CA.openAsk(s.items, true), null);
  assert.deepEqual(CA.buttons({ answer: ' ', last: true, sending: false }).send, { label: 'Send', disabled: true });
  assert.deepEqual(CA.buttons({ answer: 'x', last: false, sending: false }).send, { label: 'Next', disabled: false });
});

test('the host hands the answers to the conversation, and tells the page when it could not', async () => {
  const calls = [];
  const posted = [];
  const part = { onMessage: (m) => { calls.push(['inner', m.type]); return true; } };
  host.answerPage(part, { conversation: { answerQuestions: async (id, answers) => { calls.push([id, answers]); return id === 'm1'; } }, post: (m) => posted.push(m) });
  assert.equal(part.onMessage({ type: 'codexAnswerQuestions', itemId: 'm1', answers: [{ index: 0, question: 'Which color?', answer: 'Red' }, { index: 'x', answer: 'no' }] }), true);
  part.onMessage({ type: 'codexAnswerQuestions', itemId: 'm2', answers: [{ index: 0, question: 'Q', answer: 'A' }] });
  part.onMessage({ type: 'codexSkills', seq: 1 });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(calls, [['inner', 'codexSkills'], ['m1', [{ index: 0, question: 'Which color?', answer: 'Red' }]], ['m2', [{ index: 0, question: 'Q', answer: 'A' }]]]);
  assert.deepEqual(posted, [{ type: 'codexAnswerFailed', itemId: 'm2' }], 'the conversation took the first and not the second');
  const bare = { onMessage: () => false };
  const told = [];
  host.answerPage(bare, { conversation: {}, post: (m) => told.push(m) });
  bare.onMessage({ type: 'codexAnswerQuestions', itemId: 'm3', answers: [] });
  assert.deepEqual(told, [{ type: 'codexAnswerFailed', itemId: 'm3' }], 'a conversation that cannot answer them is said to have failed');
});

test('the Codex page loads the card before its message box part, which creates and paints it', () => {
  const panel = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  const at = (s) => panel.indexOf(s);
  assert.ok(at("media('codex-ask.js')") > 0 && at("media('codex-ask.js')") < at("media('codex-composer.js')"));
  assert.ok(at("media('codex-ask.css')") > 0);
  const composer = fs.readFileSync(path.join(ROOT, 'media', 'codex-composer.js'), 'utf8');
  assert.match(composer, /self\.CodexAsk\.create\(deps\)/);
  assert.match(composer, /askPart\.paint\(entries\)/);
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /codex-ask'\)\.answerPage\(cxComposer/);
});
