// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a page clears at the message box once it is sent its whole view again (media/reset-dock.js, called from the
 * reset in media/chat.js): the question cards docked over the box leave it and give up what was held for them (the room
 * the page's body kept for the card, the figure perched on the card, claude-perch.js), the states of a Claude Code
 * page's request cards forget the cards given before the view (media/claude-card-states.js forget) and ask the page to
 * fill (draw) none of them again, and the rail, the strip of buttons beside the scrollbar, is measured again once the
 * view is drawn (media/rail-over.js measure), as it is beside a Claude Code page's dialog cards (an MCP server's form,
 * Continue or Stop). The window step dock-reset (test/vscode/chat/lib/dock-reset.js) checks the same on real pages. The
 * request and item ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const S = require('../../media/claude-card-states.js');
const RailOver = require('../../media/rail-over.js');
const Room = require('../../media/claude-ask-room.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const resetDock = () => require('../../media/reset-dock.js');

/* ---------- the states of the request cards across a reset ---------- */

function element(doc, tag) {
  const e = {
    tagName: tag.toUpperCase(), children: [], parent: null, attrs: {}, hidden: false,
    append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } },
    contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k); },
    removeAttribute(k) { delete this.attrs[k]; },
    toggleAttribute(k, on) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return !!on; },
    querySelector() { return null; },
    focus() { doc.activeElement = this; },
  };
  return e;
}
/* A Claude Code page's message box, the bar under the log and its request cards (`cards`, the rows drawn for the
   current view); `filled` collects the cards the states ask to fill again, and `said` what a screen reader is told.
   reset(ids) is the page sent a whole view naming requests `ids`: the reset clears what it put at the box, then forgets
   its rows. */
function page() {
  const doc = { activeElement: null, addEventListener() {} };
  doc.body = element(doc, 'body');
  doc.activeElement = doc.body;
  const box = element(doc, 'textarea');
  box.value = '';
  const bar = element(doc, 'footer');
  doc.body.append(bar);
  bar.append(box);
  const cards = [];
  const folded = [];
  const said = [];
  const filled = [];
  const states = S.create({
    doc, box, bar, listOpen: () => false,
    first: () => cards.find((c) => !c.item.decision && !c.sent) || null,
    holds: () => box.value !== '',
    isFolded: (id) => folded.includes(id),
    setFolded: (id, on) => { const i = folded.indexOf(id); if (on && i < 0) folded.push(id); if (!on && i >= 0) folded.splice(i, 1); },
    say: (w) => said.push(w),
    waits: () => 'Waiting for permission',
    /* Called when the states ask for a card to be filled again; the page then paints the card's state on it. */
    repaint: (c) => { filled.push(c); states.paint(c); },
  });
  /* A card of request `id` drawn, as the page fills one: during a reset (`drawing`) its state is painted and the states
     are not synced until the whole view is drawn, as chat.js does. */
  function ask(id, { drawing = false, decision = null } = {}) {
    const card = { el: element(doc, 'div'), fold: element(doc, 'button'), item: { requestId: id, kind: 'permission', decision } };
    card.el.append(card.fold);
    doc.body.append(card.el);
    cards.push(card);
    if (!drawing) states.sync(card);
    states.paint(card);
    return card;
  }
  function toggle(card) {
    const on = !folded.includes(card.item.requestId);
    if (on) folded.push(card.item.requestId); else folded.splice(folded.indexOf(card.item.requestId), 1);
    states.folded(card, on, true);
    states.sync(card);
    states.paint(card);
  }
  function reset(ids, rows) {
    if (typeof states.forget === 'function') states.forget(new Set(ids));
    cards.length = 0;
    for (const [id, o] of rows || []) ask(id, { ...o, drawing: true });
    return states.sync();
  }
  return { doc, box, bar, cards, said, filled, states, ask, toggle, reset };
}

test('sent a view with no request, the page fills none of its old cards again', () => {
  const p = page();
  const a = p.ask('dr-a1');
  assert.equal(p.states.stateOf('dr-a1'), S.OVER);
  assert.ok(p.box.hasAttribute('aria-description'), 'while the card is over the box, the box says the request waits');
  p.filled.length = 0;
  p.reset([]);
  assert.equal(p.filled.includes(a), false, 'the previous view\'s card is not filled again: a question\'s would go back over the box');
  assert.equal(p.box.hasAttribute('aria-description'), false);
  assert.equal(p.box.hasAttribute('data-under-fold'), false);
  assert.equal(p.bar.hasAttribute(S.COVERED), false);
});

test('sent the view with its request answered, after the card opened in the box\'s place, the box is back and the card is not filled again', () => {
  const p = page();
  const a = p.ask('dr-a2');
  p.toggle(a);
  p.toggle(a);
  assert.equal(p.states.stateOf('dr-a2'), S.OPENED);
  assert.equal(p.bar.hasAttribute(S.COVERED), true, 'opened, the bar covers the box');
  p.filled.length = 0;
  p.reset(['dr-a2'], [['dr-a2', { decision: 'deny' }]]);
  assert.equal(p.filled.includes(a), false);
  assert.equal(p.bar.hasAttribute(S.COVERED), false, 'the box back');
  assert.equal(p.box.hasAttribute('aria-description'), false);
});

test('sent the view with its request still waiting, the new card keeps the old card\'s state, and nothing is said again', () => {
  const p = page();
  const a = p.ask('dr-a3');
  p.toggle(a);
  p.toggle(a);
  const said = p.said.length;
  p.filled.length = 0;
  p.reset(['dr-a3'], [['dr-a3', {}]]);
  const b = p.cards[0];
  assert.equal(p.filled.includes(a), false, 'the previous view\'s card is not filled again');
  assert.equal(b.el.getAttribute(S.STATE), S.OPENED, 'the new card is in the box\'s place, as the one before it was');
  assert.equal(p.bar.hasAttribute(S.COVERED), true);
  assert.equal(p.said.length, said, 'a screen reader hears nothing new of a request that was already waiting');
  p.toggle(b);
  assert.equal(p.states.stateOf('dr-a3'), S.FOLDED, 'and its fold button folds the new card');
});

test('sent another conversation whose own request waits, that request comes in as any does, not where the other card was', () => {
  const p = page();
  const a = p.ask('dr-a4');
  p.toggle(a);
  p.toggle(a);
  assert.equal(p.states.stateOf('dr-a4'), S.OPENED);
  p.filled.length = 0;
  p.reset(['dr-b4'], [['dr-b4', {}]]);
  assert.equal(p.filled.includes(a), false);
  assert.equal(p.states.stateOf('dr-b4'), S.OVER, 'over the empty box');
  assert.equal(p.cards[0].el.getAttribute(S.STATE), S.OVER);
  assert.equal(p.bar.hasAttribute(S.COVERED), false, 'the box is there');
  assert.ok(p.box.hasAttribute('aria-description'), 'and says the request waits');
});

test('in the same conversation, a request waiting after the one answered in the box\'s place still comes in there', () => {
  const p = page();
  const a = p.ask('dr-a5');
  p.toggle(a);
  p.toggle(a);
  p.reset(['dr-a5', 'dr-a6'], [['dr-a5', { decision: 'allowOnce' }], ['dr-a6', {}]]);
  assert.equal(p.states.stateOf('dr-a6'), S.OPENED, 'as on the panel, the conversation\'s next request comes in where the last one was answered');
});

/* ---------- the dock cleared ---------- */

function classes(list = []) {
  const set = new Set(list);
  return { contains: (c) => set.has(c), add: (...cs) => { for (const c of cs) set.add(c); }, remove: (...cs) => { for (const c of cs) set.delete(c); },
    toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; }, list: () => [...set] };
}
/* A dock holding a child for each class string in `kids`, and the message box's form after them. */
function dockOf(kids) {
  const dock = { id: 'dock', children: [] };
  const child = (cls) => {
    const c = { classList: classes(cls.split(' ')), parent: dock, removed: false };
    c.remove = () => { dock.children.splice(dock.children.indexOf(c), 1); c.removed = true; c.parent = null; };
    return c;
  };
  for (const k of kids) dock.children.push(child(k));
  dock.children.push(child('composer'));
  dock.querySelectorAll = (sel) => {
    assert.equal(sel, ':scope > .question.docked');
    return dock.children.filter((c) => c.classList.contains('question') && c.classList.contains('docked'));
  };
  return dock;
}

test('when a reset comes, each question card docked over the box leaves the dock and gives up its room and its figure; the rest of the dock stays', () => {
  const R = resetDock();
  const dock = dockOf(['question cc-ask docked q-folded', 'cl-trust-line', 'question docked']);
  const [ask, line, codexForm] = dock.children;
  const calls = [];
  const entries = [{ el: ask, form: { id: 'f1' } }, { el: codexForm, form: { id: 'f2' } }, { el: line }];
  const forgot = [];
  const d = R.create({
    dock, entries: () => entries.values(), doc: { id: 'doc' },
    room: { paint: (card, form) => calls.push(['room', card, form.id, card.classList.contains('docked'), card.classList.contains('q-folded')]) },
    perch: { paint: (card, o) => calls.push(['perch', card, o.on]) },
    states: { forget: (ids) => forgot.push([...ids].sort()) },
  });
  d.before([{ kind: 'user', id: 'i1' }, { kind: 'permission', requestId: 'dr-p1', id: 'i2' }, { kind: 'question', requestId: 'dr-q1', decision: 'accept', id: 'i3' },
    { kind: 'dialog', requestId: 'dr-m1', id: 'i4' }, { kind: 'tool', requestId: 'dr-x', id: 'i5' }]);
  assert.deepEqual(dock.children.map((c) => c.classList.list().join(' ')), ['cl-trust-line', 'composer'], 'the docked question cards are gone and the rest of the dock is kept');
  assert.ok(ask.removed && codexForm.removed && !line.removed);
  assert.deepEqual(calls.map((c) => [c[0], c[1] === ask ? 'ask' : 'form', ...c.slice(2)]),
    [['room', 'ask', 'f1', false, false], ['perch', 'ask', false], ['room', 'form', 'f2', false, false], ['perch', 'form', false]],
    'once undocked, each lets go of the room held for it and of its figure');
  assert.deepEqual(forgot, [['dr-m1', 'dr-p1', 'dr-q1']], 'and the states forget the cards, given the ids of every request the view names, waiting or answered');
});

test('when the reset takes a question card docked over the box, the page\'s body is no longer held for it', () => {
  const R = resetDock();
  const body = { classList: classes() };
  const win = { MutationObserver: class { observe() {} disconnect() {} }, addEventListener() {}, removeEventListener() {}, setTimeout: () => 1, requestAnimationFrame: () => 1 };
  const doc = { body, defaultView: win, getElementById: () => null, addEventListener() {}, removeEventListener() {} };
  const style = { setProperty() {}, removeProperty() {} };
  const node = (cls) => ({ classList: classes(cls.split(' ')), style, attrs: {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] });
  const dock = dockOf(['question cc-ask cc-tabs docked']);
  const card = dock.children[0];
  Object.assign(card, node('question cc-ask cc-tabs docked'), { classList: card.classList });
  const form = node('q-form');
  Room.paint(card, form, doc);
  assert.equal(body.classList.contains(Room.HOLDS), true, 'held while the card waits over the box');
  R.create({ dock, entries: () => [{ el: card, form }], room: Room, doc }).before([]);
  assert.equal(body.classList.contains(Room.HOLDS), false, 'and the body is no longer held once the reset took the card');
});

test('once the view is drawn the rail is measured again; with no rail or states given, nothing is called', () => {
  const R = resetDock();
  let measured = 0;
  const d = R.create({ dock: dockOf([]), entries: () => [], rail: { measure: () => { measured++; } } });
  d.before([]);
  assert.equal(measured, 0);
  d.after();
  assert.equal(measured, 1);
  const bare = R.create({});
  bare.before([]);
  bare.after();
  assert.deepEqual([...R.requestsOf([{ kind: 'question', requestId: 'q' }, { kind: 'permission', requestId: '' }, null, { kind: 'text', requestId: 't' }])], ['q']);
});

/* ---------- the rail measured again ---------- */

const rect = (top, height) => ({ top, height, bottom: top + height });
function railStage() {
  /* The bar at the window's foot, far under the rail. */
  const ids = { log: { id: 'log' }, bottom: { id: 'bottom', classList: classes(), getBoundingClientRect: () => rect(800, 60) }, status: { id: 'status' } };
  const style = new Map();
  ids.middle = { id: 'middle', getBoundingClientRect: () => rect(60, 800) };
  ids.rail = { id: 'rail', hidden: false, offsetHeight: 166, classList: classes(), getBoundingClientRect: () => rect(300, 166),
    style: { getPropertyValue: (n) => style.get(n) || '', setProperty: (n, v) => style.set(n, String(v)), removeProperty: (n) => style.delete(n) } };
  const card = { hidden: false, isConnected: true, parentElement: ids.log, classList: classes(['permission']), previousElementSibling: null, getBoundingClientRect: () => rect(120, 600) };
  const shown = [card];
  global.document = { getElementById: (id) => ids[id] || null, querySelectorAll: () => shown.slice() };
  global.getComputedStyle = () => ({ paddingTop: '24px' });
  global.ResizeObserver = class { observe() {} unobserve() {} };
  delete global.requestAnimationFrame;
  return { rail: ids.rail, card, gone: () => { shown.length = 0; card.isConnected = false; } };
}

test('a request the page took away without painting it, as a reset does: measured again, the rail is shown and no longer kept off where the request was', () => {
  const s = railStage();
  try {
    const ro = RailOver.create();
    ro.request({ el: s.card });
    assert.equal(s.rail.classList.contains('rail-by'), true, 'no room over the request: the rail hidden');
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '60px');
    s.gone();
    ro.measure();
    assert.equal(s.rail.classList.contains('rail-by'), false, 'the rail back');
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'and no longer kept off a request');
    assert.equal(s.card.classList.contains('rail-by'), false);
  } finally {
    delete global.document;
    delete global.getComputedStyle;
    delete global.ResizeObserver;
  }
});

/* ---------- the page's wiring ---------- */

test('chat.js clears the dock in its reset alone, before it forgets its rows, and measures the rail once they are drawn', () => {
  const start = PAGE.indexOf("    if (m.type === 'reset') {");
  const end = PAGE.indexOf("    } else if (m.type === 'update') {", start);
  assert.ok(start > 0 && end > start);
  const reset = PAGE.slice(start, end);
  const before = reset.indexOf('if (resetDock) resetDock.before(m.items);');
  assert.ok(before > 0 && before < reset.indexOf('nodes.clear();'), 'before it forgets the rows, which it needs to find the cards');
  assert.match(reset, /if \(PM\) PM\.refresh\(\);\n(\s*\/\*[^*]*\*\/\n)?\s*if \(resetDock\) resetDock\.after\(\);\n\s*if \(m\.head\) applyHead\(m\.head\);/,
    'after the rows are made, so the rail is measured in the next frame, once the view is laid out');
  assert.ok(reset.indexOf('resetDock.after()') > reset.indexOf('log.replaceChildren();'));
  assert.equal(PAGE.split('resetDock.before(').length, 2, 'and nowhere else');
  assert.doesNotMatch(PAGE, /querySelectorAll\(':scope > \.question\.docked'\)/, 'chat.js does not take cards out of the dock with a selector of its own');
  assert.match(PAGE, /const resetDock = window\.ResetDock \? window\.ResetDock\.create\(\{ dock, entries: \(\) => nodes\.values\(\), states: CS, rail: RO \|\| \(CT && CT\.rail\) \|\| null, room: window\.ClaudeAskRoom \|\| null, perch: PERCH, doc: document \}\) : null;/,
    'the rail measured is the page\'s, or on a Codex page its timeline\'s (codex-timeline.js rail)');
  assert.ok(PAGE.indexOf('const resetDock = ') > PAGE.indexOf('const CT = '), 'made after the Codex timeline');
  assert.ok(PAGE.indexOf('const resetDock = ') > PAGE.indexOf('const CS = ') && PAGE.indexOf('const resetDock = ') > PAGE.indexOf('const PERCH = '), 'made after the parts it clears');
  assert.match(PAGE, /else if \(RO && \(item\.kind === 'permission' \|\| item\.kind === 'question' \|\| item\.kind === 'dialog'\)\) RO\.request\(entry\);/,
    'a dialog card (an MCP server\'s form, Continue or Stop) keeps the rail off it as a request\'s does');
  assert.ok(at('reset-dock.js') > at('rail-over.js') && at('reset-dock.js') < at('chat.js'), 'the page loads it after rail-over.js and before chat.js');
});
