// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An answered OpenCode question keeps its answer on its row. A window reloaded while the conversation host keeps the
 * conversation, or a second window, draws the page again from the events the conversation gave; one that opens the
 * conversation from OpenCode's record draws it from the replay. Either way the form under "Answered" shows the options
 * the user picked, drawn and filled by the page's own functions (media/chat.js questionForm and restoreAnswer).
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('../../src/ui/view-model');
const A = require('../../media/asks.js');
const { createOpenCode } = require('../../src/opencode');
const { createMapper } = require('../../src/opencode/mapper');
const { fakeStarter } = require('./fake-agent');
const { el: fakeEl } = require('../ui/codex-fake-page');
const chatText = require('../ui/page-text');

const V2 = { major: 2, minor: 4, patch: 1, text: '2.4.1' };
const CWD = '/work/project';
const GROK = 'amazon-bedrock/us.xai.grok-4.7';
const PAGE = chatText.script();

function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a);
  assert.ok(a > 0 && b > a, `the page has ${from.trim()}`);
  return PAGE.slice(a, b);
}
const FORM = slice('  function questionForm(entry, item) {', '\n  /* Several questions on Claude Code');
const RESTORE = slice('  function restoreAnswer(entry, item) {', '\n  /* P.inputText(raw)');

const inputsOf = (node, out = []) => { for (const c of node.children) { if (c.tagName === 'INPUT') out.push(c); inputsOf(c, out); } return out; };
function el(tag, cls, text) {
  const e = fakeEl(tag, cls, text);
  e.appendChild = (k) => { e.append(k); return k; };
  return e;
}

/* The answered question's form as an OpenCode page draws it again for question item `item`: the boxes the user picked
   (choices and tick boxes) and the words in the boxes to type in. */
function drawnAgain(item) {
  const make = new Function('el', 'A', 'AGENT', 'askedWords', 'pageQuestions', `${FORM}\n${RESTORE}\nreturn { questionForm, restoreAnswer };`);
  const pg = make(el, A, 'OpenCode', () => ({}), () => {});
  const entry = { form: el('form', 'q-form'), submit: el('button', 'primary') };
  pg.questionForm(entry, item);
  if (item.answer) pg.restoreAnswer(entry, item);
  const inputs = inputsOf(entry.form);
  return {
    picked: inputs.filter((i) => (i.type === 'radio' || i.type === 'checkbox') && i.checked).map((i) => i.value),
    typed: inputs.filter((i) => i.type === 'text' && i.value).map((i) => i.value),
  };
}

/* The page's state from `events`, as a page drawn from them has it. */
function pageOf(events) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' }, 1);
  let t = 1000;
  for (const ev of events) s = vm.reduce(s, ev, (t += 1000));
  return s;
}
const questions = (s) => s.items.filter((it) => it.kind === 'question');

function setup(t, script) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-answered-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const starter = fakeStarter(script);
  const oc = createOpenCode({
    root,
    findOpenCode: () => ({ path: '/fake/bin/opencode', version: V2 }),
    startAcp: starter.start,
    idleStopMs: 0,
    execFile: (file, args, opts, cb) => cb(new Error('not expected')),
    ownQuietMs: 300,
    ownAfterTextMs: 40,
  });
  t.after(() => oc.dispose());
  return { oc };
}

test('an answer given on the page goes with questionSettled, and the page drawn again from those events shows it picked', async (t) => {
  const { oc } = setup(t, 'v2-question.jsonl');
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  let asked = 0;
  s.on((ev) => {
    events.push(ev);
    if (ev.type !== 'question') return;
    const answer = ++asked === 1 ? { action: 'accept', content: { q0: 'Blue', q1: ['Apple', 'Plum'] } } : { action: 'cancel' };
    setImmediate(() => s.respondQuestion(ev.requestId, answer));
  });
  await s.send('Use the question tool once to ask me two questions together…');
  const settled = events.find((e) => e.type === 'questionSettled');
  assert.deepEqual(settled.answer, { q0: 'Blue', q1: ['Apple', 'Plum'] }, 'the answer the page gave, by field');

  const [answered] = questions(pageOf(events));
  assert.equal(answered.decision, 'answered');
  assert.deepEqual(answered.answer, { q0: 'Blue', q1: ['Apple', 'Plum'] }, "the row keeps it, for a page drawn again from the conversation's events");
  assert.deepEqual(drawnAgain(answered), { picked: ['Blue', 'Apple', 'Plum'], typed: [] }, 'drawn again, the form has the picked options picked');

  events.length = 0;
  await s.send('Use the question tool to ask me whether I want tea or coffee…');
  const cancelled = events.find((e) => e.type === 'questionSettled');
  assert.equal(cancelled.action, 'cancel');
  assert.equal('answer' in cancelled, false, 'a form not accepted gives no answer');
});

/* OpenCode 2.4.1's form for "Tea or coffee?" (mapper.js questionSchema). */
const TEA = {
  type: 'object', required: [],
  properties: {
    q0: { type: 'string', title: 'Beverage', description: 'Tea or coffee?', oneOf: [{ const: 'Tea', title: 'Tea', description: 'Tea' }, { const: 'Coffee', title: 'Coffee', description: 'Coffee' }] },
    q0_custom: { type: 'string', title: 'Beverage (other)', description: 'Type your own answer' },
  },
};

test('a form answered under an earlier conversation host is shown again with its answer when this host takes the turn on', async (t) => {
  const { oc } = setup(t, 'v2-question.jsonl');
  const s = await oc.createSession(CWD, { model: GROK });
  const events = [];
  s.on((ev) => events.push(ev));
  const params = { message: 'Questions', requestedSchema: TEA, toolCallId: 'tooluse_1' };
  s.askAgain({ rpcId: 7, requestId: 'q3', kind: 'question', action: 'accept', content: { q0: 'Tea' } }, params, 7);
  s.askAgain({ rpcId: 8, requestId: 'q4', kind: 'question', action: 'cancel' }, params, 8);
  const settled = events.filter((e) => e.type === 'questionSettled');
  assert.deepEqual(settled, [
    { type: 'questionSettled', requestId: 'q3', action: 'accept', answer: { q0: 'Tea' } },
    { type: 'questionSettled', requestId: 'q4', action: 'cancel' },
  ], 'the answer the earlier host kept goes with the accepted one');
  const [tea] = questions(pageOf([{ type: 'turnStart', turnId: 't1' }, ...events]));
  assert.deepEqual(drawnAgain(tea), { picked: ['Tea'], typed: [] });
});

test("an answer of the user's own words is drawn again in its box; each kind of box takes the answer back", () => {
  const own = pageOf([
    { type: 'turnStart', turnId: 't1' },
    { type: 'question', requestId: 'q1', message: 'Questions', schema: TEA, toolId: 'c1' },
    { type: 'questionSettled', requestId: 'q1', action: 'accept', answer: { q0: '', q0_custom: 'Green tea' } },
  ]);
  assert.deepEqual(drawnAgain(questions(own)[0]), { picked: [], typed: ['Green tea'] });

  /* The answer put back on boxes as questionForm names them. */
  assert.deepEqual(A.answeredInput({ name: 'q1:q0', type: 'radio', value: 'Tea', dataset: {} }, { q0: 'Tea' }, 'q1'), { checked: true });
  assert.deepEqual(A.answeredInput({ name: 'q1:q0', type: 'radio', value: 'Coffee', dataset: {} }, { q0: 'Tea' }, 'q1'), { checked: false });
  assert.deepEqual(A.answeredInput({ name: 'q1:q0_custom', type: 'text', value: '', dataset: {} }, { q0: 'Tea' }, 'q1'), { value: '' });
  assert.deepEqual(A.answeredInput({ name: 'q1:q0', type: 'radio', value: '', dataset: { other: 'q0_custom' } }, { q0_custom: 'Mint' }, 'q1'), { checked: true }, "Claude Code's Other row");
  assert.deepEqual(A.answeredInput({ name: 'q1:ok', type: 'checkbox', value: '', dataset: { bool: '1' } }, { ok: true }, 'q1'), { checked: true });
  assert.deepEqual(A.answeredInput({ name: 'q1:q0', type: 'radio', value: 'Tea', dataset: {} }, undefined, 'q1'), { checked: false }, 'no answer picks nothing');
});

test("a question read back from OpenCode's record shows the answer the record keeps", () => {
  /* The question tool's call as OpenCode 2.4.1 keeps it (its input, and the answers in its metadata) and gives it back
     on session/load: the call, then its end with rawOutput.metadata. */
  const input = { questions: [{ question: 'Tea or coffee?', header: 'Beverage', options: [{ label: 'Tea', description: 'Tea' }, { label: 'Coffee', description: 'Coffee' }] }] };
  const m = createMapper({ now: () => 5000 });
  m.replayStart();
  const events = [
    ...m.update({ sessionUpdate: 'user_message_chunk', messageId: 'u1', content: { type: 'text', text: 'Ask me: tea or coffee?' } }),
    ...m.update({ sessionUpdate: 'tool_call', toolCallId: 'tooluse_1', title: 'question', kind: 'other', status: 'pending', rawInput: input }),
    ...m.update({ sessionUpdate: 'tool_call_update', toolCallId: 'tooluse_1', status: 'completed',
      content: [{ type: 'content', content: { type: 'text', text: 'User has answered your questions: "Tea or coffee?"="Tea". You can now continue with the user\'s answers in mind.' } }],
      rawOutput: { metadata: { answers: [['Tea']], truncated: false } } }),
    ...m.update({ sessionUpdate: 'agent_message_chunk', messageId: 'a1', content: { type: 'text', text: 'Tea it is.' } }),
    ...m.replayEnd(),
  ];
  const [row] = questions(pageOf(events));
  assert.equal(row.decision, 'answered');
  assert.deepEqual(row.answer, { q0: 'Tea' });
  assert.deepEqual(drawnAgain(row), { picked: ['Tea'], typed: [] });
});

test("the handbook's Questions section quotes only words an OpenCode question's card and row show", () => {
  const handbook = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'docs', 'opencode.md'), 'utf8');
  const at = handbook.indexOf('\n## Questions\n');
  assert.ok(at >= 0, 'the OpenCode chapter has a Questions section');
  const part = handbook.slice(at, handbook.indexOf('\n## ', at + 1));
  const mapper = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'opencode', 'mapper.js'), 'utf8');
  for (const [words, source, where] of [['Type your own answer', mapper, 'mapper.js'], ['Add your own answer', mapper, 'mapper.js'],
    ['Esc stops the turn', PAGE, 'the page'], ['Dismissed', PAGE, 'the page']]) {
    assert.ok(part.includes(`\`${words}\``), `the section quotes ${words}`);
    assert.ok(source.includes(`'${words}'`), `${where} writes ${words}`);
  }
  for (const button of ['Submit', 'Cancel']) {
    assert.ok(part.includes(`**${button}**`), `the section names ${button}`);
    assert.ok(PAGE.includes(`'${button}'`), `the page draws ${button}`);
  }
});
