// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail on the right of a Codex page beside a request in the message box's place (an MCP server's form, Codex's
 * suggestion of settings, a question of Codex's own): the request is in the bottom bar, which stands over the rail.
 * Codex's own question there is exactly as wide as the box (codex-chrome.css), not the width an open request in the log
 * takes over the log's right padding. Where the rail has no room over the bar (a short page with a tall request), the
 * bar leaves the rail's column (rail-over.js marks it rail-by): what it holds ends at the log's
 * column and its background stops at the rail's left edge, so the bar and the rail do not cover each other's buttons
 * and no row of the log running on under the bar shows between them. The window step
 * cx-railcard checks the same layout with document.elementFromPoint, on pages in a tab and in the side bar, in a short
 * window 600 pixels high.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');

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
/* A length `v` resolved with the custom properties `vars` (pixels) and 100% as `w` pixels. */
function px(v, w, vars) {
  let s = v;
  for (let i = 0; i < 20 && /var\(/.test(s); i++) s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (m, n, fb) => (n in vars ? `${vars[n]}px` : fb !== undefined ? fb : 'NaN'));
  const js = s.replace(/(-?\d+(?:\.\d+)?)%/g, (m, n) => `(${n} * ${w} / 100)`).replace(/(-?\d+(?:\.\d+)?)px/g, '$1')
    .replace(/\bcalc\(/g, '(').replace(/\bmax\(/g, 'Math.max(').replace(/\bmin\(/g, 'Math.min(');
  assert.match(js, /^[\d\s.+\-*/(),Mathmaxin]+$/, `the length resolves to numbers: ${js}`);
  return Function(`return ${js};`)();
}

/* The first of the space-separated values in `v`, a calc() counted as one value. */
function first(v) {
  let depth = 0;
  let out = '';
  for (const ch of String(v || '')) { if (ch === ' ' && !depth) break; if (ch === '(') depth++; if (ch === ')') depth--; out += ch; }
  return out;
}

const BAR_BY = 'body[data-agent="Codex"] #bottom.rail-by';
const ASK_IN_DOCK = 'body[data-agent="Codex"] #dock > .question.cc-ask.docked:not(.settled)';

test("Codex's own question over the message box is as wide as the box, like the tabbed question card chat.css docks there on every page", () => {
  assert.equal(value(rule(CHROME, ASK_IN_DOCK), 'width'), '100%', "a question of Codex's own in the dock is the dock's width");
  assert.equal(value(rule(CSS, 'body .permission:not(.settled),\nbody .question:not(.settled)'), 'width'), 'var(--ask-w)',
    'an open request elsewhere takes the width over the log\'s right padding');
  assert.equal(value(rule(CSS, 'body .question.cc-ask.cc-tabs.docked'), 'width'), '100%', 'as chat.css has the tabbed card over the box');
});

test("with no room for the rail over the bottom bar, the bar's contents end at the log's column and its background stops at the rail, clear of it", () => {
  const by = rule(CHROME, BAR_BY);
  assert.ok(by, 'a rule for the bar marked rail-by on a Codex page');
  const railW = parseFloat(value(rule(CSS, '.rail-btn'), 'width'));
  assert.equal(railW, 27, "the rail's buttons are 27px wide");
  for (const [w, sb] of [[1082, 10], [343, 10], [259, 0]]) {
    const vars = { '--page-side': 16, '--cx-rail-room': 44, '--sb': sb };
    const logColumn = w - sb - px(value(rule(CHROME, 'body[data-agent="Codex"] #log'), 'padding-right'), w, vars);
    const inner = w - px(value(by, 'padding-right'), w, vars);
    assert.equal(inner, logColumn, `a page ${w}px wide: what the bar holds ends at the log's column (${logColumn})`);
    const ground = px(first(value(by, 'background-size')), w, vars);
    assert.equal(ground, w - sb - railW, `and its background ends at the rail's left edge, ${w - sb - railW}px from the page's left (${ground}): `
      + 'not over the rail, and not short of it, where a row of the log under the bar wider than the column would show');
    assert.ok(ground >= logColumn, 'past the end of what it holds');
  }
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
  ids.rail = { id: 'rail', hidden: false, offsetHeight: 166, style: styleOf(), getBoundingClientRect: () => ({ top: g.railBottom - 166, bottom: g.railBottom }) };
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

test('a request in the message box\'s place: the bar leaves the rail\'s column while the rail has no room over it, and takes the column back once the rail has room', () => {
  /* The bar 150px down, the rail ending 230px down: past the bar's top and its fading strip less 4px (170px). */
  const g = { railBottom: 230, barTop: 150 };
  const s = stage([{ top: 190, height: 260 }], g);
  try {
    const t = timeline();
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'question', requestId: 'q1' });
    assert.equal(s.bar.classList.contains('rail-by'), true, 'no room over the bar: it leaves the rail\'s column');
    assert.equal(card.classList.contains('rail-by'), false, 'the request in the dock is not marked itself; the bar is');
    g.barTop = 220;
    g.railBottom = 240;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), false, 'the rail ends within the strip, 4px short of its foot: room, the bar is whole again');
    g.barTop = 150;
    g.railBottom = 230;
    s.fire();
    assert.equal(s.bar.classList.contains('rail-by'), true);
    card.classList.add('settled');
    t.paintItem({ el: card, railAsk: true }, { kind: 'question', requestId: 'q1', decision: 'accept' });
    assert.equal(s.bar.classList.contains('rail-by'), false, 'answered, the bar is whole again');
  } finally {
    done();
  }
});

test('the bar keeps its width with the request in the log, or the rail hidden', () => {
  const g = { railBottom: 230, barTop: 150 };
  const s = stage([{ top: 100, height: 200, in: 'log', kind: 'permission' }], g);
  try {
    const t = timeline();
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'permission', requestId: 'p1' });
    assert.equal(s.bar.classList.contains('rail-by'), false, 'a request in the log leaves the rail\'s column itself (its own rail-by)');
    assert.equal(card.classList.contains('rail-by'), true);
  } finally {
    done();
  }
  const h = stage([{ top: 190, height: 260 }], g);
  try {
    const t = timeline();
    h.rail.hidden = true;
    t.paintItem({ el: h.els[0] }, { kind: 'question', requestId: 'q2' });
    assert.equal(h.bar.classList.contains('rail-by'), false, 'no rail, nothing to leave room for');
  } finally {
    done();
  }
});

test("the settings card's input box is 7rem wide at most, and narrower in a card without room for 7rem", () => {
  const TL = read('media', 'codex-timeline.css');
  assert.equal(value(rule(TL, '.cx-settings-row'), 'grid-template-columns'), 'minmax(0, 1fr) auto auto minmax(0, 7rem)',
    'the last column, the box, shrinks with the card and does not run past its side and under the rail');
  const boxRule = rule(TL, '.cx-settings-effort, .cx-settings-limit');
  assert.equal(value(boxRule, 'width'), '100%', 'the box fills its column');
  assert.equal(value(boxRule, 'min-width'), '0', 'and a select or number box drops its own minimum width');
});
