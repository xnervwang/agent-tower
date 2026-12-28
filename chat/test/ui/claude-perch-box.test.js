// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On an empty Claude Code conversation, the page draws a figure on the message box to match the Claude Code panel. The
 * page uses the panel's frames, 24 by 16 of the figure's own pixels. The figure is 8 cells high and sits on the top
 * edge of the box, 20px from the right edge, including in a high contrast theme. The page paints the figure with the
 * line above the box (paintBox and player in media/claude-perch.js, media/claude-perch.css, and
 * media/claude-permission-mode.js). The figure greets 1.6s after it appears. After a minute of focus without input, it
 * sleeps with a z above its head. A press wakes it. With reduced motion, the figure stays still. A request card's
 * figure takes its place. The test advances the clock that drives the timers.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { colour, resolve } = require('./palette');
const P = require('../../media/claude-perch.js');
const M = require('../../media/claude-permission-mode.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-perch.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const B = 'body[data-agent="Claude Code"]';
function rule(selector) {
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim().replace(/\s+/g, ' ') !== selector) continue;
    const out = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim().replace(/\s+/g, ' '); }
    return out;
  }
  return null;
}

/* A clock for the player's timers: set and clear them, and run(ms) advances it, firing due timers in order. */
function clock() {
  let now = 0, seq = 0;
  const due = new Map();
  return {
    set: (fn, ms) => { const id = ++seq; due.set(id, { at: now + Math.max(0, ms), fn }); return id; },
    clear: (id) => { due.delete(id); },
    run(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of due) if (t.at <= end && (!next || t.at < next[1].at || (t.at === next[1].at && id < next[0]))) next = [id, t];
        if (!next) break;
        due.delete(next[0]);
        now = next[1].at;
        next[1].fn();
      }
      now = end;
    },
    get now() { return now; },
  };
}
/* A page small enough for the figure: elements with attributes, children, listeners and a box. */
function fakePage({ focused = true, reduced = false } = {}) {
  const listeners = new Map();
  const on = (map) => (type, fn) => { if (!map.has(type)) map.set(type, new Set()); map.get(type).add(fn); };
  const off = (map) => (type, fn) => { if (map.has(type)) map.get(type).delete(fn); };
  const fire = (map, type, e = {}) => { for (const fn of [...(map.get(type) || [])]) fn({ preventDefault() { e.prevented = true; }, ...e }); return e; };
  function el(tag) {
    const own = new Map();
    const e = {
      tagName: tag, attrs: {}, children: [], parentNode: null, dataset: {}, rect: { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 },
      style: { props: {}, setProperty(k, v) { this.props[k] = v; }, getPropertyValue(k) { return this.props[k] || ''; } },
      classList: { has: new Set(), contains(c) { return this.has.has(c) || (e.attrs.class || '').split(' ').includes(c); } },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      hasAttribute(k) { return k in this.attrs; }, removeAttribute(k) { delete this.attrs[k]; },
      toggleAttribute(k, v) { if (v) this.attrs[k] = ''; else delete this.attrs[k]; return !!v; },
      append(...c) { for (const x of c) { if (x.parentNode) x.remove(); x.parentNode = e; e.children.push(x); } },
      prepend(...c) { for (const x of c.reverse()) { if (x.parentNode) x.remove(); x.parentNode = e; e.children.unshift(x); } },
      remove() { if (e.parentNode) { const s = e.parentNode.children; s.splice(s.indexOf(e), 1); e.parentNode = null; } },
      querySelectorAll(sel) { const out = []; const walk = (n) => { for (const c of n.children) { if (c.tagName === sel) out.push(c); walk(c); } }; walk(e); return out; },
      getBoundingClientRect() { return e.rect; },
      hidden: false,
      getClientRects() { return e.hidden ? [] : [e.rect]; },
      get previousElementSibling() { const s = e.parentNode ? e.parentNode.children : []; const i = s.indexOf(e); return i > 0 ? s[i - 1] : null; },
      addEventListener: on(own), removeEventListener: off(own), fire: (t, x) => fire(own, t, x),
      get isConnected() { let n = e; while (n.parentNode) n = n.parentNode; return n === doc.body; },
      set className(v) { e.attrs.class = v; }, get className() { return e.attrs.class || ''; },
    };
    return e;
  }
  const win = { devicePixelRatio: 1, addEventListener: on(listeners), removeEventListener: off(listeners), setTimeout, clearTimeout,
    matchMedia: () => ({ matches: reduced }) };
  const doc = { defaultView: win, createElement: el, createElementNS: (ns, tag) => el(tag), hasFocus: () => focused, ids: {},
    getElementById(id) { return this.ids[id] || null; } };
  doc.body = el('body');
  const log = el('div'); log.rect = { top: 35, bottom: 700 }; doc.ids.log = log; doc.body.append(log);
  const dock = el('div'); dock.rect = { top: 760, left: 10, right: 1230, bottom: 880 }; dock.clientTop = 0; dock.clientLeft = 0; dock.clientWidth = 1220; doc.body.append(dock);
  const box = el('form'); box.rect = { top: 770, left: 16, right: 1226, bottom: 880 }; dock.append(box);
  /* The figure is laid out in the dock, as on the page (the message box is not positioned). */
  const prepend = box.prepend;
  box.prepend = (...c) => { prepend(...c); for (const x of c) x.offsetParent = dock; };
  return { doc, win, box, log, fire: (t, x) => fire(listeners, t, x), focus: (v) => { focused = v; } };
}
const dOf = (svg) => svg.querySelectorAll('path').map((p) => p.getAttribute('d'));

test('the box figure uses the panel\'s 45 frames: a body, a shade, eyes and what is drawn around it, on the figure\'s own pixel grid', () => {
  assert.equal(P.BOX_FRAMES.length, 45);
  for (const f of P.BOX_FRAMES) {
    assert.equal(f.length, 4);
    for (const d of f) assert.match(d, /^(M-?\d+ -?\d+h\d+v\d+h-\d+z)*$/, 'rectangles only');
  }
  assert.match(P.BOX_FRAMES[0][0], /^M4 0h16v2h-16z/, 'standing, its head at the top of its 16 rows');
  assert.equal(P.BOX_FRAMES[0][2], 'M6 2h2v2h-2zM16 2h2v2h-2z', 'two eyes of 2 by 2');
  for (const s of [P.GREET, P.SLEEP, P.WAKE]) for (const [f, n] of s) { assert.ok(f >= 0 && f < 45); assert.ok(n > 0); }
  assert.deepEqual(P.GREET[0], [0, 4]);
  assert.deepEqual(P.SLEEP.slice(0, 4).map((x) => x[0]), [0, 20, 21, 22], 'it lies down before it sleeps');
  for (const [f] of P.SLEEP.slice(P.SLEEP_LOOP)) assert.ok(P.BOX_FRAMES[f][3] !== '' && /M\d+ -\d+/.test(P.BOX_FRAMES[f][3]), 'a z over its head while it sleeps');
  assert.deepEqual(P.WAKE[P.WAKE.length - 1], [0, 7], 'it wakes back to standing');
  assert.equal(P.GREET_AFTER, 1600);
  assert.equal(P.SLEEP_AFTER, 60000);
  assert.equal(P.SLEEP_FOR, 120000);
});

test('it greets 1.6s after it appears, sleeps after a minute with nothing pressed, and wakes on the next press', () => {
  const pg = fakePage();
  const c = clock();
  const { svg } = P.makeBox(pg.doc);
  const p = P.player(svg, pg.doc, { timers: c });
  assert.deepEqual(dOf(svg), P.BOX_FRAMES[0], 'standing');
  c.run(1599);
  assert.equal(p.now().seq, '');
  c.run(1);
  assert.equal(p.now().seq, 'greet');
  const greetMs = P.GREET.reduce((a, [, n]) => a + n, 0) * 1000 / 12;
  c.run(greetMs + 1);
  assert.equal(p.now().seq, '', 'back to standing after its greeting');
  assert.deepEqual(dOf(svg), P.BOX_FRAMES[0]);
  c.run(60000 - c.now - 1);
  assert.equal(p.now().seq, '', 'awake until a minute has gone');
  c.run(1);
  assert.equal(p.now().seq, 'sleep');
  c.run(1000 / 12 * 4 + 1);
  assert.deepEqual(dOf(svg), P.BOX_FRAMES[20], 'lying down');
  c.run(5000);
  assert.equal(p.now().seq, 'sleep');
  assert.ok(p.now().at >= P.SLEEP_LOOP, 'sleeping over and over');
  pg.fire('pointerdown');
  assert.equal(p.now().seq, 'wake');
  const wakeMs = P.WAKE.reduce((a, [, n]) => a + n, 0) * 1000 / 12;
  c.run(wakeMs + 1);
  assert.equal(p.now().seq, '', 'awake and standing');
  assert.deepEqual(dOf(svg), P.BOX_FRAMES[0]);
  pg.fire('keydown');
  c.run(59000);
  assert.equal(p.now().seq, '', 'a key starts the minute again');
  c.run(1001);
  assert.equal(p.now().seq, 'sleep');
  c.run(120000 + 1000);
  assert.equal(p.now().held, true, 'after two more minutes it stays on its last frame');
  const last = dOf(svg).join();
  c.run(5000);
  assert.equal(dOf(svg).join(), last);
  p.end();
  assert.deepEqual(dOf(svg), P.BOX_FRAMES[0]);
});

test('it does not fall asleep while the page is not focused, and a click on it greets without taking the focus', () => {
  const pg = fakePage({ focused: false });
  const c = clock();
  const { svg } = P.makeBox(pg.doc);
  const p = P.player(svg, pg.doc, { timers: c });
  c.run(200000);
  assert.equal(p.now().seq, '');
  const down = svg.fire('mousedown', {});
  assert.equal(down.prevented, true, 'a press on it keeps the focus where it is');
  svg.fire('click');
  assert.equal(p.now().seq, 'greet');
  pg.focus(true);
  pg.fire('focus');
  c.run(60000 + 1);
  assert.equal(p.now().seq, 'sleep', 'once the page is focused, the minute runs and it falls asleep');
  pg.focus(false);
  pg.fire('blur');
  const at = p.now().at;
  c.run(10000);
  assert.equal(p.now().at, at, 'its sleep stops where it is');
  p.end();
});

test('paintBox puts it first in the box while the conversation is empty, hides it when there is no space above the box or something stands on it, and takes it away once the conversation is not empty', () => {
  const pg = fakePage();
  const c = clock();
  const el = P.paintBox(pg.box, { on: true, doc: pg.doc, timers: c });
  assert.ok(el);
  assert.equal(pg.box.children[0], el);
  assert.equal(el.getAttribute('aria-hidden'), 'true');
  assert.equal(el.className, 'cc-perch-box');
  assert.equal(el.style.getPropertyValue('--cc-cell'), '3px');
  assert.equal(el.style.getPropertyValue('--cc-perch-top'), '10px', 'the message box\'s top, measured in the dock the figure is laid out in');
  assert.equal(el.style.getPropertyValue('--cc-perch-right'), '4px', 'and its right edge, from that box\'s right');
  assert.equal(el.hasAttribute('data-off'), false, 'space above the box');
  assert.ok(P.boxPerchOf(pg.box).play, 'it moves');
  pg.box.rect = { top: 50, left: 16, right: 1226 };
  P.paintBox(pg.box, { on: true, doc: pg.doc, timers: c });
  assert.equal(el.hasAttribute('data-off'), true, 'not drawn with less than its 24px of space above the box');
  pg.box.rect = { top: 770, left: 16, right: 1226 };
  const line = pg.doc.createElement('div');
  line.rect = { top: 740, bottom: 770 };
  pg.box.parentNode.children.unshift(line);
  line.parentNode = pg.box.parentNode;
  P.paintBox(pg.box, { on: true, doc: pg.doc, timers: c });
  assert.equal(el.hasAttribute('data-off'), true, 'not drawn while a line is shown over the box');
  line.hidden = true;
  P.paintBox(pg.box, { on: true, doc: pg.doc, timers: c });
  assert.equal(el.hasAttribute('data-off'), false, 'drawn again once the line is hidden');
  P.paintBox(pg.box, { on: false, doc: pg.doc, timers: c });
  assert.equal(pg.box.children.includes(el), false);
  assert.equal(P.boxPerchOf(pg.box), null);
});

test('with motion reduced it stands still', () => {
  const pg = fakePage({ reduced: true });
  P.paintBox(pg.box, { on: true, doc: pg.doc });
  const b = P.boxPerchOf(pg.box);
  assert.ok(b && b.el);
  assert.equal(b.play, null);
  P.paintBox(pg.box, { on: false, doc: pg.doc });
});

test('the line over the box calls paintBox with whether the conversation is empty', () => {
  const calls = [];
  const had = global.window;
  global.window = { ClaudePerch: { paintBox: (box, o) => calls.push([box, o.on]) } };
  try {
    const form = { ownerDocument: {}, prepend() {} };
    let empty = true;
    const pm = M.create({ el: () => ({}), icon: () => ({}), form, mode: () => 'default', empty: () => empty });
    pm.refresh();
    empty = false;
    pm.refresh();
    assert.deepEqual(calls.slice(-2), [[form, true], [form, false]]);
  } finally {
    if (had === undefined) delete global.window; else global.window = had;
  }
});

test('its look: 12 cells by 8, its bottom on the box\'s top 20px in from the right edge, the shade and the z, also in a high contrast theme', () => {
  assert.deepEqual(rule(`${B} #composer > .cc-perch-box`), {
    position: 'absolute', top: 'calc(var(--cc-perch-top, 0px) - 8 * var(--cc-cell, 3px))', right: 'calc(var(--cc-perch-right, 0px) + 20px)', 'z-index': '1',
    width: 'calc(12 * var(--cc-cell, 3px))', height: 'calc(8 * var(--cc-cell, 3px))', 'pointer-events': 'none',
  });
  assert.equal(rule(`${B} .cc-perch-box > svg`).overflow, 'visible');
  assert.equal(resolve(rule(`${B} .cc-perch-box > svg`).fill), `var(--cc-orange, ${colour('claude-code', 'orange')})`);
  assert.equal(resolve(rule(`${B} .cc-perch-shade`).fill), `color-mix(in srgb, var(--cc-orange, ${colour('claude-code', 'orange')}) 88%, black)`);
  assert.equal(rule(`${B} .cc-perch-eyes`).fill, 'var(--cc-clawd-eye)');
  assert.ok(rule(`${B} .cc-perch-things`));
  assert.equal(rule(`${B} .cc-perch-box path:not(.cc-perch-things)`)['pointer-events'], 'auto');
  for (const m of CSS.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    if (/cc-perch-box/.test(m[1])) assert.doesNotMatch(m[1], /high-contrast/, 'nothing hides it in a high contrast theme');
  }
});
