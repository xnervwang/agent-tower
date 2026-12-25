// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* send() of lib/t1-menu.js against a model of a chat page: it types the words into the box again only when the box
   lost them before an Enter took them, never for a message the page took and has not drawn yet, however long its host
   takes, nor for one whose words the box kept until its panel took it and then let go before the log drew it; one the
   host gives back to the box is sent again, and one the page keeps until it has heard from the host
   (media/early-send.js) goes once. The page functions send() runs in the page (watchEnters, entersSince) run here in a
   context of their own, with the model's window and document, as Playwright runs them. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const { kit, readMenu, watchEnters, entersSince, ENTERS } = require(path.join(__dirname, 'lib', 't1-menu.js'));

const WORDS = 'Reply with the single word ONCE.';
const POLL_MS = 1000;

/*
 * A chat page as send() meets it. `sent` are the messages the page gave its host, each with the poll it went at;
 * the log draws one `drawAfter` polls after it went (Infinity: never). `backAt`: the host gives the first one back to
 * the box that many polls after it went. `lost`: the box is emptied just before the first Enter reaches the page.
 * `keepUntil`: the page keeps an Enter until that poll and then does it again, as a page that has not heard from its
 * host does, dropping it when the box no longer holds the words it held; `resetAt`: the box is emptied at that poll.
 * `lateDone`: the page is done with a key (its timers run) only two polls later. `takenAfter`: as media/chat.js does,
 * the box keeps the words of the message it sent until its panel says it took it (the window message 'sendTaken'),
 * that many polls after it went, and an Enter while it waits sends nothing more.
 */
function pageModel({ drawAfter = 0, backAt = 0, lost = false, keepUntil = 0, resetAt = 0, lateDone = false, takenAfter = 0 } = {}) {
  const box = { id: 'input', value: '' };
  const listeners = [];
  const timers = [];
  const window = {
    addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture: capture === true }),
    removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
  };
  const document = { getElementById: (id) => (id === 'input' ? box : null) };
  const ctx = vm.createContext({ window, document, setTimeout: (fn) => { timers.push(fn); return timers.length; } });
  const m = { box, sent: [], fills: 0, presses: 0, polls: 0 };
  const done = () => { while (timers.length) timers.shift()(); };
  let doneAt = 0, gaveBack = false;
  /* The message sent that its panel has not taken yet (takenAfter). */
  let waits = null;
  /* The page's own Enter: the words go to the host and the box is emptied, or kept until the panel takes them; an empty
     box sends nothing. */
  const own = () => {
    if (!box.value.trim()) return;
    if (takenAfter) {
      if (waits) return;
      waits = { text: box.value, at: m.polls, back: false };
      m.sent.push(waits);
      return;
    }
    m.sent.push({ text: box.value, at: m.polls, back: false });
    box.value = '';
  };
  /* The panel takes the message that waits: the box lets go of its words, and the page hears 'sendTaken'. */
  const taken = () => {
    const w = waits;
    waits = null;
    if (box.value.startsWith(w.text)) box.value = box.value.slice(w.text.length);
    for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ type: 'message', data: { type: 'sendTaken', id: 's1' } });
  };
  const key = () => {
    let stopped = false;
    const e = { type: 'keydown', key: 'Enter', target: box, preventDefault() {}, stopImmediatePropagation() { stopped = true; } };
    for (const l of listeners.filter((x) => x.type === 'keydown' && x.capture)) { if (stopped) break; l.fn(e); }
    if (!stopped) own();
    if (lateDone) doneAt = m.polls + 2; else done();
  };
  /* What a page that has not heard from its host keeps: the words the box held at the first Enter. */
  let kept = null;
  const keeper = (e) => {
    if (!keepUntil || e.target !== box) return;
    e.stopImmediatePropagation();
    if (kept === null) kept = box.value;
  };
  if (keepUntil) window.addEventListener('keydown', keeper, true);
  m.f = {
    fill: async (sel, v) => { assert.strictEqual(sel, '#input'); m.fills += 1; box.value = v; },
    press: async (sel, k) => {
      assert.strictEqual(sel, '#input');
      assert.strictEqual(k, 'Enter');
      m.presses += 1;
      if (lost && m.presses === 1) box.value = '';
      key();
    },
    evaluate: async (fn, arg) => {
      if (fn !== readMenu) return vm.runInContext(`(${fn.toString()})`, ctx)(arg);
      m.polls += 1;
      if (m.polls >= doneAt) done();
      if (waits && m.polls - waits.at >= takenAfter) taken();
      if (resetAt && m.polls === resetAt) box.value = '';
      if (keepUntil && m.polls === keepUntil) {
        window.removeEventListener('keydown', keeper, true);
        const was = kept;
        keepUntil = 0;
        if (was !== null && box.value === was) key();
      }
      const first = m.sent[0];
      if (backAt && !gaveBack && first && m.polls - first.at >= backAt) { gaveBack = true; first.back = true; box.value = first.text; }
      const drawn = m.sent.filter((s) => !s.back && m.polls - s.at >= drawAfter).map((s) => s.text);
      return { input: box.value, log: drawn.join(' '), status: 'idle' };
    },
  };
  return m;
}

/* An until() of run.js on a clock of its own, which moves on `every` ms after each try, as Date.now() tells it. */
function clocked(t) {
  let now = 1000000;
  t.mock.method(Date, 'now', () => now);
  return async (fn, ms, every = 250) => {
    const end = now + ms;
    for (;;) {
      const v = await fn();
      if (v || now > end) return v;
      now += every;
    }
  };
}

const noLog = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'send-once-')), 'stand-in.jsonl');
const kitOn = (t) => kit({ page: {}, call: async () => null, until: clocked(t) });
const texts = (m) => m.sent.filter((s) => !s.back).map((s) => s.text);

test('a message the page took goes once while its host takes longer than send() used to wait to draw it', async (t) => {
  const m = pageModel({ drawAfter: 6 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1, 'the words are typed once');
});

test('one the page took and never draws is not typed again either: send() gives false, the page having sent it once', async (t) => {
  const m = pageModel({ drawAfter: Infinity });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS, 20 * POLL_MS), false);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1);
});

test('one the box keeps until its panel takes it, the box empty before the log draws it, is not typed again', async (t) => {
  const m = pageModel({ takenAfter: 2, drawAfter: 4 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS], 'the page sent it once');
  assert.strictEqual(m.fills, 1, 'the words are typed once');
  assert.ok(m.presses >= 2, 'Enter is pressed again while the box keeps the words, and sends nothing');
});

test('one the box keeps and then lost before Enter is typed again and goes once', async (t) => {
  const m = pageModel({ takenAfter: 2, drawAfter: 4, lost: true });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 2);
});

test('words the box lost before Enter are typed again, and go once', async (t) => {
  const m = pageModel({ lost: true });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 2, 'typed again once the box was found empty with nothing taken');
});

test('one the host gives back to the box is sent again', async (t) => {
  const m = pageModel({ drawAfter: 1, backAt: 1 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(m.sent.map((s) => [s.text, s.back]), [[WORDS, true], [WORDS, false]], 'the page sent it again after the host gave it back');
  assert.strictEqual(m.fills, 1, 'from the box as it was given back, not typed again');
});

test('an Enter the page keeps until it has heard from its host goes once, when the page does it again', async (t) => {
  const m = pageModel({ keepUntil: 3 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1);
  assert.ok(m.presses >= 2, 'Enter is pressed again while the box holds the words');
});

test('one the page kept and then dropped, the box emptied meanwhile, is typed again and goes once', async (t) => {
  const m = pageModel({ keepUntil: 3, resetAt: 2 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 2);
});

test('an Enter the page is not done with yet counts as taken: the empty box is not typed into', async (t) => {
  const m = pageModel({ drawAfter: 4, lateDone: true });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1);
});

test("watchEnters notes each Enter in the box once, however often it is called, and entersSince counts the given words' only", () => {
  const box = { value: '' };
  const listeners = [];
  const timers = [];
  const window = { addEventListener: (type, fn) => listeners.push({ type, fn }) };
  const ctx = vm.createContext({ window, document: { getElementById: (id) => (id === 'input' ? box : null) }, setTimeout: (fn) => timers.push(fn) });
  const inPage = (fn, arg) => vm.runInContext(`(${fn.toString()})`, ctx)(arg);
  const enter = (words, takes) => {
    box.value = words;
    for (const l of listeners.filter((x) => x.type === 'keydown')) l.fn({ key: 'Enter', target: box });
    if (takes) box.value = '';
  };
  /* The panel took the message the page sent: the page hears 'sendTaken', and the box lets go of the words. */
  const taken = () => {
    box.value = '';
    for (const l of listeners.filter((x) => x.type === 'message')) l.fn({ data: { type: 'sendTaken', id: 's1' } });
  };
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  assert.deepStrictEqual(listeners.map((l) => l.type), ['keydown', 'message'], 'one listener for the keys, one for the panel\'s answers');
  enter('other words', true);
  enter(WORDS, false);
  const pending = inPage(entersSince, { key: ENTERS, from: 0, words: WORDS });
  assert.deepStrictEqual([pending.taken, pending.pending], [0, 1], 'not done with yet until its timer has run');
  while (timers.length) timers.shift()();
  enter(WORDS, true);
  while (timers.length) timers.shift()();
  const since = inPage(entersSince, { key: ENTERS, from: 0, words: WORDS });
  assert.deepStrictEqual([since.taken, since.pending], [1, 0], 'the one kept in the box is not taken, the one emptied from it is');
  const later = inPage(entersSince, { key: ENTERS, from: 3, words: WORDS });
  assert.deepStrictEqual([later.taken, later.pending], [0, 0], 'none after the first three');
  assert.strictEqual(inPage(watchEnters, ENTERS), 3);
  /* One whose words the box keeps until the panel takes the message is taken once the page hears the panel took it;
     one that found the box empty is not. */
  enter('', false);
  while (timers.length) timers.shift()();
  enter(WORDS, false);
  while (timers.length) timers.shift()();
  const kept = inPage(entersSince, { key: ENTERS, from: 3, words: WORDS });
  assert.deepStrictEqual([kept.taken, kept.pending], [0, 0], 'kept in the box, it is not taken yet');
  taken();
  const went = inPage(entersSince, { key: ENTERS, from: 3, words: WORDS });
  assert.deepStrictEqual([went.taken, went.pending], [1, 0], 'taken once the panel says it took the message');
  assert.deepStrictEqual(inPage(entersSince, { key: ENTERS, from: 3, words: '' }).taken, 0, 'the Enter in the empty box took nothing');
  assert.strictEqual(inPage(watchEnters, ENTERS), 5);
  /* A page loaded again has a note of its own: from a count past its end, it counts from its start. */
  ctx.window[ENTERS] = undefined;
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  enter(WORDS, true);
  while (timers.length) timers.shift()();
  const fresh = inPage(entersSince, { key: ENTERS, from: 3, words: WORDS });
  assert.deepStrictEqual([fresh.taken, fresh.pending], [1, 0]);
});
