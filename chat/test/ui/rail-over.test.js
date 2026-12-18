// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The rail kept off an open request on every agent's page (media/rail-over.js): the rail's --rail-ask-top is where the
 * topmost open request starts, the figure on a Claude Code request's top edge counted with it; with no room for the rail
 * there the request in the log and the rail take rail-by, and give it up once the request settles. A Codex page's timeline (media/codex-timeline.js) and a Claude Code or
 * OpenCode page's script (media/chat.js) each make one, and the page loads the script before both. A Codex page's
 * suggestion of Approve for me in the message box's place counts as a request there: where the rail reaches past the
 * bottom bar's fading strip, the bar and the rail take rail-by and the rail is hidden. The window step rail-clear reads the rail beside the
 * requests of a Claude Code and an OpenCode page; cx-railcard a Codex page's; cx-wakeup-suggestion the rail beside the
 * suggestion.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RailOver = require('../../media/rail-over.js');
const { SCRIPTS } = require('../../src/ui/page-files');
const CHAT_JS = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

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
/* A page with the log part 60px under the window's top, the rail RAIL_H high, and one open request in the log `top`
   pixels down the window and `height` high, with the figure on its top edge `figure` pixels over it (0 for none). */
function stage(top, height, figure) {
  const ids = { log: { id: 'log' }, bottom: { id: 'bottom', classList: classes() }, status: { id: 'status' } };
  ids.middle = { id: 'middle', getBoundingClientRect: () => rect(60, 800) };
  ids.rail = { id: 'rail', hidden: false, offsetHeight: RAIL_H, style: styleOf(), classList: classes(), getBoundingClientRect: () => rect(300, RAIL_H) };
  const stageEl = { getClientRects: () => (figure ? [1] : []), getBoundingClientRect: () => rect(top - figure, figure) };
  const perch = { classList: classes(['cc-perch']), querySelector: (s) => (s === '.cc-perch-stage' ? stageEl : null) };
  const card = { hidden: false, isConnected: true, parentElement: ids.log, classList: classes(['permission']), previousElementSibling: perch,
    getBoundingClientRect: () => rect(top, height) };
  global.document = { getElementById: (id) => ids[id] || null, querySelectorAll: () => (card.classList.contains('settled') ? [] : [card]) };
  global.getComputedStyle = () => ({ paddingTop: '24px' });
  global.ResizeObserver = class { observe() {} unobserve() {} };
  delete global.requestAnimationFrame;
  return { rail: ids.rail, card };
}
function done() {
  delete global.document;
  delete global.getComputedStyle;
  delete global.ResizeObserver;
}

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

test('with no room for the rail over it the request and the rail take rail-by, and give it up once the request settles', () => {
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
    assert.equal(s.rail.style.getPropertyValue('--rail-ask-top'), '', 'answered, the rail is placed as without a request');
  } finally {
    done();
  }
});

test('a Claude Code or OpenCode page makes its own, a Codex page leaves it to its timeline, and the page loads the script first', () => {
  assert.match(CHAT_JS, /\n {2}const RO = !CT && window\.RailOver \? window\.RailOver\.create\(\) : null;\n/);
  assert.match(CHAT_JS, /\n {4}if \(CT\) CT\.paintItem\(entry, item\);\n {4}else if \(RO && \(item\.kind === 'permission' \|\| item\.kind === 'question' \|\| item\.kind === 'dialog'\)\) RO\.request\(entry\);\n/);
  const at = (f) => SCRIPTS.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('rail-over.js') >= 0, 'the page loads media/rail-over.js');
  assert.ok(at('rail-over.js') < at('codex-timeline.js') && at('rail-over.js') < at('chat.js'), 'before codex-timeline.js and chat.js');
});

/* The elements of `list` a selector list `sel` of `#<parent id> > .<class>` parts, each maybe with :not(.settled),
   picks, in the order of the list. */
function picked(sel, list) {
  const parts = sel.split(',').map((x) => x.trim()).map((x) => /^#([\w-]+) > \.([\w-]+)(:not\(\.settled\))?$/.exec(x));
  assert.ok(parts.every(Boolean), `every part of ${sel} is #<id> > .<class>`);
  return list.filter((c) => parts.some((m) => c.parentElement && c.parentElement.id === m[1] && c.classList.contains(m[2]) && !(m[3] && c.classList.contains('settled'))));
}

test("a Codex page's suggestion of Approve for me in the message box's place counts as a request there: where the rail reaches past the bar's fading strip, the bar and the rail take rail-by", () => {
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
    assert.equal(ids.bottom.classList.contains('rail-by'), true, 'the rail ends at 230, past 200 + the 24px strip less 4px');
    assert.equal(ids.rail.classList.contains('rail-by'), true, 'and the rail, which every agent\'s page hides while it has no room (claude-row-look.css)');
    assert.equal(ids.rail.style.getPropertyValue('--rail-ask-top'), '200px', "the rail is told where the card starts, as for a request in the box's place");
    assert.equal(card.classList.contains('rail-by'), false, 'the card itself is in the bar, not the log');
    card.isConnected = false;
    card.parentElement = null;
    ro.request(entry);
    assert.equal(ids.bottom.classList.contains('rail-by'), false, 'once the card goes');
    assert.equal(ids.rail.classList.contains('rail-by'), false, 'the rail comes back');
    assert.equal(ids.rail.style.getPropertyValue('--rail-ask-top'), '');
    card.isConnected = true;
    card.parentElement = dock;
    barTop = 400;
    ro.request(entry);
    assert.equal(ids.bottom.classList.contains('rail-by'), false, 'with room for the rail over the bar');
    assert.equal(ids.rail.classList.contains('rail-by'), false, 'the rail shows over the card');
  } finally {
    done();
  }
});
