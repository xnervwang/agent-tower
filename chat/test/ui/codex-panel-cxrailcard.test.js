// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail on the right of a Codex page beside an open request (media/rail-over.js through media/codex-timeline.js,
 * the Codex page's #rail rules in media/codex-chrome.css): a request waits at the log's foot, as wide as the message box
 * and so under the rail's column, right where the rail is centred. The rail stays 4px over the topmost open request, as
 * it stays over the bars over the message box; with no room for it there, the rail is hidden while the request waits,
 * by the rule that hides it on a Claude Code or OpenCode page (claude-row-look.css), and the request keeps the message
 * box's width. A Claude Code or OpenCode page's rail reads the same place from its own sheet. The window step
 * cx-railcard reads the same on a page in a tab and in the side bar, with document.elementFromPoint in the middle of
 * the card's buttons and of the rail's.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const CSS = read('media', 'chat.css');
const CHROME = read('media', 'codex-chrome.css');
/* The sheet's rules without its comments, which may name a class a rule elsewhere keys on. */
const CHROME_RULES = CHROME.replace(/\/\*[\s\S]*?\*\//g, '');
const LOOK = read('media', 'claude-row-look.css');
const { tags } = require('../../src/ui/page-files');

const quoted = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* The declarations of every top-level rule whose selector list is `sel`, one after the other, or null. */
function rule(css, sel) {
  const all = [...String(css || '').matchAll(new RegExp(`(?:^|\\n)${quoted(sel)} \\{\\n([^}]*)\\}`, 'g'))].map((m) => m[1]);
  return all.length ? all.join('') : null;
}
/* The value of `prop` among the declarations `body`, the last one where it is declared again (over lines), or null. */
function value(body, prop) {
  const all = body ? [...body.matchAll(new RegExp(`(?:^|[\\s;])${quoted(prop)}:\\s*([^;]+);`, 'g'))] : [];
  return all.length ? all[all.length - 1][1].replace(/\s+/g, ' ').trim() : null;
}
/* The rail's top on a page whose log part is `h` pixels high, from the expression `top` and the custom properties `vars`
   (pixels; one not given takes its fallback): what the browser resolves it to. */
function resolve(top, h, vars) {
  let s = top;
  for (let i = 0; i < 20 && /var\(/.test(s); i++) {
    s = s.replace(/var\((--[\w-]+)(?:,\s*([^()]*(?:\([^()]*(?:\([^()]*\))*[^()]*\))*[^()]*))?\)/g, (m, name, fb) => (name in vars ? `${vars[name]}px` : (fb !== undefined ? fb : 'NaN')));
  }
  const js = s.replace(/(-?\d+(?:\.\d+)?)%/g, (m, n) => `(${n} * ${h} / 100)`).replace(/(-?\d+(?:\.\d+)?)px/g, '$1')
    .replace(/\bcalc\(/g, '(').replace(/\bmax\(/g, 'Math.max(').replace(/\bmin\(/g, 'Math.min(');
  assert.match(js, /^[\d\s.+\-*/(),Mathmaxin]+$/, `the rail's top resolves to numbers: ${js}`);
  return Function(`return ${js};`)();
}
const CODEX_TOP = () => value(rule(CHROME, 'body[data-agent="Codex"] #rail'), 'top') || value(rule(CSS, '#rail'), 'top');
const RAIL_H = 166;

test("a Codex page's rail ends 4px over an open request at the log's foot, and is placed as before without one", () => {
  const top = CODEX_TOP();
  assert.ok(top, "the Codex page's rail has a top");
  /* A log part 760px high, the bottom bar 133px with its 24px fading strip, the message box's panel 93px. */
  const page = { '--rail-h': RAIL_H, '--fade': 24, '--float-h': 133, '--box-h': 93 };
  const shared = value(rule(CSS, '#rail'), 'top');
  assert.equal(resolve(top, 760, page), resolve(shared, 760, page), "with no request the rail's top is chat.css's");
  for (const ask of [600, 420, 300, 180]) {
    const at = resolve(top, 760, { ...page, '--rail-ask-top': ask });
    assert.ok(at + RAIL_H / 2 <= ask - 4 + 1e-9, `a request starting ${ask}px down: the rail ends 4px over it at the most (its middle at ${at})`);
    assert.ok(at - RAIL_H / 2 >= 4 - 1e-9, `and starts no higher than 4px under the log's top`);
  }
  assert.equal(resolve(top, 760, { ...page, '--rail-ask-top': 700 }), resolve(shared, 760, page), 'a request lower than the rail moves it not at all');
  assert.equal(resolve(top, 760, { ...page, '--rail-ask-top': 120 }) - RAIL_H / 2, 4, 'with no room over the request it stays 4px under the log\'s top');
});

test("a Codex page's rail ends 4px over the bottom bar's top, out of the bar's fading strip, which stands over it; a Claude Code or OpenCode page's goes on into the strip it stands over", () => {
  const top = CODEX_TOP();
  /* The log part 760px high; the bar 420px with its 24px fading strip, cards docked over the message box, its top 340px
     down: tall enough for the bar's term to place the rail. */
  const page = { '--rail-h': RAIL_H, '--fade': 24, '--float-h': 420, '--box-h': 140 };
  const at = resolve(top, 760, page);
  assert.equal(at + RAIL_H / 2, 760 - 420 - 4, "the rail ends 4px over the bar's top");
  assert.equal(value(rule(CSS, '#bottom'), 'z-index'), '20', 'the bar stands over the rail');
  assert.equal(value(rule(CSS, '#rail'), 'z-index'), '6', "on a Codex page, whose sheet leaves the rail's z-index as chat.css has it");
  assert.ok(!/z-index/.test(rule(CHROME, 'body[data-agent="Codex"] #rail') || ''));
  const other = value(rule(LOOK, 'body:not([data-agent="Codex"]) #rail'), 'top');
  assert.equal(resolve(other, 760, { ...page, '--mid-top': 0 }) + RAIL_H / 2, 760 - 420 + 24 - 4,
    "a Claude Code or OpenCode page's rail, drawn over the bar (claude-menu-look.css), ends 4px short of the strip's foot");
});

test("with no room for the rail over it, a Codex page's rail is hidden by the rule of every agent's page, and its request keeps its width; a Claude Code or OpenCode page's rail reads the same place from its own sheet", () => {
  assert.equal(value(rule(LOOK, 'body #rail.rail-by'), 'visibility'), 'hidden', 'the rail with rail-by is hidden, on every agent\'s page');
  const links = tags({ uri: (k, name) => `${k}/${name}` }).styles;
  const at = (f) => links.indexOf(`href="media/${f}"`);
  assert.ok(at('codex-chrome.css') >= 0 && at('claude-row-look.css') > at('codex-chrome.css'), 'the page loads claude-row-look.css, on every agent\'s page alike, after codex-chrome.css');
  assert.ok(!/rail-by/.test(CHROME_RULES), 'codex-chrome.css has no rule of its own for rail-by: no request or bar of a Codex page is narrowed for the rail');
  assert.equal(value(rule(CSS, 'body .permission:not(.settled),\nbody .question:not(.settled)'), 'width'), 'var(--ask-w)', 'an open request takes its width from --ask-w');
  assert.ok(/--ask-w:/.test(rule(CHROME, 'body[data-agent="Codex"]') || ''), "a Codex page's --ask-w is the page's, the same for a request with rail-by");
  const other = value(rule(LOOK, 'body:not([data-agent="Codex"]) #rail'), 'top');
  assert.ok(other && /var\(--rail-ask-top, 100%\)/.test(other), "a Claude Code or OpenCode page's rail reads --rail-ask-top too");
  assert.ok(!/rail-ask-top|rail-by/.test(CSS), 'chat.css, the three pages\' sheet, has neither: each page\'s own sheet places its rail');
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
/* A page with the log part 60px under the window's top, the rail 166px high, and `cards` (each { top, height, in }). */
function stage(cards) {
  const ids = {};
  for (const id of ['log', 'bottom', 'status', 'dock']) ids[id] = { id };
  ids.middle = { id: 'middle', getBoundingClientRect: () => ({ top: 60, bottom: 860, height: 800 }) };
  ids.rail = { id: 'rail', hidden: false, offsetHeight: RAIL_H, style: styleOf(), classList: classes() };
  let rects = 0;
  const els = cards.map((c) => {
    const e = { c, hidden: false, isConnected: true, parentElement: ids[c.in || 'log'], classList: classes([c.kind || 'permission']) };
    e.getBoundingClientRect = () => { rects++; return { top: e.c.top, height: e.c.height, bottom: e.c.top + e.c.height }; };
    return e;
  });
  const observed = new Set();
  let fire = null;
  global.ResizeObserver = class { constructor(cb) { fire = cb; } observe(n) { observed.add(n); } unobserve(n) { observed.delete(n); } disconnect() { observed.clear(); } };
  global.document = {
    addEventListener() {},
    removeEventListener() {},
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (sel) => {
      assert.match(sel, /#log > \.permission:not\(\.settled\)/, 'the open requests in the log are looked for');
      return els.filter((e) => e.isConnected && !e.classList.contains('settled'));
    },
  };
  delete global.requestAnimationFrame;
  return { ids, els, observed, rail: ids.rail, fire: () => fire && fire([]), rects: () => rects };
}
function done() {
  delete global.document;
  delete global.ResizeObserver;
  delete require.cache[require.resolve('../../media/codex-timeline.js')];
}
const timeline = () => {
  delete require.cache[require.resolve('../../media/codex-timeline.js')];
  const CT = require('../../media/codex-timeline.js');
  const el = () => ({ classList: classes(), append() {}, setAttribute() {}, style: styleOf() });
  return CT.create({ el, icon: () => el(), entries: () => [], head: () => null, now: () => 0 });
};

test("an open request writes where it starts on the rail, again as it grows, and the request and the rail take rail-by once the rail has no room over it", () => {
  const s = stage([{ top: 460, height: 240 }]);
  try {
    const t = timeline();
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'permission', requestId: 'p1' });
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '400px', "the request's top, 400px down the log's part");
    assert.equal(card.classList.contains('rail-by'), false, 'with room for the rail over it, the request is not marked');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'nor the rail, which shows');
    assert.ok(s.observed.has(card) && s.observed.has(s.ids.bottom) && s.observed.has(s.ids.log), 'its size, the bottom bar\'s and the log\'s are watched');
    card.c.top = 200;
    card.c.height = 500;
    s.fire();
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '140px');
    assert.equal(card.classList.contains('rail-by'), true, 'less than the rail and 8px over it: the request takes rail-by');
    assert.equal(s.rail.classList.contains('rail-by'), true, 'and so does the rail, which the page hides while the request keeps its width');
    card.c.top = 300;
    s.fire();
    assert.equal(card.classList.contains('rail-by'), false, 'room again (240px): neither is marked');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'the rail shows again');
    card.classList.add('settled');
    t.paintItem({ el: card, railAsk: true }, { kind: 'permission', requestId: 'p1', decision: 'allow' });
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'answered, the rail is placed as without a request');
    assert.equal(s.observed.has(card), false, 'and the request is no longer watched');
    assert.equal(s.rail.classList.contains('rail-by'), false, 'and the rail is not marked');
  } finally {
    done();
  }
});

test('a request answered before the page drew it measures nothing; one over the message box moves the rail but keeps its width', () => {
  const s = stage([{ top: 160, height: 300, in: 'dock', kind: 'question' }]);
  try {
    const t = timeline();
    const settled = { el: { classList: classes(['permission', 'settled']) } };
    t.paintItem(settled, { kind: 'permission', requestId: 'old', decision: 'allow' });
    assert.equal(s.rects(), 0, 'no layout is read for a request of the history');
    const [card] = s.els;
    t.paintItem({ el: card }, { kind: 'question', requestId: 'q1' });
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '100px');
    assert.equal(card.classList.contains('rail-by'), false, 'a card over the message box is as wide as the box always');
  } finally {
    done();
  }
});
