// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the context ring and a request waiting for its answer, on every agent's page (media/dock-yield.js
 * overAsk and `changed`, media/chat.js placeCtxBox): the box is not drawn over the part of a waiting request that shows,
 * whether the request is docked over the message box or in the log, and a box open as a request comes is placed again;
 * the keyboard's focus leaving the ring or the box closes it at once. The window step ring-box-asks reads the same on a
 * Claude Code, a Codex and an OpenCode page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DY = require('../../media/dock-yield.js');
const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');

/* ---- stand-ins: elements with a place, a parent and the overflow their style gives ---- */

function box(id, cls, rect, overflow = 'visible') {
  const e = {
    id, className: cls, hidden: false, parentElement: null, children: [], rect, overflow,
    getBoundingClientRect: () => ({ ...e.rect }),
    getClientRects: () => (e.hidden ? [] : [e.rect]),
    append(...cs) { for (const c of cs) { c.parentElement = e; e.children.push(c); } },
    hasAttribute: (n) => !!(e.attrs && n in e.attrs), setAttribute(n, v) { (e.attrs = e.attrs || {})[n] = v; }, removeAttribute(n) { if (e.attrs) delete e.attrs[n]; },
  };
  e.classList = { contains: (c) => String(e.className).split(/\s+/).includes(c) };
  return e;
}
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
/* A page 700px wide and 830px tall: the log above, the dock with the message box at the bottom. */
function page() {
  const body = box('', 'body', rect(0, 0, 700, 830));
  const log = box('log', '', rect(0, 35, 700, 690), 'auto');
  const dock = box('dock', '', rect(0, 690, 700, 830));
  const composer = box('composer', '', rect(16, 740, 684, 815));
  body.append(log, dock);
  dock.append(composer);
  const all = (n) => [n, ...n.children.flatMap(all)];
  const doc = {
    body, documentElement: null,
    defaultView: { getComputedStyle: (n) => ({ overflowX: n.overflow, overflowY: n.overflow }) },
    getElementById: (id) => all(body).find((n) => n.id === id) || null,
    /* The parts of ASKS these stand-ins hold: "#log > .permission:not(.settled)" and the like. */
    querySelectorAll: (sel) => {
      const parts = sel.split(/,\s*/).map((p) => /^#([\w-]+) > (?:#([\w-]+)|\.([\w-]+)((?::not\(\.[\w-]+\))*))$/.exec(p.trim())).filter(Boolean);
      return all(body).filter((n) => parts.some((m) => n.parentElement && n.parentElement.id === m[1]
        && (m[2] ? n.id === m[2] : n.classList.contains(m[3]) && [...(m[4] || '').matchAll(/:not\(\.([\w-]+)\)/g)].every((x) => !n.classList.contains(x[1])))));
    },
  };
  return { body, log, dock, composer, doc };
}

test('the box over the ring is over a request docked over the message box, and not once it is answered or hidden', () => {
  const p = page();
  const ask = box('', 'permission q-approval docked', rect(16, 488, 684, 733));
  p.dock.children.unshift(ask);
  ask.parentElement = p.dock;
  /* The box as the page places it over the ring, 8px above the message box. */
  const over = rect(12, 624, 364, 732);
  assert.equal(DY.overAsk(p.doc, over), true, 'over the approval\'s No and its words box');
  assert.equal(DY.overAsk(p.doc, rect(12, 400, 364, 488)), false, 'a place that only touches the request\'s top edge is not over it');
  ask.className = 'permission q-approval docked settled';
  assert.equal(DY.overAsk(p.doc, over), false, 'answered, the request does not count');
  ask.className = 'question cc-ask docked';
  assert.equal(DY.overAsk(p.doc, over), true, 'a question docked over the box counts');
  ask.hidden = true;
  assert.equal(DY.overAsk(p.doc, over), false, 'a request held back out of sight does not');
  assert.equal(DY.overAsk(p.doc, null), false);
  assert.equal(DY.overAsk(null, over), false);
});

test('in the log only the part of a request that shows counts: the log cuts what is scrolled out of it', () => {
  const p = page();
  /* An approval at the log's end, its lower part under the log's bottom edge, out of sight behind the dock. */
  const ask = box('', 'permission', rect(16, 600, 684, 900));
  p.log.append(ask);
  assert.deepEqual(DY.shownRect(p.doc, ask), { left: 16, top: 600, right: 684, bottom: 690 }, 'it shows down to the log\'s bottom edge');
  assert.equal(DY.overAsk(p.doc, rect(12, 700, 364, 732)), false, 'a box under the log\'s edge is over none of it that shows');
  assert.equal(DY.overAsk(p.doc, rect(12, 624, 364, 732)), true, 'a box reaching into the log is');
  ask.rect = rect(16, 700, 684, 900);
  assert.equal(DY.shownRect(p.doc, ask), null, 'scrolled wholly out of the log, none of it shows');
  assert.equal(DY.overAsk(p.doc, rect(12, 624, 364, 732)), false);
});

test('changed(on) is told when the mark comes and when it goes, not on every change', () => {
  const p = page();
  let fire = null;
  global.MutationObserver = class { constructor(cb) { fire = cb; } observe() {} disconnect() {} };
  try {
    const told = [];
    DY.create({ doc: p.doc, dock: p.dock, log: p.log, changed: (on) => told.push(on) });
    assert.deepEqual(told, [], 'nothing waits as it starts');
    const ask = box('', 'permission', rect(16, 600, 684, 680));
    p.log.append(ask);
    fire([]);
    fire([]);
    assert.deepEqual(told, [true], 'once as a request comes');
    ask.className = 'permission settled';
    fire([]);
    assert.deepEqual(told, [true, false], 'once as it is answered');
  } finally {
    delete global.MutationObserver;
  }
});

test('the page closes the box where it would cover a request, on every page, and places an open one again as a request comes', () => {
  const place = /function placeCtxBox\(\) \{[\s\S]*?\n {2}\}\n/.exec(PAGE);
  assert.ok(place, 'placeCtxBox');
  assert.equal((place[0].match(/yieldCtxBox\(\);/g) || []).length, 2, 'both where a Codex page places its box and where the others place theirs');
  assert.match(PAGE, /function yieldCtxBox\(\) \{\n {4}if \(!ctxBox\.hidden && DY && DY\.overAsk\(document, ctxBox\.getBoundingClientRect\(\)\)\) closeCtxBox\(\);\n {2}\}/);
  assert.match(PAGE, /const DY = window\.DockYield \|\| null;\n {2}if \(DY\) DY\.create\(\{ doc: document, dock, log: \$\('log'\), changed: \(on\) => \{ if \(asksChanged\) asksChanged\(on\); \} \}\);/);
  assert.match(PAGE, /asksChanged = \(on\) => \{ if \(on && !ctxBox\.hidden\) placeCtxBox\(\); \};/);
});

test('the keyboard\'s focus leaving the ring or the box closes it at once, unless it goes to the other or the pointer is on them', () => {
  const blur = /const blurCtxBox = \(e\) => \{[\s\S]*?\n {2}\};/.exec(PAGE);
  assert.ok(blur, 'blurCtxBox');
  assert.match(blur[0], /if \(to && \(to === ring \|\| ctxBox\.contains\(to\)\)\) return;/);
  assert.match(blur[0], /if \(ctxPinned \|\| ring\.matches\(':hover'\) \|\| ctxBox\.matches\(':hover'\)\) \{ leaveCtxBox\(\); return; \}\n {4}closeCtxBox\(\);/);
  assert.match(PAGE, /ring\.addEventListener\('blur', blurCtxBox\);/);
  assert.match(PAGE, /ctxBox\.addEventListener\('focusout', blurCtxBox\);/);
  assert.doesNotMatch(PAGE, /ring\.addEventListener\('blur', leaveCtxBox\)/, 'not after the pointer\'s 200ms');
});
