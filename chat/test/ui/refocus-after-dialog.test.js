// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The message box's focus 100 ms after no request is left waiting (media/chat.js noteAsks, refocusBox), run on stand-ins
 * for the page: a dialog opened in those 100 ms keeps the focus, and once it closes the button it gave the focus back
 * to keeps it, as when the conversation is drawn again without its request just before a reply's Auto-review stats is
 * opened and closed with Esc; with the focus where it was, or on nothing, the box takes it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vmod = require('vm');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* noteAsks and refocusBox as chat.js has them, on a page whose focus is `doc.activeElement`, with the timers held to
   be run by hand. */
function page() {
  const from = PAGE.indexOf('  let asksWaiting = 0;');
  const fn = PAGE.indexOf('  function refocusBox() {', from);
  assert.ok(from > 0 && fn > from, 'chat.js has noteAsks and refocusBox');
  const src = PAGE.slice(from, PAGE.indexOf('\n  }\n', fn) + 5);
  const el = (tagName) => ({ tagName, focus() { doc.activeElement = this; } });
  const doc = { body: el('BODY'), documentElement: el('HTML'), hasFocus: () => true };
  doc.activeElement = doc.body;
  const input = el('TEXTAREA');
  const timers = [];
  const ctx = {
    nodes: new Map(), CS: null, CH: {}, coverBox() {}, focusComingAsk() {}, menu: null, bgEl: { open: false }, infoBox: { hidden: true },
    P: { inTextField: (a) => !!a && a.tagName === 'TEXTAREA' }, input, document: doc,
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; },
  };
  vmod.createContext(ctx);
  vmod.runInContext(src, ctx);
  /* A request waits, then the page is drawn again without it, which starts the 100 ms. */
  const settle = () => {
    ctx.nodes.set('p1', { item: { kind: 'permission' } });
    ctx.noteAsks();
    ctx.nodes.clear();
    ctx.noteAsks();
    const t = timers.filter((x) => x.f).pop();
    assert.equal(t && t.ms, 100, 'the box takes the focus 100 ms later');
    return () => { const f = t.f; t.f = null; f(); };
  };
  return { doc, input, el, settle };
}

test('a dialog opened and closed in the 100 ms leaves the focus on the button it gave it back to, not in the message box', () => {
  const { doc, input, el, settle } = page();
  const fire = settle();
  const opener = el('BUTTON');
  const close = el('BUTTON');
  close.focus();
  opener.focus();
  fire();
  assert.equal(doc.activeElement, opener, 'the button that opened the dialog keeps the focus');
  assert.notEqual(doc.activeElement, input);
});

test('a dialog still open when the 100 ms are up keeps the focus on its control', () => {
  const { doc, el, settle } = page();
  const fire = settle();
  const close = el('BUTTON');
  close.focus();
  fire();
  assert.equal(doc.activeElement, close);
});

test('with the focus on nothing, or where it was as the 100 ms began, the message box takes it', () => {
  const none = page();
  const fire = none.settle();
  fire();
  assert.equal(none.doc.activeElement, none.input, 'from nothing focused');
  const kept = page();
  const answered = kept.el('BUTTON');
  answered.focus();
  const fire2 = kept.settle();
  fire2();
  assert.equal(kept.doc.activeElement, kept.input, 'from the answer that still had it');
});
