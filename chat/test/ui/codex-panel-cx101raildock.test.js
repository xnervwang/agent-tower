// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail on the right of a Codex page beside a request in the message box's place (an MCP server's form, Codex's
 * suggestion of settings, a question of Codex's own): the request is in the bottom bar, which stands over the rail.
 * Codex's own question there is exactly as wide as the box (codex-chrome.css), not the width an open request in the log
 * takes over the log's right padding. Where the rail has no room over the bar (a short page with a tall request),
 * rail-over.js marks the bar and the rail rail-by, and the rail is hidden while the request waits, as on every agent's
 * page (claude-row-look.css): the bar's contents and its background keep the width they have with room. With no request
 * yet, the timeline's rail, which the page measures once it has drawn a whole view, is hidden where it reaches into the
 * bar. The window step cx-railcard checks the same layout with document.elementFromPoint, on pages in a tab and in the
 * side bar, in a short window 600 pixels high, and float-cover the rail of a page that has shown no request.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = chatText.style();
const CHROME = read('media', 'codex-chrome.css');
/* Comments taken out, since one may name a class a rule elsewhere keys on. */
const CHROME_RULES = CHROME.replace(/\/\*[\s\S]*?\*\//g, '');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` in the declarations `body` (the last one where it is declared more than once), or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}

const BAR_BY = 'body[data-look="codex"] #bottom.rail-by';
const ASK_IN_DOCK = 'body[data-look="codex"] #dock > .question.cc-ask.docked:not(.settled)';

test("Codex's own question over the message box is as wide as the box, like the tabbed question card chat.css docks there on every page", () => {
  assert.equal(value(rule(CHROME, ASK_IN_DOCK), 'width'), '100%', "a question of Codex's own in the dock is the dock's width");
  assert.equal(value(rule(CSS, 'body .permission:not(.settled),\nbody .question:not(.settled)'), 'width'), 'var(--ask-w)',
    'an open request elsewhere takes the width over the log\'s right padding');
  assert.equal(value(rule(CSS, 'body .question.cc-ask.cc-tabs.docked'), 'width'), '100%', 'as chat.css has the tabbed card over the box');
});

test("with no room for the rail over the bottom bar, the rail is hidden as on every agent's page, and the bar keeps its contents' width and its background", () => {
  assert.equal(rule(CHROME, BAR_BY), null, 'no rule of a Codex page narrows the bar marked rail-by');
  assert.ok(!/rail-by/.test(CHROME_RULES), 'codex-chrome.css has no rule of its own for rail-by');
  assert.equal(value(rule(read('media', 'claude-row-look.css'), 'body #rail.rail-by'), 'visibility'), 'hidden',
    "the rail takes rail-by with the bar and is hidden by the shared rule");
  const bar = rule(CSS, '#bottom');
  assert.equal(value(bar, 'padding'), 'var(--fade) var(--page-side) 16px', "the bar's contents stop --page-side from the page's right edge");
  assert.match(value(bar, 'background'), /\/ calc\(100% - var\(--sb, 0px\)\) 100%/, "its background the page's width less the log's scrollbar");
  assert.ok(!/rail-by/.test(CSS), "chat.css, the three pages' sheet, has no rail-by");
});

/* ---- the page script's side (codex-timeline.js), on stand-ins for the page's parts ---- */

function classes(list = []) {
  const set = new Set(list);
  return { contains: (c) => set.has(c), add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; } };
}
function styleOf() {
  const props = new Map();
  return { getPropertyValue: (n) => props.get(n) || '', setProperty: (n, v) => props.set(n, String(v)), removeProperty: (n) => props.delete(n), props };
}
/* A page with the log part 60px under the window's top, the rail 166px high ending `g.railBottom` down the window, the
   bottom bar starting `g.barTop` down with its 24px fading strip, and `cards` (each { top, height, in }, `in` the id of
   the part it is in, the dock by default). */
function stage(cards, g) {
  const ids = {};
  for (const id of ['log', 'status', 'dock']) ids[id] = { id };
  ids.middle = { id: 'middle', getBoundingClientRect: () => ({ top: 60, bottom: 860, height: 800 }) };
  ids.rail = { id: 'rail', hidden: false, offsetHeight: 166, style: styleOf(), classList: classes(), getBoundingClientRect: () => ({ top: g.railBottom - 166, height: 166, bottom: g.railBottom }) };
  ids.bottom = { id: 'bottom', classList: classes(), getBoundingClientRect: () => ({ top: g.barTop, bottom: 860 }) };
  const els = cards.map((c) => {
    const e = { c, hidden: false, isConnected: true, parentElement: ids[c.in || 'dock'], classList: classes([c.kind || 'question']) };
    e.getBoundingClientRect = () => ({ top: e.c.top, height: e.c.height, bottom: e.c.top + e.c.height });
    return e;
  });
  let fire = null;
  global.ResizeObserver = class { constructor(cb) { fire = cb; } observe() {} unobserve() {} disconnect() {} };
  global.getComputedStyle = (n) => ({ paddingTop: n === ids.bottom ? '24px' : '0px' });
  global.document = {
    addEventListener() {},
    removeEventListener() {},
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (sel) => {
      assert.match(sel, /#dock > \.question:not\(\.settled\)/, 'it looks for the open requests in the dock');
      return els.filter((e) => e.isConnected && !e.classList.contains('settled'));
    },
  };
  delete global.requestAnimationFrame;
  return { ids, els, rail: ids.rail, bar: ids.bottom, fire: () => fire && fire([]) };
}
function done() {
  delete global.document;
  delete global.ResizeObserver;
  delete global.getComputedStyle;
  delete require.cache[require.resolve('../../media/codex-timeline.js')];
}
const timeline = () => {
  delete require.cache[require.resolve('../../media/codex-timeline.js')];
  const CT = require('../../media/codex-timeline.js');
  const el = () => ({ classList: classes(), append() {}, setAttribute() {}, style: styleOf() });
  return CT.create({ el, icon: () => el(), entries: () => [], head: () => null, now: () => 0 });
};

test('a request in the message box\'s place: the bar and the rail take rail-by while the rail does not fit above the bar, and lose it once it fits', () => {
  /* The rail ends past the bar's top and its fading strip less 4px (170px). The request is 190px down the log's part
     of the page, which leaves room above it for the rail. */
  const g = { railBottom: 230, barTop: 150 };
  const s = stage([{ top: 250, height: 200 }], g);
  try {
    const t = timeline();
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'question', requestId: 'q1' });
    assert.equal(s.bar.classList.contains('rail-by'), true, 'no room over the bar: the bar takes rail-by');
    assert.equal(s.rail.classList.contains('rail-by'), true, 'and so does the rail, which the page hides');
    assert.equal(card.classList.contains('rail-by'), false, 'the request in the dock is not marked itself; the bar is');
    g.barTop = 220;
    g.railBottom = 240;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the rail ends within the strip, 4px short of its foot: room, neither is marked');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'the rail shows again');
    g.barTop = 150;
    g.railBottom = 230;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), true);
    assert.equal(s.rail.classList.contains('rail-by'), true);
    card.classList.add('settled');
    /* Answered, the request leaves the bar, which is as high as the message box again. */
    g.barTop = 400;
    t.paintItem({ el: card, railAsk: true }, { kind: 'question', requestId: 'q1', decision: 'accept' });
    assert.equal(s.bar.classList.contains('rail-by'), false, 'answered, neither is marked');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'and the rail comes back, with room over the bar');
  } finally {
    done();
  }
});

test('the bar is not marked with the request in the log, or with no rail on the page', () => {
  const g = { railBottom: 230, barTop: 150 };
  const s = stage([{ top: 100, height: 200, in: 'log', kind: 'permission' }], g);
  try {
    const t = timeline();
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'permission', requestId: 'p1' });
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the bar is not marked: a request in the log takes rail-by itself');
    assert.equal(card.classList.contains('rail-by'), true);
    assert.equal(s.rail.classList.contains('rail-by'), true, 'and the rail with it');
  } finally {
    done();
  }
  const h = stage([{ top: 190, height: 260 }], g);
  try {
    const t = timeline();
    h.rail.hidden = true;
    t.paintItem({ el: h.els[0] }, { kind: 'question', requestId: 'q2' });
    assert.equal(h.bar.classList.contains('rail-by'), false, 'no rail, nothing to hide');
    assert.equal(h.rail.classList.contains('rail-by'), false);
  } finally {
    done();
  }
});

test('with no request yet, the timeline\'s rail measured once the page has drawn a whole view is hidden where it reaches into the bar, and shows once it fits', () => {
  /* A window too short for the rail: it ends at 230, past the bar's top at 150. The bar stands over the rail, as on a
     Codex page (chat.css #bottom z-index 20, the rail's 6), so the rail has room only down to 4px over the bar's top. */
  const g = { railBottom: 230, barTop: 150 };
  const s = stage([], g);
  global.getComputedStyle = (n) => ({ paddingTop: n === s.bar ? '24px' : '0px', zIndex: n === s.rail ? '6' : '20' });
  try {
    const t = timeline();
    assert.equal(typeof (t.rail && t.rail.measure), 'function', 'the timeline gives its rail, a RailOver, to the page');
    /* The page's reset, once the view's rows are drawn (chat.js gives the timeline's rail to reset-dock.js). */
    const R = require('../../media/reset-dock.js');
    R.create({ rail: t.rail }).after();
    assert.equal(s.rail.classList.contains('rail-by'), true, 'the page has painted no request: the rail is hidden all the same');
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the bar, which holds no request, is not marked');
    g.barTop = 400;
    s.fire();
    assert.equal(s.rail.classList.contains('rail-by'), false, 'the window grown: the rail shows again, its sizes followed from that measure');
  } finally {
    done();
  }
  assert.match(chatText.script(), /rail: RO \|\| \(CT && CT\.rail\) \|\| null/, 'chat.js gives the timeline\'s rail to its reset on a Codex page');
});

test("the settings card's input box is 7rem wide at most, and narrower in a card without room for 7rem", () => {
  const TL = read('media', 'codex-timeline.css');
  assert.equal(value(rule(TL, '.cx-settings-row'), 'grid-template-columns'), 'minmax(0, 1fr) auto auto minmax(0, 7rem)',
    'the last column, the box, shrinks with the card and does not run past its side and under the rail');
  const boxRule = rule(TL, '.cx-settings-effort, .cx-settings-limit');
  assert.equal(value(boxRule, 'width'), '100%', 'the box fills its column');
  assert.equal(value(boxRule, 'min-width'), '0', 'and a select or number box drops its own minimum width');
});
