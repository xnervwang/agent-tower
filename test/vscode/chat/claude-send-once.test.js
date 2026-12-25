// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* send() of lib/t1-menu.js against a model of a chat page: it types the words into the box again only when the box
   lost them before any Enter found them there, never for a message the page took and has not drawn yet, however long
   its host takes, whether the page empties the box at Enter or keeps the words there until its host takes them; one
   the host gives back to the box is sent again, and one the page keeps until it has heard from the host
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
 * A chat page as send() meets it. `sent` are the messages the conversation got, each with the poll it went at;
 * the log draws one `drawAfter` polls after it went (Infinity: never). `backAt`: the host gives the first one back to
 * the box that many polls after it went. `lost`: the box is emptied just before the first Enter reaches the page.
 * `keepUntil`: the page keeps an Enter until that poll and then does it again, as a page that has not heard from its
 * host does, dropping it when the box no longer holds the words it held; `resetAt`: the box is emptied at that poll.
 * `lateDone`: the page is done with a key (its timers run) only two polls later.
 * `keeps`: the page keeps the words of the message it sent in the box until its host takes it, that many polls after
 * it went, as the page does until its panel says it took it (media/chat.js sendWaits, sendTaken). Enter on the words
 * of the one that waits sends it again under the id it went with (`sends`); the host answers each send, the
 * conversation gets each id once, at the poll the host took it, and the box lets go of the words with the first
 * answer, before the log draws the message.
 */
function pageModel({ drawAfter = 0, backAt = 0, lost = false, keepUntil = 0, resetAt = 0, lateDone = false, keeps = 0 } = {}) {
  const box = { id: 'input', value: '' };
  const listeners = [];
  const timers = [];
  const window = {
    addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture: capture === true }),
    removeEventListener: (type, fn) => { const i = listeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
  };
  const document = { getElementById: (id) => (id === 'input' ? box : null) };
  const ctx = vm.createContext({ window, document, setTimeout: (fn) => { timers.push(fn); return timers.length; } });
  const m = { box, sent: [], sends: [], fills: 0, presses: 0, polls: 0 };
  const done = () => { while (timers.length) timers.shift()(); };
  let doneAt = 0, gaveBack = false;
  /* With `keeps`: the message that waits for its host, the sends the host has not taken yet and the poll the first of
     them went at, and the ids the conversation got. */
  let waiting = null, seq = 0, since = 0;
  const pending = [];
  const got = new Set();
  /* The page's own Enter: the words go to the host and the box is emptied, or kept (`keeps`); an empty box sends
     nothing. */
  const own = () => {
    if (!box.value.trim()) return;
    if (!keeps) {
      m.sent.push({ text: box.value, at: m.polls, back: false });
      box.value = '';
      return;
    }
    if (!waiting || waiting.text !== box.value) waiting = { id: `s${++seq}`, text: box.value };
    if (!pending.length) since = m.polls;
    pending.push({ ...waiting });
    m.sends.push({ ...waiting });
  };
  /* The host takes what the page sent, `keeps` polls after the first went, or at once (`all`). */
  const host = (all) => {
    if (!pending.length || (!all && m.polls - since < keeps)) return;
    for (const s of pending.splice(0)) {
      if (!got.has(s.id)) { got.add(s.id); m.sent.push({ text: s.text, at: m.polls, back: false }); }
      if (waiting && waiting.id === s.id) {
        if (box.value.startsWith(s.text)) box.value = box.value.slice(s.text.length);
        waiting = null;
      }
    }
  };
  /* Whatever the page sent and its host has not taken yet, taken. */
  m.settle = () => host(true);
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
      if (resetAt && m.polls === resetAt) box.value = '';
      if (keepUntil && m.polls === keepUntil) {
        window.removeEventListener('keydown', keeper, true);
        const was = kept;
        keepUntil = 0;
        if (was !== null && box.value === was) key();
      }
      const first = m.sent[0];
      if (backAt && !gaveBack && first && m.polls - first.at >= backAt) { gaveBack = true; first.back = true; box.value = first.text; }
      if (keeps) host(false);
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

test('an Enter that found the words counts while the page is not done with it yet: the empty box is not typed into', async (t) => {
  const m = pageModel({ drawAfter: 4, lateDone: true });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1);
});

test('one the page keeps in the box until its host takes it goes once: the box emptied as the host takes it, before the log draws it, is not typed into', async (t) => {
  const m = pageModel({ keeps: 6, drawAfter: 1 });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  m.settle();
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 1, 'the words are typed once');
  assert.ok(m.sends.length >= 2, 'Enter is pressed again while the box keeps the words');
  assert.deepStrictEqual([...new Set(m.sends.map((s) => s.id))], ['s1'], 'and the page sends them again under the id they went with');
});

test('words the box lost before Enter are typed again and go once on a page that keeps them until its host takes them', async (t) => {
  const m = pageModel({ keeps: 3, drawAfter: 1, lost: true });
  assert.strictEqual(await kitOn(t).send(m.f, noLog(), WORDS), true);
  m.settle();
  assert.deepStrictEqual(texts(m), [WORDS]);
  assert.strictEqual(m.fills, 2, 'typed again once the box was found empty with no Enter having found them there');
});

test("watchEnters notes each Enter in the box once, however often it is called, and entersSince counts those that found the given words", () => {
  const box = { value: '' };
  const listeners = [];
  const window = { addEventListener: (type, fn) => listeners.push(fn) };
  const ctx = vm.createContext({ window, document: { getElementById: (id) => (id === 'input' ? box : null) } });
  const inPage = (fn, arg) => vm.runInContext(`(${fn.toString()})`, ctx)(arg);
  const enter = (words, takes) => {
    box.value = words;
    for (const fn of listeners) fn({ key: 'Enter', target: box });
    if (takes) box.value = '';
  };
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  assert.strictEqual(listeners.length, 1, 'one listener');
  enter('other words', true);
  enter(WORDS, false);
  enter(WORDS, true);
  assert.strictEqual(inPage(entersSince, { key: ENTERS, from: 0, words: WORDS }).found, 2, 'the one whose words the box kept and the one whose words left the box both found them');
  enter('', false);
  assert.strictEqual(inPage(entersSince, { key: ENTERS, from: 3, words: WORDS }).found, 0, 'one that found the box empty did not');
  assert.strictEqual(inPage(watchEnters, ENTERS), 4);
  /* A page loaded again has a note of its own: from a count past its end, it counts from its start. */
  ctx.window[ENTERS] = undefined;
  assert.strictEqual(inPage(watchEnters, ENTERS), 0);
  enter(WORDS, true);
  assert.strictEqual(inPage(entersSince, { key: ENTERS, from: 4, words: WORDS }).found, 1);
});
