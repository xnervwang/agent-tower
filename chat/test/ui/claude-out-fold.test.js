// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The foot of a command's output box on a Claude Code page once it shows the whole output (media/claude-out-fold.js,
 * media/claude-out-fold.css and their wiring in media/chat.js and src/ui/page-files.js), as the Claude Code panel's new
 * look has it: Show less, its arrow pointing up, with Open in editor at its right; Show less folds the box back to its
 * count of more lines, or to Show more while a line is cut, the button keeping the focus and its place in the view; a
 * held Enter or Space does nothing more. Other pages keep the page's own button.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const F = require(path.join(ROOT, 'media', 'claude-out-fold.js'));
const L = require(path.join(ROOT, 'media', 'claude-out-lines.js'));
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-fold.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* A stand-in for an element: its class list, its words and the parts they are in, and the calls made on it. Its words
   set as one run replace its parts, as an element's do. */
function fakeEl(tag) {
  const o = { tagName: tag.toUpperCase(), className: '', hidden: false, attrs: {}, calls: [], props: {}, children: [],
    scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20, tops: [0] };
  let words = '';
  Object.defineProperty(o, 'textContent', { get: () => words, set: (v) => { words = String(v); o.children = []; } });
  Object.defineProperty(o, 'firstElementChild', { get: () => o.children[0] || null });
  o.replaceChildren = (...kids) => { o.textContent = kids.map((k) => k.textContent).join(''); o.children = kids; };
  o.ownerDocument = { createElement: fakeEl };
  o.classList = {
    add: (c) => { const s = new Set(o.className.split(' ').filter(Boolean)); s.add(c); o.className = [...s].join(' '); },
    remove: (c) => { o.className = o.className.split(' ').filter((x) => x && x !== c).join(' '); },
    contains: (c) => o.className.split(' ').includes(c),
  };
  o.setAttribute = (k, v) => { o.attrs[k] = String(v); };
  o.removeAttribute = (k) => { delete o.attrs[k]; };
  Object.defineProperty(o, 'title', { get: () => o.attrs.title || '', set: (v) => { o.attrs.title = String(v); } });
  o.style = { setProperty: (k, v) => { o.props[k] = v; } };
  /* Each read of its place gives the next of `tops`, the last one again once they run out. */
  o.getBoundingClientRect = () => ({ top: o.tops.length > 1 ? o.tops.shift() : o.tops[0] });
  o.focus = (opts) => o.calls.push(['focus', opts]);
  o.scrollIntoView = (opts) => o.calls.push(['scrollIntoView', opts]);
  const listeners = {};
  o.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  o.dispatch = (type, ev) => { for (const fn of listeners[type] || []) fn(ev); return ev; };
  return o;
}
function fakeEntry() {
  return { outMore: fakeEl('button'), outOpen: fakeEl('button') };
}
const fakeScroller = () => { const s = { calls: [] }; s.scrollBy = (o) => s.calls.push(o); return s; };

/* ---------- the foot ---------- */

test('under the whole output the button is Show less, with no tip, and Open in editor shows at its right', () => {
  const entry = fakeEntry();
  entry.outMore.hidden = true;
  entry.outMore.title = 'Show the whole output';
  entry.outOpen.hidden = true;
  F.foot(entry, true);
  assert.equal(entry.outMore.textContent, 'Show less');
  assert.equal(F.SHOW_LESS, 'Show less');
  assert.deepEqual(entry.outMore.children.map((c) => [c.tagName, c.className, c.textContent]), [['SPAN', 'out-words', 'Show less']],
    'its words in a part of their own, for a high contrast theme to underline without the arrow');
  const words = entry.outMore.firstElementChild;
  F.foot(entry, true);
  assert.equal(entry.outMore.firstElementChild, words, 'written once, not again with each update');
  assert.ok(entry.outMore.classList.contains('out-less'));
  assert.ok(F.isLess(entry.outMore));
  assert.equal(entry.outMore.hidden, false);
  assert.equal(entry.outMore.attrs.title, undefined, 'no tip: its words name it, as the panel\'s button has none');
  assert.equal(entry.outOpen.hidden, false, 'Open in editor beside it');
  /* Folded again, the button is what the page made it, no longer Show less. */
  entry.outMore.textContent = '7 more lines';
  F.foot(entry, false);
  assert.ok(!F.isLess(entry.outMore));
  assert.equal(entry.outMore.textContent, '7 more lines', 'the page\'s words are left alone');
  assert.equal(F.isLess(null), false);
});

/* ---------- a press ---------- */

test('Show less folds the box, keeps the focus on the button and the button where it was, the log scrolled by as much', () => {
  const entry = fakeEntry();
  F.foot(entry, true);
  const b = entry.outMore;
  /* Before the press the button is 400px down the view; folded, the box shrinks and it would be 85px down. */
  b.tops = [400, 85];
  const shown = [];
  const measured = [];
  globalThis.ClaudeOutLines = { foot: (e) => measured.push(e) };
  try {
    const log = fakeScroller();
    F.press(entry, b, false, (all) => { shown.push(all); if (!all) F.foot(entry, false); }, log);
    assert.deepEqual(shown, [false], 'the page folds the box');
    assert.deepEqual(measured, [entry], 'its foot is measured at once, for Show more where a line is cut');
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }]], 'the focus stays on the button, nothing scrolled into view for a pointer');
    assert.deepEqual(log.calls, [{ top: -315, behavior: 'instant' }], 'the log scrolled up by as much as the box shrank');
    /* From the keyboard, the button is then scrolled into the view if it left it. */
    F.foot(entry, true);
    b.tops = [300, 300];
    b.calls.length = 0;
    const log2 = fakeScroller();
    F.press(entry, b, true, () => F.foot(entry, false), log2);
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }], ['scrollIntoView', { block: 'nearest' }]]);
    assert.deepEqual(log2.calls, [], 'not scrolled when the button did not move');
  } finally {
    delete globalThis.ClaudeOutLines;
  }
});

test('the count of more lines or Show more shows the whole output and keeps the focus, the log left where it is', () => {
  const entry = fakeEntry();
  const b = entry.outMore;
  b.textContent = '7 more lines';
  b.tops = [300, 620];
  const shown = [];
  let measured = 0;
  globalThis.ClaudeOutLines = { foot: () => { measured += 1; } };
  try {
    const log = fakeScroller();
    F.press(entry, b, false, (all) => { shown.push(all); F.foot(entry, all); }, log);
    assert.deepEqual(shown, [true]);
    assert.equal(b.textContent, 'Show less', 'the same button now says Show less');
    assert.equal(measured, 0, 'nothing to measure under the whole output');
    assert.deepEqual(log.calls, [], 'the box grows down, the log is not scrolled');
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }]]);
    /* From the keyboard, the button, now under the whole output, is scrolled into the view. */
    F.foot(entry, false);
    b.textContent = 'Show more';
    b.calls.length = 0;
    F.press(entry, b, true, (all) => F.foot(entry, all), log);
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }], ['scrollIntoView', { block: 'nearest' }]]);
  } finally {
    delete globalThis.ClaudeOutLines;
  }
});

test('a box that has nothing cut once folded loses its button, and the press does no more', () => {
  const entry = fakeEntry();
  F.foot(entry, true);
  const b = entry.outMore;
  const log = fakeScroller();
  F.press(entry, b, true, () => { F.foot(entry, false); b.hidden = true; }, log);
  assert.deepEqual(b.calls, [], 'no focus given to a hidden button, nothing scrolled');
  assert.deepEqual(log.calls, []);
});

test('Show less on a short output brings Show more back at once where a line is still cut, before the box is measured again', () => {
  /* The page's lines of a box (claude-out-lines.js) on a box whose second line is cut short. */
  const pre = fakeEl('pre');
  const observers = [];
  class RO {
    constructor(cb) { this.cb = cb; this.on = new Set(); observers.push(this); }
    observe(t) { this.on.add(t); }
    unobserve(t) { this.on.delete(t); }
  }
  pre.ownerDocument = { defaultView: { ResizeObserver: RO }, createElement: fakeEl };
  const entry = { outPre: pre, outBox: fakeEl('div'), outMore: fakeEl('button'), outOpen: fakeEl('button') };
  const out = 'one\ntwo is long\nthree\nfour\nfive';
  /* What chat.js showOutput does for a short output on a Claude Code page: no count, the lines painted, then the foot. */
  const showOutput = () => {
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    L.paint(entry, out, 'sh five.sh', false, !!entry.outAll);
    F.foot(entry, !!entry.outAll);
  };
  const cutSecond = () => { pre.children[1].scrollWidth = 400; };
  showOutput();
  cutSecond();
  for (const o of observers) o.cb([...o.on].map((target) => ({ target })));
  assert.equal(entry.outMore.textContent, 'Show more');
  assert.equal(entry.outMore.hidden, false);
  globalThis.ClaudeOutLines = L;
  try {
    const show = (all) => { entry.outAll = all; showOutput(); if (!all) cutSecond(); };
    F.press(entry, entry.outMore, false, show, fakeScroller());
    assert.equal(entry.outMore.textContent, 'Show less');
    assert.equal(entry.outOpen.hidden, false);
    assert.deepEqual(pre.children.map((s) => s.className), Array(5).fill('out-line out-wraps'), 'every line wraps');
    F.press(entry, entry.outMore, false, show, fakeScroller());
    assert.equal(entry.outMore.hidden, false, 'Show more is back with no wait for the box to be measured again');
    assert.equal(entry.outMore.textContent, 'Show more');
    assert.ok(!F.isLess(entry.outMore));
    assert.equal(entry.outOpen.hidden, false, 'Open in editor beside it');
    assert.equal(entry.outMore.calls.filter((c) => c[0] === 'focus').length, 2, 'the button kept the focus each time');
  } finally {
    delete globalThis.ClaudeOutLines;
  }
});

test('a held Enter or Space on the button does nothing more; a press, or another key, is left to it', () => {
  const b = fakeEl('button');
  F.holds(b);
  const key = (k, repeat) => { const ev = { key: k, repeat, prevented: false, preventDefault() { this.prevented = true; } }; b.dispatch('keydown', ev); return ev.prevented; };
  assert.equal(key('Enter', true), true);
  assert.equal(key(' ', true), true);
  assert.equal(key('Enter', false), false);
  assert.equal(key(' ', false), false);
  assert.equal(key('ArrowDown', true), false);
  assert.equal(key('Tab', true), false);
});

/* ---------- the style sheet ---------- */

test('Show less\'s arrow points up and is not read out, its words underlined in a high contrast theme, on a Claude Code page only', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, 'body[data-agent="Claude Code"] .out-more.out-less::after'), { content: "'\\eab7' / ''" },
    'the codicon arrow up, with no words for a screen reader');
  assert.deepEqual(of(rules, 'body.vscode-high-contrast[data-agent="Claude Code"] .out-more.out-less > .out-words'), { 'text-decoration': 'underline', 'text-underline-offset': '2px' },
    'its words underlined, not the arrow: a flex item would take the underline of the button too');
  assert.deepEqual(of(rules, 'body.vscode-high-contrast[data-agent="Claude Code"] .out-more.out-less'), {}, 'not the button itself');
  for (const r of rules) {
    assert.match(r.selector, /\[data-agent="Claude Code"\]/, `${r.selector}: on a Claude Code page only`);
    assert.match(r.selector, /\.out-more\.out-less/, `${r.selector}: Show less alone`);
  }
});

/* ---------- the page ---------- */

test('the page folds a whole output again with Show less on a Claude Code page only, its other pages as they were', () => {
  assert.match(PAGE, /const OF = AGENT === 'Claude Code' && window\.ClaudeOutFold \? window\.ClaudeOutFold : null;/);
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  assert.ok(body.indexOf('if (OF && shell) OF.foot(entry, !!entry.outAll);') > body.indexOf('if (OL) OL.paint('),
    'the foot of a command\'s box, after the page and its lines have set it');
  assert.match(body, /entry\.outOpen\.hidden = !\(shell && \(fold \|\| \(entry\.outAll && P\.headFold\(result\)\)\)\);/, 'other pages keep their foot');
  assert.match(PAGE, /entry\.outMore\.hidden = true;\n\s*if \(OF\) OF\.holds\(entry\.outMore\);/, 'the button takes no held key\'s repeat');
  assert.match(PAGE, /const more = target\.closest\('button\.out-more'\);[\s\S]{0,200}const show = \(all\) => \{\n\s*entry\.outAll = all;[\s\S]{0,300}if \(OF\) OF\.press\(entry, more, e\.detail === 0, show, log\);\n\s*else show\(true\);/,
    'a press from the keyboard has no pointer\'s click count; the log keeps the button in place');
  assert.match(PAGE, /!entry\.outMore\.hidden && !\(OF && OF\.isLess\(entry\.outMore\)\)\);/, 'a box that shows the whole output does not open in an editor on a click');
});

test('the page loads Show less\'s style after chat.css and its script before chat.js', () => {
  assert.ok(at('claude-out-fold.css') > at('chat.css'));
  assert.ok(at('claude-out-fold.js') > at('claude-out-lines.js') && at('claude-out-fold.js') < at('chat.js'));
});
