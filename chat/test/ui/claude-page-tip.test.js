// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the tips that Claude Code and OpenCode pages draw for anything with a title, as the Claude Code panel's
 * new look does (media/claude-page-tip.js, claude-page-tip.css). While the pointer is on an element, its title moves
 * to data-tip and the title is left empty, so the browser shows no tooltip of its own. The tip shows half a second
 * after the pointer last moved, or after 60ms for an icon within 300ms of another tip closing. The tests place tips for
 * a button of the message box, a part of an answer, a slider, a button with other things to click below it, and
 * anything else. There is no tip where the element's own words already say all of it, and the title comes back where
 * the tip has no room. The places are the ones measured on the panel's own page at 373px wide. The tests also cover
 * the hover of a request card's parts (claude-ask-hover.css), the model pill keeping its own words apart from
 * data-tip, and a Monitor's name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const PT = require('../../media/claude-page-tip.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const SHEET = read('claude-page-tip.css');
const HOVER = read('claude-ask-hover.css');
const CHAT = chatText.script();
const EXTRAS = read('claude-extras.js');
const VIEW = Object.freeze({ width: 373, height: 899 });
const near = (a, b) => Math.abs(a - b) < 0.01;
const rect = (left, top, right, bottom) => ({ left, top, right, bottom });

/* A stand-in page with just enough of the DOM for the module; changes to a title reach it when flush() runs. */
function page(agent = 'Claude Code', { classes = [] } = {}) {
  const listeners = {};
  const observers = [];
  const timers = [];
  const matchOne = (n, sel) => {
    const s = sel.trim();
    if (s === '[title]') return n.attrs.has('title');
    const role = /^\[role="([^"]+)"\]$/.exec(s);
    if (role) return n.attrs.get('role') === role[1];
    return s === n.tagName || (n.sels || []).includes(s);
  };
  function node(tag, sels = []) {
    const attrs = new Map();
    const n = {
      tagName: tag, sels, attrs, children: [], parentElement: null, parentNode: null, hidden: false, style: {}, className: '', textContent: '', innerText: '',
      dataset: {}, offsetWidth: 0, offsetHeight: 0, rect: rect(0, 0, 0, 0), classList: { contains: (c) => classes.includes(c) && n === body },
      get isConnected() { for (let x = n; x; x = x.parentElement) if (x === body) return true; return false; },
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute(k, v) {
        attrs.set(k, String(v));
        for (const o of observers) if (o.on.has(n) && o.on.get(n).attributes && (o.on.get(n).attributeFilter || [k]).includes(k)) o.queue.push({ type: 'attributes', target: n, attributeName: k });
      },
      removeAttribute(k) {
        attrs.delete(k);
        for (const o of observers) if (o.on.has(n) && o.on.get(n).attributes && (o.on.get(n).attributeFilter || [k]).includes(k)) o.queue.push({ type: 'attributes', target: n, attributeName: k });
      },
      hasAttribute: (k) => attrs.has(k),
      append(...cs) { for (const c of cs) { c.parentElement = n; c.parentNode = n; n.children.push(c); } },
      contains(o) { for (let x = o; x; x = x.parentElement) if (x === n) return true; return false; },
      matches: (sel) => sel.split(',').some((s) => matchOne(n, s)),
      closest(sel) { for (let x = n; x; x = x.parentElement) if (x.matches(sel)) return x; return null; },
      querySelectorAll: () => [],
      getBoundingClientRect: () => n.rect,
    };
    return n;
  }
  const body = node('body');
  body.dataset.agent = agent;
  body.dataset.look = agent === 'Codex' ? 'codex' : 'panel';
  class MO {
    constructor(f) { this.f = f; this.on = new Map(); this.queue = []; observers.push(this); }
    observe(t, o) { this.on.set(t, o); }
    disconnect() { this.on.clear(); this.queue = []; }
    takeRecords() { const q = this.queue; this.queue = []; return q; }
  }
  const doc = {
    body, documentElement: node('html'), createElement: (t) => node(t),
    addEventListener: (k, f) => { (listeners[k] ||= []).push(f); },
    querySelector: (sel) => (sel === '#composer' ? doc.composer || null : null), querySelectorAll: () => [], hasFocus: () => true,
  };
  const win = {
    innerWidth: VIEW.width, innerHeight: VIEW.height, MutationObserver: MO, getComputedStyle: () => ({ overflow: 'visible', position: 'static' }),
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; },
    setInterval: () => 0, clearInterval: () => {}, addEventListener: (k, f) => { (listeners[`win:${k}`] ||= []).push(f); },
  };
  const fire = (k, e) => { for (const f of listeners[k] || []) f(e); };
  /* Moves the pointer onto `target` the way a browser reports it: a pointerover, then a pointermove. */
  const point = (target, x) => { fire('pointerover', { target, clientX: x, buttons: 0 }); fire('pointermove', { target, clientX: x, buttons: 0 }); };
  const run = () => { const t = timers.filter((x) => x.f).at(-1); if (!t) return undefined; const f = t.f; t.f = null; f(); return t.ms; };
  const flush = () => { for (const o of observers) { const q = o.takeRecords(); if (q.length) o.f(q); } };
  PT.install(doc, win);
  const tip = () => body.children.find((c) => c.className === PT.TIP_CLASS);
  return { doc, win, body, node, fire, point, run, flush, tip };
}

/* A button in `parent` at `box`, with the title `words` and an icon in it. */
function button(p, parent, words, box, { label = null, text = '' } = {}) {
  const b = p.node('button');
  b.setAttribute('title', words);
  if (label) b.setAttribute('aria-label', label);
  b.textContent = b.innerText = text;
  b.rect = box;
  const glyph = p.node('span');
  b.append(glyph);
  parent.append(b);
  return { b, glyph };
}
const sized = (p, w, h) => { const t = p.tip(); t.offsetWidth = w; t.offsetHeight = h; return t; };

test('a tip goes 6px under its element, centred on it and 8px inside the page, or over it where there is no room under', () => {
  /* The panel's Copy code button, 24px, whose tip is 85.2px wide, and its Open diff, whose tip is 77.09px wide. */
  const copy = PT.spot(rect(327, 147.77, 351, 171.77), rect(327, 147.77, 351, 171.77), { width: 85.2, height: 28.8 }, VIEW);
  assert.ok(near(copy.left, 279.8) && near(copy.top, 177.77), `Copy code: ${JSON.stringify(copy)}`);
  const diff = PT.spot(rect(296.3, 558, 320.3, 582), rect(296.3, 558, 320.3, 582), { width: 77.09, height: 28.8 }, VIEW);
  assert.ok(near(diff.left, 269.755) && near(diff.top, 588), `Open diff: ${JSON.stringify(diff)}`);
  const low = PT.spot(rect(300, 860, 322, 882), rect(300, 860, 322, 882), { width: 70, height: 29 }, VIEW);
  assert.deepEqual(low, { left: 276, top: 825 }, 'over the button near the page\'s bottom');
  const left = PT.spot(rect(2, 100, 24, 122), rect(2, 100, 24, 122), { width: 70, height: 29 }, VIEW);
  assert.equal(left.left, 8, '8px from the left side');
  assert.equal(PT.GAP, 6);
  assert.equal(PT.EDGE, 8);
});

test('a wide element\'s tip starts 8px left of the pointer, and a part of a button gets its tip under the button, starting where the part starts', () => {
  const wide = PT.spot(rect(20, 100, 300, 120), rect(20, 100, 300, 120), { width: 60, height: 29 }, VIEW, { pointerX: 200 });
  assert.equal(wide.left, 192);
  /* The panel's "this project (just you)" answer: the words are 145px wide, and the tip, 307.52px wide, goes under the
     answer. */
  const place = PT.spot(rect(52, 677.5, 197, 703.5), rect(25, 658.5, 348, 722.5), { width: 307.52, height: 28.8 }, VIEW, { pointerX: 124.5, inButton: true });
  assert.deepEqual(place, { left: 52, top: 728.5 });
});

test('a button of the message box has its tip over the box, within the box\'s sides', () => {
  const box = rect(16, 807.5, 357, 883);
  const add = PT.spot(rect(22, 851, 48, 877), box, { width: 45.23, height: 28.8 }, VIEW, { inBox: true });
  assert.ok(near(add.left, 16) && near(add.top, 772.7), `Add: ${JSON.stringify(add)}`);
  const send = PT.spot(rect(325, 851, 351, 877), box, { width: 109.97, height: 28.8 }, VIEW, { inBox: true });
  assert.ok(near(send.left, 247.03) && near(send.top, 772.7), `Send: ${JSON.stringify(send)}`);
  const model = PT.spot(rect(78, 851, 187.72, 877), box, { width: 155.39, height: 28.8 }, VIEW, { inBox: true });
  assert.ok(near(model.left, 55.165), `the model pill: centred on it, ${JSON.stringify(model)}`);
});

test('of the places open, the first that covers nothing else to click; a narrow element\'s side as a last resort', () => {
  /* The fold button on the panel's request card has the card's parts below it, so its tip goes above it. */
  const free = (q) => q.top < 577.77;
  const fold = PT.spot(rect(324, 577.77, 348, 601.77), rect(324, 577.77, 348, 601.77), { width: 73, height: 28.8 }, VIEW, { isFree: free });
  assert.ok(near(fold.left, 292) && near(fold.top, 542.97), `Collapse: ${JSON.stringify(fold)}`);
  const none = PT.spot(rect(324, 577.77, 348, 601.77), rect(324, 577.77, 348, 601.77), { width: 73, height: 28.8 }, VIEW, { isFree: () => false });
  assert.ok(near(none.top, 607.77), 'nothing free: the first place, under it');
  const side = PT.spot(rect(200, 100, 220, 120), rect(200, 100, 220, 120), { width: 60, height: 20 }, VIEW, { isFree: (q) => q.top === 100 });
  assert.deepEqual(side, { left: 134, top: 100 }, 'under and over it both cover something to click: left of it, level with its middle');
  assert.equal(PT.spot(rect(200, 10, 220, 30), rect(200, 10, 220, 30), { width: 60, height: 20 }, { width: 373, height: 40 }), undefined,
    'no room under or over it: no place, whatever room is beside it');
  const asked = PT.spot(rect(100, 300, 124, 324), rect(100, 300, 124, 324), { width: 60, height: 29 }, VIEW, { asked: [rect(0, 320, 373, 400)] });
  assert.ok(near(asked.top, 265), 'above it when a card waiting for an answer is below it');
});

test('pointing at a button empties its title into data-tip at once, and the tip shows half a second after the pointer last moved', () => {
  const p = page();
  const { b, glyph } = button(p, p.body, 'Open diff', rect(300, 100, 322, 122), { label: 'Open diff' });
  p.point(glyph, 311);
  assert.equal(b.getAttribute('title'), '', 'no title for the browser to raise its own tooltip from');
  assert.equal(b.getAttribute('data-tip'), 'Open diff');
  assert.equal(b.hasAttribute('aria-description'), false, 'words the same as its name add no description');
  const tip = sized(p, 77.09, 28.8);
  assert.ok(tip.hidden, 'nothing shows before the delay');
  assert.equal(tip.getAttribute('aria-hidden'), 'true');
  p.fire('pointermove', { target: glyph, clientX: 312, buttons: 0 });
  assert.equal(p.run(), PT.SLOW, 'each move waits half a second again');
  assert.equal(PT.SLOW, 500);
  assert.equal(tip.hidden, false);
  assert.equal(tip.textContent, 'Open diff');
  assert.equal(tip.style.left, `${(300 + 322 - 77.09) / 2}px`);
  assert.equal(tip.style.top, '128px');
  p.fire('pointerover', { target: p.body, clientX: 5, buttons: 0 });
  assert.equal(tip.hidden, true);
  assert.equal(b.getAttribute('title'), 'Open diff', 'the title comes back as the pointer leaves');
  assert.equal(b.hasAttribute('data-tip'), false);
  p.point(glyph, 311);
  assert.equal(p.run(), PT.QUICK, 'an icon pointed at within 300ms of a tip closing shows its tip after 60ms');
  assert.equal(tip.hidden, false);
  p.fire('keydown', {});
  assert.equal(tip.hidden, true, 'a key hides it');
  assert.equal(b.getAttribute('title'), '', 'while the pointer stays on the button its title stays in data-tip');
});

test('a press hides the tip and keeps it away until the pointer comes to another title', () => {
  const p = page();
  const one = button(p, p.body, 'Add', rect(22, 100, 48, 126));
  const two = button(p, p.body, 'Send message', rect(325, 100, 351, 126));
  p.point(one.glyph, 30);
  sized(p, 45, 28.8);
  p.run();
  assert.equal(p.tip().hidden, false);
  p.fire('pointerdown', { buttons: 1 });
  assert.equal(p.tip().hidden, true);
  p.fire('pointermove', { target: one.glyph, clientX: 31, buttons: 0 });
  assert.equal(p.run(), undefined, 'still on the button pressed: no tip waits');
  p.point(two.glyph, 330);
  assert.ok(p.run() > 0, 'on another button the tip waits again');
  assert.equal(p.tip().textContent, 'Send message');
  p.fire('pointerover', { target: one.glyph, clientX: 30, buttons: 1 });
  assert.equal(one.b.getAttribute('title'), 'Add', 'a button the pointer reaches with a mouse button held down keeps its title');
});

test('a button with no name of its own gets its name from its tip, one named another way gets its description from it, and both are put back', () => {
  const p = page();
  const plain = p.node('button');
  plain.setAttribute('title', 'Add');
  const back = PT.take(plain);
  assert.equal(plain.getAttribute('aria-label'), 'Add');
  back(true);
  assert.equal(plain.hasAttribute('aria-label'), false);
  assert.equal(plain.getAttribute('title'), 'Add');
  const named = p.node('button');
  named.setAttribute('title', 'Copy code');
  named.setAttribute('aria-label', 'Copy code to clipboard');
  const back2 = PT.take(named);
  assert.equal(named.getAttribute('aria-description'), 'Copy code', 'as the panel describes its Copy code button');
  back2(true);
  assert.equal(named.hasAttribute('aria-description'), false);
  const slider = p.node('div');
  slider.setAttribute('role', 'slider');
  slider.setAttribute('aria-label', 'Effort');
  slider.setAttribute('title', 'Click or drag to set effort level');
  slider.textContent = '●●●';
  PT.take(slider);
  assert.equal(slider.getAttribute('aria-description'), 'Click or drag to set effort level');
  const kept = p.node('span');
  kept.setAttribute('title', 'Saves to ~/.claude/settings.json');
  kept.setAttribute('data-tip', 'own');
  const back3 = PT.take(kept);
  back3(false);
  assert.equal(kept.getAttribute('data-tip'), 'own', 'a data-tip it had comes back');
  assert.equal(kept.getAttribute('title'), '', 'not restored: its title stays as the page left it');
});

test('a title the page sets on the element meanwhile shows in the tip, and one it removes takes the tip away', () => {
  const p = page();
  const { b, glyph } = button(p, p.body, 'Collapse', rect(300, 100, 324, 124), { label: 'Collapse' });
  p.point(glyph, 310);
  sized(p, 73, 28.8);
  p.run();
  assert.equal(p.tip().textContent, 'Collapse');
  b.setAttribute('title', 'Expand');
  p.flush();
  assert.equal(b.getAttribute('title'), '');
  assert.equal(b.getAttribute('data-tip'), 'Expand');
  assert.equal(p.tip().textContent, 'Expand', 'the tip shows the new words');
  b.setAttribute('title', 'Expand');
  p.flush();
  assert.equal(b.getAttribute('title'), '', 'the same words set again are moved into the tip again');
  b.setAttribute('title', '');
  p.flush();
  assert.equal(b.hasAttribute('data-tip'), false);
  assert.equal(p.tip().hidden, true);
  p.fire('pointerover', { target: p.body, clientX: 5, buttons: 0 });
  assert.equal(b.getAttribute('title'), '', 'the title the page emptied stays empty');
});

test('no tip where the element\'s own words already say all of it, as a Monitor\'s name does', () => {
  const p = page();
  const name = p.node('span');
  name.setAttribute('title', 'Monitor');
  name.textContent = name.innerText = 'Monitor';
  name.rect = rect(36, 479, 85.42, 494);
  p.body.append(name);
  p.point(name, 50);
  assert.equal(name.getAttribute('data-tip'), 'Monitor', 'its title taken, as the panel takes it');
  assert.equal(name.hasAttribute('aria-description'), false);
  p.run();
  assert.ok(!p.tip() || p.tip().hidden, 'and no tip drawn');
  assert.equal(PT.repeats(name, 'Monitor', {}, p.win), true);
  assert.equal(PT.repeats(name, 'Monitor started', {}, p.win), false);
});

test('a button far down the message box gets its title back for the browser', () => {
  const p = page();
  const composer = p.node('form', ['#composer']);
  composer.rect = rect(16, 600, 357, 883);
  p.body.append(composer);
  p.doc.composer = composer;
  const { b, glyph } = button(p, composer, 'Add', rect(22, 851, 48, 877));
  p.point(glyph, 30);
  sized(p, 45, 28.8);
  p.run();
  assert.equal(p.tip().hidden, true);
  assert.equal(b.getAttribute('title'), 'Add', 'it gets its title back');
  p.fire('pointermove', { target: glyph, clientX: 31, buttons: 0 });
  assert.equal(b.getAttribute('title'), 'Add', 'and not taken again while the pointer stays on it');
  composer.rect = rect(16, 807.5, 357, 883);
  p.fire('pointerover', { target: p.body, clientX: 5, buttons: 0 });
  p.point(glyph, 30);
  p.run();
  assert.equal(p.tip().hidden, false, 'near the box\'s top: the tip over the box');
  assert.ok(near(parseFloat(p.tip().style.top), 807.5 - 6 - 28.8) && p.tip().style.left === '16px', JSON.stringify(p.tip().style));
});

test('a slider\'s tip under it ends 44px before the slider\'s end where that leaves 100px from the box\'s side', () => {
  const p = page();
  const composer = p.node('form', ['#composer']);
  composer.rect = rect(16, 807.5, 357, 883);
  const dock = p.node('div', ['#dock']);
  dock.append(composer);
  p.body.append(dock);
  p.doc.composer = composer;
  const s = p.node('div');
  s.setAttribute('role', 'slider');
  s.setAttribute('title', 'Click or drag to set effort level');
  dock.append(s);
  s.rect = rect(268, 746, 344, 764);
  p.point(s, 306);
  sized(p, 204.84, 28.8);
  p.run();
  assert.equal(p.tip().style.top, '770px', 'under the slider, 6px from it');
  assert.ok(near(parseFloat(p.tip().style.left), 373 - 8 - 204.84), `373px wide: centred and kept 8px inside the page, ${p.tip().style.left}`);
  p.fire('pointerover', { target: p.body, clientX: 5, buttons: 0 });
  p.win.innerWidth = 600;
  composer.rect = rect(16, 807.5, 584, 883);
  s.rect = rect(495, 746, 571, 764);
  p.point(s, 533);
  p.run();
  assert.ok(near(parseFloat(p.tip().style.left), 571 - 44 - 204.84), `600px wide: ending 44px before the slider's end, ${p.tip().style.left}`);
});

test('tabbing onto a button with no words of its own shows its tip for ten seconds, without the click or drag hint', () => {
  const p = page();
  const add = button(p, p.body, 'Add', rect(22, 100, 48, 126));
  const pill = button(p, p.body, 'Switch model or effort', rect(78, 100, 188, 126), { text: 'Opus 5.5 Medium' });
  const agents = button(p, p.body, 'No agents are working \u00b7 Click to open the agent map', rect(200, 100, 238, 126));
  const effort = p.node('div');
  effort.setAttribute('role', 'slider');
  effort.setAttribute('title', 'Click or drag to set effort level');
  effort.rect = rect(268, 300, 344, 318);
  p.body.append(effort);
  p.fire('keydown', { key: 'Tab' });
  p.fire('focusin', { target: add.b });
  sized(p, 45, 28.8);
  assert.equal(p.run(), PT.SLOW);
  assert.equal(p.tip().hidden, false);
  assert.equal(p.tip().textContent, 'Add');
  assert.equal(add.b.getAttribute('title'), 'Add', 'the keyboard does not move the title, since no pointer is on it');
  assert.equal(p.run(), PT.LINGER, 'it goes ten seconds after it showed');
  assert.equal(p.tip().hidden, true);
  p.fire('keydown', { key: 'Tab' });
  p.fire('focusin', { target: agents.b });
  p.run();
  assert.equal(p.tip().textContent, 'No agents are working', 'the part that tells how to click left out');
  p.fire('keydown', { key: 'Tab' });
  assert.equal(p.tip().hidden, true, 'the next key puts it away');
  p.fire('focusin', { target: pill.b });
  assert.equal(p.run(), undefined, 'a button whose words show whole: no tip');
  p.fire('keydown', { key: 'Tab' });
  p.fire('focusin', { target: effort });
  assert.equal(p.run(), undefined, 'a tip that only tells how to click or drag: none');
  p.fire('pointerdown', {});
  p.fire('focusin', { target: add.b });
  assert.equal(p.run(), undefined, 'no tip where a press moved the focus');
  assert.equal(PT.keyWords('Runs what it judges lower-risk (Shift+Tab)'), 'Runs what it judges lower-risk (Shift+Tab)');
});

test('a Codex page, and a page read by a screen reader, keep the browser\'s tooltip', () => {
  for (const p of [page('Codex'), page('Claude Code', { classes: ['vscode-using-screen-reader'] })]) {
    const { b, glyph } = button(p, p.body, 'Open diff', rect(300, 100, 322, 122));
    p.point(glyph, 311);
    assert.equal(b.getAttribute('title'), 'Open diff');
    assert.equal(p.tip(), undefined);
  }
  assert.match(SHEET, /body\[data-look="codex"\] \.cc-page-tip \{\s*display: none;/);
});

test('the tip is drawn as the panel draws a tip, as a popover whose sheet loads after the sheets it builds on', () => {
  for (const [k, v] of [['border', '1px solid var(--cc-control-border)'], ['border-radius', '8px'], ['background', 'var(--at-raised)'], ['box-shadow', 'var(--cc-menu-shadow)'],
    ['color', 'var(--cc-ink-read)'], ['padding', '5px 10px'], ['line-height', '1.4'], ['max-width', 'min(26em, 100vw - 16px)'], ['pointer-events', 'none'], ['position', 'fixed'],
    ['inset', 'auto'], ['margin', '0'], ['font-size', 'calc(var(--vscode-chat-font-size, 13px) * 12 / 13)'], ['animation', 'cc-page-tip-in 0.12s cubic-bezier(0.165, 0.84, 0.44, 1)']]) {
    assert.ok(SHEET.includes(`  ${k}: ${v};`), `${k}: ${v}`);
  }
  assert.match(SHEET, /\.cc-page-tip\[data-wide\] \{\s*max-width: calc\(100vw - 16px\);/);
  assert.ok(at('claude-page-tip.css') > at('claude-open-diff.css'), 'after the sheet of Open diff');
  assert.ok(at('claude-page-tip.js') > 0, 'the page loads it');
  assert.ok(CHAT.includes("entry.diffAct.title = 'Open diff';"));
  assert.ok(CHAT.includes('entry.diffAct.tabIndex = -1;'));
});

test('the model pill keeps its own words apart from data-tip, which holds its title while the pointer is on it', () => {
  assert.ok(CHAT.includes('modelSel.dataset.tipBase = loading ? modelSel.title : C.modelPillTip(name, pillOwnRow(), pillTipMore);'));
  assert.ok(CHAT.includes('modelSel.dataset.tipBase = tip;'), 'and set again when the pointer or the keyboard reaches it (pillTipNow)');
  assert.ok(!/modelSel\.dataset\.tip = /.test(CHAT));
  assert.ok(EXTRAS.includes('if (b.dataset.tipBase == null) b.dataset.tipBase = b.title;'));
  assert.ok(!/b\.dataset\.tip\b(?!Base)/.test(EXTRAS));
});

test('a Monitor\'s name shows itself as its hover text, as the panel\'s does', () => {
  assert.match(CHAT, /if \(mcp\) entry\.name\.title = item\.name; else entry\.name\.removeAttribute\('title'\);\n(?:[^\n]*\n){2}\s*if \(own && own\.monitor && !asking\) entry\.name\.title = 'Monitor';/);
});

test('a request card\'s second answer leaves its hover fill to the part naming where it is kept and to its arrow; in a high contrast theme the fold button has a ring', () => {
  assert.match(HOVER, /button\[data-decision\]:not\(\.primary\):not\(:focus\):has\(\.perm-place:hover, > \.perm-more:hover\) \{\s*background: transparent;/);
  assert.match(HOVER, /button\[data-decision\]:has\(\.perm-place-at:hover\) > \.perm-more \{\s*background: color-mix\(in srgb, currentColor 12%, transparent\);/);
  assert.match(HOVER, /body\.vscode-high-contrast\[data-look="panel"\] \.permission:not\(\.settled\) \.perm-fold:hover \{\s*background: transparent;/);
  assert.match(HOVER, /\.perm-fold:hover:not\(:focus-visible\) \{\s*outline: 1px dashed var\(--at-accent\);\s*outline-offset: -1px;/);
  assert.ok(at('claude-ask-hover.css') > at('claude-look.css') && at('claude-ask-hover.css') > at('claude-place-menu.css'), 'after the sheets whose rules it follows');
});
