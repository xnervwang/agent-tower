// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tip of Open diff on a call's row of a Claude Code or OpenCode page, drawn by the page as the Claude Code panel's
 * new look draws a button's tip (media/claude-row-tip.js, claude-row-tip.css): while the pointer is on the button its
 * title is in data-tip and the title is empty, so the browser raises no tooltip; the tip shows half a second later, or
 * 60ms later within 300ms of another tip going, under the button and its middle at the button's, kept 8px inside the
 * page; it goes with the pointer, a press or a key, and the title comes back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RT = require('../../media/claude-row-tip.js');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-tip.css'), 'utf8');
const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

function node(tag) {
  const attrs = new Map();
  const n = {
    tagName: tag, children: [], parent: null, isConnected: true, hidden: false, style: {}, className: '', textContent: '',
    dataset: {}, offsetWidth: 0, offsetHeight: 0, rect: { left: 0, right: 0, top: 0, bottom: 0 },
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    setAttribute: (k, v) => { attrs.set(k, String(v)); },
    removeAttribute: (k) => { attrs.delete(k); },
    hasAttribute: (k) => attrs.has(k),
    append(c) { c.parent = n; n.children.push(c); },
    contains(o) { for (let x = o; x; x = x.parent) if (x === n) return true; return false; },
    closest(sel) { for (let x = n; x; x = x.parent) if (x.matchSel && x.matchSel(sel)) return x; return null; },
    getBoundingClientRect: () => n.rect,
  };
  return n;
}

function page(agent) {
  const listeners = {};
  const body = node('body');
  body.dataset.agent = agent;
  const doc = { body, createElement: (t) => node(t), addEventListener: (k, f) => { (listeners[k] ||= []).push(f); } };
  const timers = [];
  const win = { innerWidth: 400, innerHeight: 600, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; } };
  const fire = (k, e) => { for (const f of listeners[k] || []) f(e); };
  const run = () => { const t = timers.at(-1); const f = t && t.f; if (f) { t.f = null; f(); } return t && t.ms; };
  const btn = node('button');
  btn.matchSel = (sel) => sel === RT.TARGETS;
  btn.setAttribute('title', 'Open diff');
  btn.setAttribute('aria-label', 'Open diff');
  btn.rect = { left: 300, right: 322, top: 100, bottom: 122 };
  const glyph = node('span');
  btn.append(glyph);
  RT.install(doc, win);
  return { doc, win, fire, run, btn, glyph, tip: () => body.children.find((c) => c.className === RT.TIP_CLASS) };
}

test('the tip goes 6px under the button, its middle at the button\'s, kept 8px inside the page, and over it where there is no room under', () => {
  const view = { width: 400, height: 600 };
  assert.deepEqual(RT.spot({ left: 300, right: 322, top: 100, bottom: 122 }, { width: 70, height: 29 }, view), { left: 276, top: 128 });
  assert.deepEqual(RT.spot({ left: 370, right: 392, top: 100, bottom: 122 }, { width: 70, height: 29 }, view), { left: 322, top: 128 }, '8px from the right side');
  assert.deepEqual(RT.spot({ left: 2, right: 24, top: 100, bottom: 122 }, { width: 70, height: 29 }, view), { left: 8, top: 128 }, '8px from the left side');
  assert.deepEqual(RT.spot({ left: 300, right: 322, top: 560, bottom: 582 }, { width: 70, height: 29 }, view), { left: 276, top: 525 }, 'over the button near the page\'s bottom');
  assert.equal(RT.GAP, 6);
  assert.equal(RT.EDGE, 8);
});

test('pointing at Open diff empties its title into data-tip at once, and the tip shows its words half a second later', () => {
  const p = page('Claude Code');
  p.fire('pointerover', { target: p.glyph });
  assert.equal(p.btn.getAttribute('title'), '', 'no title for the browser to raise its own tooltip from');
  assert.equal(p.btn.getAttribute('data-tip'), 'Open diff');
  assert.equal(p.btn.getAttribute('aria-label'), 'Open diff', 'its name stays');
  assert.equal(p.btn.hasAttribute('aria-description'), false, 'words the same as its name add no description');
  const tip = p.tip();
  assert.ok(tip && tip.hidden, 'nothing shows before the delay');
  assert.equal(tip.getAttribute('aria-hidden'), 'true');
  tip.offsetWidth = 70; tip.offsetHeight = 29;
  assert.equal(p.run(), RT.SLOW);
  assert.equal(RT.SLOW, 500);
  assert.equal(tip.hidden, false);
  assert.equal(tip.textContent, 'Open diff');
  assert.equal(tip.style.left, '276px');
  assert.equal(tip.style.top, '128px');
  p.fire('pointerout', { target: p.btn, relatedTarget: null });
  assert.equal(tip.hidden, true);
  assert.equal(p.btn.getAttribute('title'), 'Open diff', 'the title comes back as the pointer leaves');
  assert.equal(p.btn.hasAttribute('data-tip'), false);
  p.fire('pointerover', { target: p.btn });
  assert.equal(p.run(), RT.QUICK, 'back on it within 300ms of a tip going, the tip shows after 60ms');
  assert.equal(tip.hidden, false);
  p.fire('keydown', {});
  assert.equal(tip.hidden, true, 'a key hides it');
  assert.equal(p.btn.getAttribute('title'), '', 'while the pointer stays on the button its title stays in data-tip');
});

test('a button with no name of its own is named by its tip, one named otherwise is described by it, and both go back', () => {
  const plain = node('button');
  plain.setAttribute('title', 'Open diff');
  const back = RT.take(plain);
  assert.equal(plain.getAttribute('aria-label'), 'Open diff');
  back();
  assert.equal(plain.hasAttribute('aria-label'), false);
  assert.equal(plain.getAttribute('title'), 'Open diff');
  const named = node('button');
  named.setAttribute('title', 'Open diff');
  named.setAttribute('aria-label', 'Diff');
  const back2 = RT.take(named);
  assert.equal(named.getAttribute('aria-description'), 'Open diff');
  back2();
  assert.equal(named.hasAttribute('aria-description'), false);
});

test('a Codex page keeps the browser\'s tooltip', () => {
  const p = page('Codex');
  p.fire('pointerover', { target: p.glyph });
  assert.equal(p.btn.getAttribute('title'), 'Open diff');
  assert.equal(p.tip(), undefined);
  assert.match(SHEET, /body\[data-agent="Codex"\] \.cc-row-tip \{\s*display: none;/);
});

test('the tip is drawn as the panel draws a tip, and Open diff stays out of the tab order with its title for the page to take', () => {
  for (const [k, v] of [['border', '1px solid var(--cc-control-border)'], ['border-radius', '8px'], ['background', 'var(--at-raised)'], ['box-shadow', 'var(--cc-menu-shadow)'],
    ['color', 'var(--cc-ink-read)'], ['padding', '5px 10px'], ['line-height', '1.4'], ['max-width', 'min(26em, 100vw - 16px)'], ['pointer-events', 'none'], ['position', 'fixed']]) {
    assert.ok(SHEET.includes(`  ${k}: ${v};`), `${k}: ${v}`);
  }
  assert.ok(at('claude-row-tip.css') > at('claude-open-diff.css'), 'after the sheet of Open diff');
  assert.ok(at('claude-row-tip.js') > 0, 'the page loads it');
  assert.ok(CHAT.includes("entry.diffAct.title = 'Open diff';"));
  assert.ok(CHAT.includes('entry.diffAct.tabIndex = -1;'));
});
