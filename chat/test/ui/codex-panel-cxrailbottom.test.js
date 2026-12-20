// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail on the right of a Codex page beside a question of Codex's own waiting in the message box's place: such a
 * request is in the bottom bar, which stands over the rail, its fading strip covering the rail from the bar's top. Where
 * the rail has no room over the bar, a short page with a tall request, rail-over.js marks the bar and the rail rail-by,
 * and the rail is hidden while the request waits, as on every agent's page (claude-row-look.css): the bar keeps what it
 * holds and its ground the width they have with room. A rail that stands over the bar, as on a Claude Code or OpenCode
 * page, has room down to 4px short of the strip's foot. The window step cx-railcard reads the same on pages in a tab and in the side bar, in a window 600 pixels
 * high, with document.elementFromPoint.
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
/* The sheet's rules without its comments, which may name a class a rule elsewhere keys on. */
const CHROME_RULES = CHROME.replace(/\/\*[\s\S]*?\*\//g, '');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again, or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}

const BAR_BY = 'body[data-look="codex"] #bottom.rail-by';

test("as on every agent's page, the rail is hidden when there is no room for it above the bottom bar, and the bar keeps its usual width and background", () => {
  assert.equal(rule(CHROME, BAR_BY), null, 'no rule of a Codex page narrows the bar marked rail-by');
  assert.ok(!/rail-by/.test(CHROME_RULES), 'codex-chrome.css has no rule of its own for rail-by');
  assert.equal(value(rule(read('media', 'claude-row-look.css'), 'body #rail.rail-by'), 'visibility'), 'hidden',
    "the rail, which takes rail-by with the bar, is hidden by the rule of every agent's page");
  const bar = rule(CSS, '#bottom');
  assert.equal(value(bar, 'padding'), 'var(--fade) var(--page-side) 16px', "the bar's contents stop --page-side short of the page's right edge");
  assert.match(value(bar, 'background'), /\/ calc\(100% - var\(--sb, 0px\)\) 100%/, "its background stops short of the log's scrollbar");
  assert.ok(!/rail-by/.test(CSS), "chat.css, the three pages' sheet, has no rail-by");
});

/* ---- the page's side, on stand-ins of the page's parts ---- */

function classes(list = []) {
  const set = new Set(list);
  return { contains: (c) => set.has(c), add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; } };
}
function styleOf() {
  const props = new Map();
  return { getPropertyValue: (n) => props.get(n) || '', setProperty: (n, v) => props.set(n, String(v)), removeProperty: (n) => props.delete(n), props };
}
/* A page with the log part 60px under the window's top, the rail 166px high ending `g.railBottom` down the window, the
   bottom bar starting `g.barTop` down with its 24px fading strip, and `cards` (each { top, height, in }). The bar's
   z-index is 20 and the rail's `g.railZ`, 6 as on a Codex page unless given. */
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
  global.getComputedStyle = (n) => ({ paddingTop: n === ids.bottom ? '24px' : '0px', zIndex: n === ids.bottom ? '20' : n === ids.rail ? String(g.railZ || 6) : 'auto' });
  global.document = {
    addEventListener() {},
    removeEventListener() {},
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (sel) => {
      assert.match(sel, /#dock > \.question:not\(\.settled\)/, 'the open requests in the dock are looked for');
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

test('a request in the message box\'s place: the bar and the rail take rail-by while the rail has no room over it, and give it up once it has', () => {
  /* The bar 150px down, the rail ending 230px down: past the bar's top less 4px (146px), where the bar starts covering
     it. The request 190px down the log's part of the page, room for the rail over it itself. */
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
    assert.equal(s.bar.classList.contains('rail-by'), true, 'the rail ends within the strip, 4px short of its foot: the strip covers its last button, no room');
    assert.equal(s.rail.classList.contains('rail-by'), true);
    g.railBottom = 216;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the rail ends 4px over the bar\'s top: room, neither is marked');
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

test('a rail that stands over the bar, as on a Claude Code or OpenCode page, has room down to 4px short of the foot of the bar\'s fading strip', () => {
  const g = { railBottom: 240, barTop: 220, railZ: 21 };
  const s = stage([{ top: 250, height: 200 }], g);
  try {
    const t = timeline();
    t.paintItem({ el: s.els[0] }, { kind: 'question', requestId: 'q3' });
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the rail ends within the strip, 4px short of its foot, drawn over it: room');
    assert.equal(s.rail.classList.contains('rail-by'), false);
    g.railBottom = 241;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), true, 'a pixel lower: no room');
    assert.equal(s.rail.classList.contains('rail-by'), true);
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
    assert.equal(s.bar.classList.contains('rail-by'), false, 'a request in the log takes rail-by itself');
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

test("the settings card's box to change a setting is 7rem wide at most, narrower in a card too narrow for it", () => {
  const TL = read('media', 'codex-timeline.css');
  assert.equal(value(rule(TL, '.cx-settings-row'), 'grid-template-columns'), 'minmax(0, 1fr) auto auto minmax(0, 7rem)',
    'the last column, the box, shrinks with the card rather than running past its side and under the rail');
  const boxRule = rule(TL, '.cx-settings-effort, .cx-settings-limit');
  assert.equal(value(boxRule, 'width'), '100%', 'the box fills its column');
  assert.equal(value(boxRule, 'min-width'), '0', 'and a select or number box gives up its own least width');
});
