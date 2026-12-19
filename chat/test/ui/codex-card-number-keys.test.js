// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Codex page the keys 1 to 9 answer a request only with the focus in its card, as Codex's own page takes them on
 * the card of its question alone, and the card takes the focus as it comes in and from a press on it where it has no
 * control: the cards chat.js draws (media/chat.js numberInCard, keepFocusOnPress), Implement this plan?
 * (media/codex-timeline.js) and the model's questions (media/codex-ask.js). The Claude Code and OpenCode pages keep
 * their own rule (keysAnswer).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const CT = require('../../media/codex-timeline.js');
const CA = require('../../media/codex-ask.js');
const vm = require('../../src/ui/view-model.js');
const { el, icon, findIn, fire, fakeDocument } = require('./codex-fake-page');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

test('numberInCard: a number answers with the focus on the card or in it, out of its text fields and the words that say what it asks, and nowhere else', () => {
  const log = el('div', 'log');
  const card = el('div', 'permission');
  const answer = el('button', 'primary');
  const words = el('input', 'perm-deny');
  const desc = el('div', 'perm-desc');
  const link = el('a', 'file-link');
  desc.append(link);
  const legend = el('legend');
  const inLegend = el('a');
  legend.append(inLegend);
  const qDesc = el('div', 'q-desc');
  const title = el('span', 'q-card-title');
  card.append(desc, legend, qDesc, title, answer, words);
  log.append(card);
  const box = el('textarea');
  for (const [what, at] of [['a link in what it asks', link], ['a link in a question', inLegend], ['a question\'s words', qDesc], ['its title', title], ['its description', desc]]) {
    assert.equal(P.numberInCard(at, card), false, `on ${what}, as Codex's card leaves a key on its question's words`);
  }
  assert.match(P.CARD_WORDS, /\.perm-title, \.perm-what, \.perm-desc, \.perm-path, \.perm-detail, \.q-card-title, legend, \.q-desc, \.q-ask/);
  const words2 = el('div', 'perm-what');
  log.append(words2);
  assert.equal(P.numberInCard(answer, card), true, 'words outside the card do not count');
  assert.equal(P.numberInCard(answer, card), true, 'on one of its answers');
  assert.equal(P.numberInCard(card, card), true, 'on the card itself');
  assert.equal(P.numberInCard(words, card), false, 'in its box for other words, where the key is typed');
  assert.equal(P.numberInCard(log, card), false, 'on the log');
  assert.equal(P.numberInCard(box, card), false, 'in the message box');
  assert.equal(P.numberInCard(null, card), false, 'with nothing focused');
  assert.equal(P.numberInCard(answer, null), false, 'with no card');
});

test("on a Codex page the keydown that answers with a number gives it up unless the focus is in the request's card; other pages' rule is the one it was", () => {
  const guard = "if (AGENT === 'Codex' && /^[1-9]$/.test(e.key) && (!P.numberInCard(document.activeElement, (openPermission() || dockedAsk() || {}).el) || (!openPermission() && !!dockedAsk() && cxCovered(dockedAsk().el)))) return;";
  const at = PAGE.indexOf(guard);
  assert.ok(at > 0, 'the guard is there');
  const block = PAGE.indexOf("    if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && (CS && CS.numberAnswers(document.activeElement, !!menu) !== null ? CS.numberAnswers(document.activeElement, !!menu) : P.keysAnswer(document.activeElement, input, performance.now() - typedAt, !!menu))) {\n      const entry = openPermission();", at);
  assert.ok(block > at, 'right before the block that answers, which is as it was');
  assert.equal(PAGE.slice(at + guard.length, block).replace(/\/\*[\s\S]*?\*\//g, '').trim(), '', 'nothing between them');
});

test('on a Codex page a press on a waiting card where it has no control keeps the focus in the card: where it was when that is in the card, else on the card itself', () => {
  const start = PAGE.indexOf('  function keepFocusOnPress(entry) {');
  const body = PAGE.slice(start, PAGE.indexOf('\n  }\n', start));
  assert.match(body, /if \(e\.button !== 0 \|\| !entry\.item \|\| entry\.item\.decision \|\| entry\.sent \|\| !P\.pressKeepsFocus\(e\.target, card\)\) return;\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(AGENT === 'Codex' && !card\.contains\(document\.activeElement\)\) return;\n\s*from = document\.activeElement;\n\s*kept = card\.tabIndex;/,
    'from outside the card the press is left to the browser, which focuses the card; from inside, the focus goes back');
  assert.match(body, /const was = from;\n\s*from = null;\n\s*if \(kept !== null\) \{ card\.tabIndex = kept; kept = null; \}/, 'and the card gets back the tabindex it had');
  assert.match(PAGE, /entry\.el = el\('div', 'permission'\);\n(?:\s*\/\*.*\*\/\n)?\s*entry\.el\.tabIndex = -1;\n\s*keepFocusOnPress\(entry\);/, 'chat.js makes it with -1, as for the other pages');
});

test("a Codex request's card is in the Tab order, as the card of Codex's own question", () => {
  const entry = { el: el('div', 'permission'), decide: [el('button', 'primary')] };
  const item = { kind: 'permission', requestId: 'r1', request: { kind: 'command', command: 'ls', choices: [] } };
  const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0 });
  try { pg.paintRequest(entry, item); } catch (_) { /* the stand-in has less than the card paintPermission draws on */ }
  assert.equal(entry.el.tabIndex, 0);
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-timeline.js'), 'utf8');
  assert.match(SRC, /if \(\(item\.kind === 'permission' \|\| entry\.approvalCard\) && entry\.decide\) entry\.el\.tabIndex = 0;\n\s*if \(\(item\.kind === 'permission' \|\| entry\.approvalCard\) && entry\.decide\) paintPermission\(entry, item\);/,
    'an approval\'s card too');
});

test("a Codex question's card takes the focus from a press on it, as the card of Codex's own question does", () => {
  const entry = { el: el('div', 'question'), cancel: el('button', 'q-cancel'), actions: el('div', 'perm-actions') };
  entry.el.tabIndex = 0;
  const item = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'question', requestId: 'q1', schema: { type: 'object', properties: { a: { type: 'string', title: 'A' } } }, message: 'Q', at: 2 }],
    vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 10).items.find((it) => it.kind === 'question');
  const pg = CT.create({ el, icon, entries: () => [entry], head: () => null, now: () => 0 });
  pg.paintRequest(entry, item);
  assert.deepEqual([entry.cxAsk, entry.el.tabIndex], [true, 0], 'in the Tab order, as the card of Codex\'s question');
});

/* Implement this plan? on a stand-in document that keeps its keydown listeners, with the focus at `focused()`. */
function implement() {
  const box = el('div', 'implement-ask');
  const yesOld = el('button', 'implement-yes');
  const noOld = el('button', 'implement-no');
  const counts = { yes: 0, no: 0 };
  yesOld.addEventListener('click', () => { counts.yes += 1; });
  noOld.addEventListener('click', () => { counts.no += 1; });
  box.append(el('div', 'implement-q'), yesOld, noOld);
  const doc = fakeDocument({ implementAsk: box, planToggle: el('button'), input: el('textarea'), composer: el('form') });
  doc.body.append(box);
  const keys = [];
  doc.addEventListener = (type, fn) => { if (type === 'keydown') keys.push(fn); };
  doc.activeElement = doc.body;
  const saved = global.document;
  global.document = doc;
  let pg = null;
  try { pg = CT.create({ el, icon, entries: () => [], head: () => null, now: () => 0 }); } finally { global.document = saved; }
  const wrap = findIn(box, /\bcx-impl\b/);
  const press = (key, target) => {
    const ev = { type: 'keydown', key, target, prevented: false, defaultPrevented: false, preventDefault() { this.prevented = true; this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of keys) fn(ev);
    return ev;
  };
  return { box, wrap, counts, doc, pg, press, yes: findIn(box, /\bcx-impl-yes\b/), words: findIn(box, /\bcx-impl-words\b/) };
}

test('Implement this plan? answers 1 and 2 with the focus in its card, out of its box for words, and not with the focus elsewhere', () => {
  const m = implement();
  assert.equal(m.wrap.tabIndex, 0, 'the card takes the focus, and is in the Tab order');
  let focused = 0;
  m.words.focus = () => { focused += 1; };
  /* Out of the card: the log, the page, the message box. */
  for (const out of [el('div', 'log'), m.doc.body, el('textarea')]) {
    assert.equal(m.press('1', out).prevented, false);
    assert.equal(m.press('2', out).prevented, false);
  }
  assert.deepEqual([m.counts.yes, focused], [0, 0], 'nothing answered');
  /* In the card: on the card itself, on its first answer. */
  assert.equal(m.press('1', m.wrap).prevented, true);
  assert.equal(m.counts.yes, 1, '1 on the card picks Yes, implement this plan');
  assert.equal(m.press('2', m.yes).prevented, true);
  assert.equal(focused, 1, '2 goes to the box for what to do instead');
  /* In the box the key is typed; on the question it is not the card's. */
  assert.equal(m.press('1', m.words).prevented, false);
  assert.equal(m.press('1', findIn(m.box, /\bcx-impl-q\b/)).prevented, false);
  assert.equal(m.counts.yes, 1);
  /* Hidden, the card takes no key. */
  m.box.hidden = true;
  assert.equal(m.press('1', m.wrap).prevented, false);
});

test('Implement this plan? takes the focus on its card as it comes in, and Enter on the card picks its first answer', () => {
  const m = implement();
  assert.equal(typeof m.pg.focusImplement, 'function');
  m.wrap.focus = () => { m.doc.activeElement = m.wrap; };
  const saved = global.document;
  global.document = m.doc;
  try {
    m.box.hidden = true;
    assert.equal(m.pg.focusImplement(), false, 'not while it is hidden');
    assert.equal(m.doc.activeElement, m.doc.body);
    m.box.hidden = false;
    assert.equal(m.pg.focusImplement(), true);
    assert.equal(m.doc.activeElement, m.wrap, 'on the card itself, as Codex puts it on the card of its question');
  } finally { global.document = saved; }
  const enter = fire(m.wrap, 'keydown', { key: 'Enter' });
  assert.deepEqual([enter.prevented, m.counts.yes], [true, 1]);
  fire(m.yes, 'keydown', { key: 'Enter' });
  assert.equal(m.counts.yes, 1, 'Enter on the answer itself is the answer\'s own');
  assert.match(PAGE, /const coming = !!id && \(implementBox\.hidden \|\| implementBox\.dataset\.plan !== id\);/);
  assert.match(PAGE, /if \(coming && CT && typeof CT\.focusImplement === 'function' && document\.hasFocus\(\)\n\s*&& window\.CodexChrome\.askTakesFocus\(document\.activeElement, input, refocusedAt > typedAt\)\) CT\.focusImplement\(\);/,
    'chat.js gives it the focus as the question comes in, as another question of Codex\'s takes it');
});

/* The model's questions over a dock, as codex-ask.test.js draws them, on a stand-in document that has the focus
   (`focused`) on `at` ('input' for the message box); `focusedOn` lists what the part put the focus on. */
function asking(at, focused = true) {
  const focusedOn = [];
  const doc = { activeElement: null, hasFocus: () => focused };
  const mk = (tag, cls, text) => { const e = el(tag, cls, text); e.focus = () => { focusedOn.push(e); doc.activeElement = e; }; return e; };
  const dock = el('div', 'dock');
  dock.root = true;
  dock.insertBefore = (k, ref) => { if (!ref) dock.append(k); else ref.before(k); };
  const form = el('form', 'composer');
  const input = el('textarea');
  dock.append(el('div', 'cx-where'), form);
  doc.activeElement = at === 'input' ? input : at;
  const part = CA.create({ api: { postMessage() {} }, el: mk, icon, dock, form, input, busy: () => true, later: (fn) => fn });
  const events = [{ type: 'userMessage', text: 'Ask me.', at: 1 }, { type: 'turnStart', turnId: 't1', at: 2 },
    { type: 'other', kind: 'agentMessage', id: 'questions:m1', title: 'Codex asks', status: 'done', text: 'Which color?',
      detail: { itemId: 'm1', questions: [{ id: 'q0', title: 'Which color?', options: ['Red', 'Green'] }] }, at: 3 }];
  const items = vm.reduceAll(events, vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'codex' }), 10).items;
  const entries = items.map((item) => ({ el: el('div', 'question q-async'), ask: CA.askOf(item) ? true : undefined, item }));
  const paint = () => {
    const saved = global.document;
    global.document = doc;
    try { part.paint(entries); } finally { global.document = saved; }
  };
  paint();
  return { card: findIn(dock, /\bcx-ask-card\b/), doc, focusedOn, paint };
}

test("the model's questions take the focus on their card as it first comes in, not from a field being typed in, and keep it from a press on the card", () => {
  const log = el('div', 'log');
  const a = asking(log);
  assert.ok(a.card, 'the card is drawn');
  assert.equal(a.card.tabIndex, 0, 'a press on it where it has no control leaves the focus on it, and it is in the Tab order');
  assert.deepEqual(a.focusedOn, [a.card], 'on the card itself, as Codex puts it on the card of its question');
  a.doc.activeElement = log;
  a.paint();
  assert.deepEqual(a.focusedOn, [a.card], 'once for its questions');
  assert.deepEqual(asking('input').focusedOn, [], 'the message box being typed in keeps it');
  assert.deepEqual(asking(log, false).focusedOn, [], 'nor while the page has not the focus');
  /* Its numbers are the card's own keys, heard on the card alone. */
  assert.equal(fire(a.card, 'keydown', { key: '2', target: findIn(a.card, /\bcx-ask-title\b/) }).prevented, false, 'on its question\'s words a number is not its');
  assert.equal(fire(a.card, 'keydown', { key: '2' }).prevented, true, '2 picks the second answer on the card');
  const SRC = fs.readFileSync(path.join(ROOT, 'media', 'codex-ask.js'), 'utf8');
  assert.doesNotMatch(SRC, /(?:document|window)\.addEventListener\('keydown'/, 'no key of the page reaches it from outside the card');
});
