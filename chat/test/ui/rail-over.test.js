// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail kept off an open request on every agent's page (media/rail-over.js): the rail's --rail-ask-top is where the
 * topmost open request starts, the figure on a Claude Code request's top edge counted with it while it is drawn; with
 * no room for the rail there the request in the log and the rail get the rail-by class, and lose it once the request
 * settles or the window grows. At a scale that is not a whole number (0.6944, a window zoomed out to 1.44 CSS pixels to
 * a screen pixel; 1.25) the room is the layout's own CSS pixels, the rail's height a fraction off its whole pixels, and
 * the rail is given a whole screen pixel at or above the request. A Codex page's timeline (media/codex-timeline.js) and
 * a Claude Code or OpenCode page's script (media/chat.js) each make one, and the page loads the script before both. A
 * Codex page's Approve for me suggestion, shown in place of the message box, counts as a request there: where the rail
 * reaches past the bottom bar's fading strip, the bar and the rail get the rail-by class and the rail is hidden. With no
 * request at all, a rail that reaches that far, in a window too short for it, would stand over the message box and its
 * buttons: it gets the rail-by class too, measured as the page draws a view and as the sizes change. The
 * window step rail-clear reads the rail beside the requests of a Claude Code and an OpenCode page; cx-railcard a Codex
 * page's; cx-wakeup-suggestion the rail beside the suggestion.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RailOver = require('../../media/rail-over.js');
const { SCRIPTS } = require('../../src/ui/page-files');
const chatText = require('./page-text');
const CHAT_JS = chatText.script();

const RAIL_H = 166;
function classes(list = []) {
  const set = new Set(list);
  return { contains: (c) => set.has(c), add: (c) => set.add(c), remove: (c) => set.delete(c), toggle: (c, on) => { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; } };
}
function styleOf() {
  const props = new Map();
  return { getPropertyValue: (n) => props.get(n) || '', setProperty: (n, v) => props.set(n, String(v)), removeProperty: (n) => props.delete(n) };
}
const rect = (top, height) => ({ top, height, bottom: top + height });
/* A page with the log part `mid` pixels under the window's top (60 by default), the rail `railH` high as laid out
   (RAIL_H by default, offsetHeight rounding it), and one open request in the log `top` pixels down the window and
   `height` high, with the figure on its top edge `figure` pixels above it (0 for none), hidden as claude-perch.css hides
   it while `hidden` is set; drawn at `scale` screen pixels to a CSS pixel (devicePixelRatio). `at` moves the request,
   `fire` sends a size change, `scroll` the log's scroll, and `shown` a change of one of the figure's attributes, to the
   page's observers. */
function stage(top, height, figure, { mid = 60, railH = RAIL_H, scale, hidden = false } = {}) {
  const at = { top, height, hidden };
  const scrolls = [];
  /* The bar at the window's foot, far under the rail. */
  const ids = { log: { id: 'log', addEventListener: (type, f) => { if (type === 'scroll') scrolls.push(f); } }, dock: { id: 'dock' },
    bottom: { id: 'bottom', classList: classes(), getBoundingClientRect: () => rect(800, 60) }, status: { id: 'status' } };
  ids.middle = { id: 'middle', getBoundingClientRect: () => rect(mid, 800) };
  ids.rail = { id: 'rail', hidden: false, offsetHeight: Math.round(railH), style: styleOf(), classList: classes(), getBoundingClientRect: () => rect(300, railH) };
  const stageEl = { classList: classes(['cc-perch-stage']), getClientRects: () => (figure ? [1] : []), getBoundingClientRect: () => rect(at.top - figure, figure) };
  const perch = { classList: classes(['cc-perch']), querySelector: (s) => (s === '.cc-perch-stage' ? stageEl : null) };
  const card = { hidden: false, isConnected: true, parentElement: ids.log, classList: classes(['permission']), previousElementSibling: perch,
    getBoundingClientRect: () => rect(at.top, at.height) };
  const body = { id: 'body' };
  global.document = { body, getElementById: (id) => ids[id] || null, querySelectorAll: () => (card.classList.contains('settled') ? [] : [card]) };
  global.getComputedStyle = (e) => ({ paddingTop: '24px', visibility: e === stageEl && at.hidden ? 'hidden' : 'visible' });
  const sizes = [];
  const figures = [];
  global.ResizeObserver = class { constructor(cb) { sizes.push(cb); } observe() {} unobserve() {} };
  global.MutationObserver = class { constructor(cb) { this.cb = cb; figures.push(this); } observe(n, o) { (this.on = this.on || []).push([n, o]); } };
  if (scale) global.devicePixelRatio = scale;
  delete global.requestAnimationFrame;
  return {
    rail: ids.rail, card, stage: stageEl, perch, ids, body, at, figures,
    fire: () => { for (const cb of sizes) cb([]); },
    scroll: () => { for (const f of scrolls) f(); },
    shown: (target) => { for (const m of figures) m.cb([{ type: 'attributes', target }]); },
  };
}
function done() {
  delete global.document;
  delete global.getComputedStyle;
  delete global.ResizeObserver;
  delete global.MutationObserver;
  delete global.devicePixelRatio;
}
/* Where the request starts for the rail, as --rail-ask-top gives it. */
const askTop = (s) => parseFloat(s.rail.style.getPropertyValue('--rail-ask-top'));

test('the rail is told where the request starts, the figure on its top edge counted with it', () => {
  for (const [figure, want] of [[0, '400px'], [27, '373px']]) {
    const s = stage(460, 240, figure);
    try {
      const ro = RailOver.create();
      ro.request({ el: s.card });
      assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), want, `a figure ${figure}px over the request`);
      assert.equal(s.card.classList.contains('rail-by'), false, 'with room for the rail over it the request keeps the message box\'s width');
      assert.equal(s.rail.classList.contains('rail-by'), false, 'and the rail shows');
    } finally {
      done();
    }
  }
});

test('a request the log scrolls, as one a queued message comes after is pushed up as the log follows its end, is measured again, and no size changes for that', () => {
  const s = stage(460, 240, 0);
  try {
    const ro = RailOver.create();
    ro.request({ el: s.card });
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '400px');
    s.at.top = 380;
    s.scroll();
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '320px', 'the rail is given the request\'s new place');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'with room still over it');
    s.at.top = 200;
    s.scroll();
    assert.equal(s.card.classList.contains('rail-by'), true, 'scrolled up past the room for the rail, the request and the rail take rail-by');
    assert.equal(s.rail.classList.contains('rail-by'), true);
  } finally {
    done();
  }
});

test('a request in the log scrolled out above the log\'s top, all of it, does not count, and the rail shows', () => {
  const s = stage(460, 240, 0);
  try {
    const ro = RailOver.create();
    ro.request({ el: s.card });
    s.at.top = 100;
    s.scroll();
    assert.equal(s.rail.classList.contains('rail-by'), true, 'partly in sight high up: no room for the rail');
    s.at.top = -200;
    s.scroll();
    assert.equal(s.rail.classList.contains('rail-by'), false, 'all of it above the log\'s top: the rail, below it, shows');
    assert.equal(s.card.classList.contains('rail-by'), false);
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'and is placed as with no request');
    s.at.top = 460;
    s.scroll();
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '400px', 'scrolled back into sight, it counts again');
  } finally {
    done();
  }
});

test('with no room for the rail over it the request and the rail get the rail-by class, and lose it once the request settles', () => {
  const s = stage(200, 500, 27);
  try {
    const ro = RailOver.create();
    const entry = { el: s.card };
    ro.request(entry);
    assert.equal(s.card.classList.contains('rail-by'), true, '113px over the figure, less than the rail and 8px');
    assert.equal(s.rail.classList.contains('rail-by'), true, 'the rail too, which every agent\'s page hides (claude-row-look.css)');
    s.card.classList.add('settled');
    ro.request(entry);
    assert.equal(s.card.classList.contains('rail-by'), false);
    assert.equal(s.rail.classList.contains('rail-by'), false, 'the rail comes back');
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'once the request is answered, the rail is placed as with no request');
  } finally {
    done();
  }
});

for (const scale of [0.6944, 1.25]) {
  /* A screen pixel in CSS pixels, and the rail's height laid on whole screen pixels at this scale: 165.6 at 0.6944,
     166.4 at 1.25, both 166 to offsetHeight. */
  const dot = 1 / scale;
  const railH = Math.round(RAIL_H * scale) / scale;
  const mid = 35.4;

  test(`at a scale of ${scale} the rail shows when the request starts at least the rail's height plus 8px down, and is hidden when it starts higher`, () => {
    for (const [room, by] of [[railH + 8, false], [railH + 8 + dot / 3, false], [railH + 8 - 0.05, true], [railH + 8 - dot, true]]) {
      const s = stage(mid + room, 240, 0, { mid, railH, scale });
      try {
        RailOver.create().request({ el: s.card });
        assert.equal(s.rail.classList.contains('rail-by'), by, `${room.toFixed(2)}px down the log's part, the rail ${by ? 'hidden' : 'shown'} for its ${railH.toFixed(2)}px laid out`);
        assert.equal(s.card.classList.contains('rail-by'), by, 'and the request with it');
        const at = askTop(s);
        assert.ok(at <= room + 1e-6 && at > room - dot - 1e-6, `the rail is given ${at}px, at most a screen pixel over where the request starts (${room.toFixed(3)}px)`);
        assert.ok(Math.abs(at * scale - Math.round(at * scale)) < 0.01, `${at}px is a whole number of screen pixels`);
      } finally {
        done();
      }
    }
  });

  test(`at a scale of ${scale} the rail comes back as the window grows tall again, and once the request is answered`, () => {
    const s = stage(mid + 150, 300, 0, { mid, railH, scale });
    try {
      const ro = RailOver.create();
      const entry = { el: s.card };
      ro.request(entry);
      assert.equal(s.rail.classList.contains('rail-by'), true, 'in the short window, 150px down, the rail has no room');
      s.at.top = mid + 380.6;
      s.fire();
      assert.equal(s.rail.classList.contains('rail-by'), false, 'the window tall again, the request 380.6px down: the rail is back');
      assert.equal(s.card.classList.contains('rail-by'), false);
      assert.ok(askTop(s) <= 380.6 + 1e-6 && askTop(s) > 380.6 - dot, 'over the request where it now starts');
      s.at.top = mid + 150;
      s.fire();
      assert.equal(s.rail.classList.contains('rail-by'), true, 'the window short again: the rail hidden again');
      s.card.classList.add('settled');
      ro.request(entry);
      assert.equal(s.rail.classList.contains('rail-by'), false, 'the request answered: the rail is back');
      assert.equal(s.card.classList.contains('rail-by'), false);
      assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'and placed as without a request');
    } finally {
      done();
    }
  });

  test(`at a scale of ${scale} a figure the page does not draw leaves the request's own top, and the rail is measured again as it shows or hides`, () => {
    /* 190.2px down, room enough for the rail over the request itself but not over a 27px figure on it. */
    const s = stage(mid + 190.2, 240, 27, { mid, railH, scale, hidden: true });
    try {
      RailOver.create().request({ el: s.card });
      assert.equal(s.rail.classList.contains('rail-by'), false, 'the figure hidden (data-off, a page under 600px): the rail shows over the request');
      assert.ok(askTop(s) <= 190.2 + 1e-6 && askTop(s) > 190.2 - dot, `given where the request starts, ${askTop(s)}px`);
      const watched = s.figures.flatMap((m) => m.on || []);
      for (const id of ['log', 'dock']) {
        const w = watched.find(([n]) => n === s.ids[id]);
        assert.ok(w && w[1].subtree && w[1].attributeFilter.includes('data-off') && w[1].attributeFilter.includes('data-cut'), `the figures in #${id} are watched as they are drawn or hidden`);
      }
      assert.ok(watched.some(([n, o]) => n === s.body && o.attributeFilter.includes('class')), 'and the theme, a high contrast one hiding them');
      s.at.hidden = false;
      s.shown(s.stage);
      assert.equal(s.rail.classList.contains('rail-by'), true, 'the figure drawn: 163.2px over it, the rail hides');
      assert.ok(askTop(s) <= 163.2 + 1e-6 && askTop(s) > 163.2 - dot, "and is given the figure's top");
      s.at.hidden = true;
      s.shown(s.perch);
      assert.equal(s.rail.classList.contains('rail-by'), false, 'hidden again: the rail is back');
      s.shown({ classList: classes(['cc-perch-box']) });
      assert.equal(s.rail.classList.contains('rail-by'), false, "a change to another part's attribute makes no new measurement");
    } finally {
      done();
    }
  });
}

test('a Claude Code or OpenCode page creates its own RailOver, a Codex page leaves that to its timeline, and the page loads media/rail-over.js before both', () => {
  assert.match(CHAT_JS, /\n {2}const RO = !CT && window\.RailOver \? window\.RailOver\.create\(\) : null;\n/);
  assert.match(CHAT_JS, /\n {4}if \(CT\) CT\.paintItem\(entry, item\);\n {4}else if \(RO && \(item\.kind === 'permission' \|\| item\.kind === 'question' \|\| item\.kind === 'dialog'\)\) RO\.request\(entry\);\n/);
  const at = (f) => SCRIPTS.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('rail-over.js') >= 0, 'the page loads media/rail-over.js');
  assert.ok(at('rail-over.js') < at('codex-timeline.js') && at('rail-over.js') < at('chat.js'), 'before codex-timeline.js and chat.js');
});

/* The elements of `list` that the selector list `sel` picks, in the order of `list`; each selector in it is
   `#<parent id> > .<class>`, maybe with :not(.settled). */
function picked(sel, list) {
  const parts = sel.split(',').map((x) => x.trim()).map((x) => /^#([\w-]+) > \.([\w-]+)(:not\(\.settled\))?$/.exec(x));
  assert.ok(parts.every(Boolean), `every part of ${sel} is #<id> > .<class>`);
  return list.filter((c) => parts.some((m) => c.parentElement && c.parentElement.id === m[1] && c.classList.contains(m[2]) && !(m[3] && c.classList.contains('settled'))));
}

test('the open requests are looked for among the children of the log and the dock, not through the whole page', () => {
  assert.deepEqual([...RailOver.PARENTS], ['log', 'dock'], 'every part of the list starts at the log or the dock');
  const log = { id: 'log', children: [] };
  const dock = { id: 'dock', children: [] };
  const el = (parent, list) => { const e = { parentElement: parent, classList: classes(list) }; e.matches = (sel) => picked(sel, [e]).length === 1; parent.children.push(e); return e; };
  for (let i = 0; i < 500; i++) el(log, [i % 2 ? 'msg' : 'tool']);
  el(log, ['permission', 'settled']);
  const open = el(log, ['permission']);
  const asked = el(log, ['question']);
  const nudge = el(dock, ['cx-nudge-card']);
  el(dock, ['composer']);
  let scans = 0;
  const doc = { getElementById: (id) => ({ log, dock })[id] || null, querySelectorAll: (sel) => { scans++; return picked(sel, [...(log.children || []), ...(dock.children || [])]); } };
  assert.deepEqual(RailOver.asksIn(doc), [open, asked, nudge], 'the open request and question in the log, the suggestion in the dock');
  assert.equal(scans, 0, 'the page itself is not searched');
  delete dock.children;
  assert.deepEqual(RailOver.asksIn(doc), [open, asked], 'where a parent\'s children cannot be read, the page is searched as before');
  assert.equal(scans, 1);
  dock.children = [];
  delete open.matches;
  RailOver.asksIn(doc);
  assert.equal(scans, 2, 'and where a child cannot be matched');
});

test("a Codex page's Approve for me suggestion, shown in place of the message box, counts as a request for the rail: where the rail reaches past the bar's fading strip, the bar and the rail get the rail-by class", () => {
  const dock = { id: 'dock' };
  const ids = { log: { id: 'log' }, status: { id: 'status' }, dock };
  let barTop = 400;
  ids.bottom = { id: 'bottom', classList: classes(), getBoundingClientRect: () => rect(barTop, 860 - barTop) };
  ids.middle = { id: 'middle', getBoundingClientRect: () => rect(60, 800) };
  /* The rail as the page places it with no room under the log's top: from 64 down, past the bar's top. */
  ids.rail = { id: 'rail', hidden: false, offsetHeight: RAIL_H, style: styleOf(), classList: classes(), getBoundingClientRect: () => rect(64, RAIL_H) };
  const card = { hidden: false, isConnected: true, parentElement: dock, classList: classes(['cx-nudge-card']), previousElementSibling: null,
    getBoundingClientRect: () => rect(barTop + 60, 200) };
  global.document = { getElementById: (id) => ids[id] || null, querySelectorAll: (sel) => picked(sel, card.isConnected ? [card] : []) };
  global.getComputedStyle = () => ({ paddingTop: '24px' });
  global.ResizeObserver = class { observe() {} unobserve() {} };
  delete global.requestAnimationFrame;
  try {
    const ro = RailOver.create();
    const entry = { el: card };
    barTop = 200;
    ro.request(entry);
    assert.equal(ids.bottom.classList.contains('rail-by'), true, 'the rail ends at 230, beyond 200 plus the 24px strip minus the 4px margin');
    assert.equal(ids.rail.classList.contains('rail-by'), true, 'and the rail, which every agent\'s page hides while it has no room (claude-row-look.css)');
    assert.equal(ids.rail.style.getPropertyValue('--rail-ask-top'), '200px', "the rail is told where the bar starts, as for a request in the box's place");
    assert.equal(card.classList.contains('rail-by'), false, 'the card itself is in the bar, not the log');
    card.isConnected = false;
    card.parentElement = null;
    ro.request(entry);
    assert.equal(ids.bottom.classList.contains('rail-by'), false, 'once the card goes');
    assert.equal(ids.rail.classList.contains('rail-by'), true, 'the rail stays hidden: with no request it still reaches past the bar, over the message box');
    assert.equal(ids.rail.style.getPropertyValue('--rail-ask-top'), '');
    card.isConnected = true;
    card.parentElement = dock;
    barTop = 400;
    ro.request(entry);
    assert.equal(ids.bottom.classList.contains('rail-by'), false, 'with room for the rail over the bar');
    assert.equal(ids.rail.classList.contains('rail-by'), false, 'the rail shows over the card');
    card.isConnected = false;
    card.parentElement = null;
    ro.request(entry);
    assert.equal(ids.rail.classList.contains('rail-by'), false, 'and with the card gone, the rail has room over the bar');
  } finally {
    done();
  }
});

test('with no open request a rail that would reach the message box, in a window too short for it, is hidden, measured as the page draws a view and as sizes change', () => {
  for (const [what, railZ, fade] of [['the rail over the bar, as on a Claude Code or OpenCode page', '21', 24], ['the bar over the rail, as on a Codex page', '6', 0]]) {
    const ids = { log: { id: 'log', children: [], addEventListener() {} }, dock: { id: 'dock', children: [] }, status: { id: 'status' } };
    let barTop = 200;
    ids.bottom = { id: 'bottom', classList: classes(), getBoundingClientRect: () => rect(barTop, 860 - barTop) };
    ids.middle = { id: 'middle', getBoundingClientRect: () => rect(60, 800) };
    /* The rail as the page places it with no room under the log's top: from 64 down to 230. */
    ids.rail = { id: 'rail', hidden: false, offsetHeight: RAIL_H, style: styleOf(), classList: classes(), getBoundingClientRect: () => rect(64, RAIL_H) };
    global.document = { getElementById: (id) => ids[id] || null, querySelectorAll: () => [] };
    global.getComputedStyle = (e) => ({ paddingTop: '24px', zIndex: e === ids.rail ? railZ : '20' });
    const sizes = [];
    global.ResizeObserver = class { constructor(cb) { sizes.push(cb); } observe() {} unobserve() {} };
    delete global.requestAnimationFrame;
    try {
      const ro = RailOver.create();
      ro.measure();
      assert.equal(ids.rail.classList.contains('rail-by'), true, `${what}: the rail ends at 230, past the bar's top at 200 and ${fade}px of its strip less 4px`);
      assert.equal(ids.bottom.classList.contains('rail-by'), false, `${what}: the bar, which holds no request, is not marked`);
      assert.equal(ids.rail.style.getPropertyValue('--rail-ask-top'), '', `${what}: no request to stand over`);
      assert.ok(sizes.length > 0, `${what}: the sizes are watched with no request`);
      barTop = 400;
      for (const cb of sizes) cb([]);
      assert.equal(ids.rail.classList.contains('rail-by'), false, `${what}: the window grown, the rail shows again`);
      barTop = 230 - fade + 4;
      for (const cb of sizes) cb([]);
      assert.equal(ids.rail.classList.contains('rail-by'), false, `${what}: still shown where it ends 4px short of the ${fade ? "strip's foot" : "bar's top"}`);
      barTop -= 1;
      for (const cb of sizes) cb([]);
      assert.equal(ids.rail.classList.contains('rail-by'), true, `${what}: hidden a pixel past that`);
    } finally {
      done();
    }
  }
});
