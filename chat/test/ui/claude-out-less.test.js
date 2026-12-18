// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The foot of a command's output box on any agent's page once it shows the whole output where no other fold draws
 * one, a short listing's and a failed command's, and every long one's on a Codex page (media/claude-out-less.js,
 * media/claude-out-less.css and their wiring in media/chat.js and src/ui/page-files.js), as the Claude Code panel's new
 * look has it: Show less, its arrow pointing up, with Open in editor at its right; Show less folds the box back to its
 * count of more lines, or to Show more while a line is cut, the button keeping the focus and its place in the view; a
 * held Enter or Space does nothing more. The fold over an output's middle and a long listing's keep their own Show less.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const F = require(path.join(ROOT, 'media', 'claude-out-less.js'));
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-less.css'), 'utf8');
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
  assert.ok(entry.outMore.classList.contains('out-foot-less'));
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
  let folded = 0;
  const measured = [];
  globalThis.ClaudeOutLines = { foot: (e) => measured.push(['lines', e]) };
  globalThis.ClaudeFailedOut = { measure: (e) => measured.push(['failed', e]) };
  try {
    const log = fakeScroller();
    F.fold(entry, b, false, () => { folded += 1; F.foot(entry, false); }, log);
    assert.equal(folded, 1, 'the page folds the box');
    assert.deepEqual(measured, [['lines', entry], ['failed', entry]], 'its foot is measured at once, a command\'s box or a failed one\'s, for Show more where a line is cut');
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }]], 'the focus stays on the button, nothing scrolled into view for a pointer');
    assert.deepEqual(log.calls, [{ top: -315, behavior: 'instant' }], 'the log scrolled up by as much as the box shrank');
    /* From the keyboard, the button is then scrolled into the view if it left it. */
    F.foot(entry, true);
    b.tops = [300, 300];
    b.calls.length = 0;
    const log2 = fakeScroller();
    F.fold(entry, b, true, () => F.foot(entry, false), log2);
    assert.deepEqual(b.calls, [['focus', { preventScroll: true }], ['scrollIntoView', { block: 'nearest' }]]);
    assert.deepEqual(log2.calls, [], 'not scrolled when the button did not move');
  } finally {
    delete globalThis.ClaudeOutLines;
    delete globalThis.ClaudeFailedOut;
  }
});

test('once the page shows the whole output, the button, now Show less, keeps the focus, in view after a key', () => {
  const entry = fakeEntry();
  const b = entry.outMore;
  b.textContent = '7 more lines';
  F.foot(entry, true);
  F.shown(b, false);
  assert.equal(b.textContent, 'Show less', 'the same button now says Show less');
  assert.deepEqual(b.calls, [['focus', { preventScroll: true }]], 'a pointer\'s press leaves the log where it is');
  b.calls.length = 0;
  F.shown(b, true);
  assert.deepEqual(b.calls, [['focus', { preventScroll: true }], ['scrollIntoView', { block: 'nearest' }]]);
  b.calls.length = 0;
  b.hidden = true;
  F.shown(b, true);
  assert.deepEqual(b.calls, [], 'a button the page hid gets nothing');
});

test('a box that has nothing cut once folded loses its button, and the press does no more', () => {
  const entry = fakeEntry();
  F.foot(entry, true);
  const b = entry.outMore;
  const log = fakeScroller();
  F.fold(entry, b, true, () => { F.foot(entry, false); b.hidden = true; }, log);
  assert.deepEqual(b.calls, [], 'no focus given to a hidden button, nothing scrolled');
  assert.deepEqual(log.calls, []);
});

test('Show less on a short output brings Show more back at once where a line is still cut, before the box is measured again', () => {
  const entry = fakeEntry();
  /* What chat.js showOutput does for a short listing on a Claude Code page: no count, the foot hidden until the box is
     measured (ClaudeOutLines.foot, which here finds a line cut), then this module's foot. */
  const showOutput = () => {
    entry.outMore.hidden = true;
    entry.outOpen.hidden = true;
    F.foot(entry, !!entry.outAll);
  };
  const measure = (e) => { e.outMore.hidden = false; e.outOpen.hidden = false; if (e.outMore.textContent !== 'Show more') e.outMore.textContent = 'Show more'; };
  showOutput();
  measure(entry);
  globalThis.ClaudeOutLines = { foot: measure };
  try {
    entry.outAll = true;
    showOutput();
    F.shown(entry.outMore, false);
    assert.equal(entry.outMore.textContent, 'Show less');
    assert.equal(entry.outOpen.hidden, false, 'Open in editor beside it');
    F.fold(entry, entry.outMore, false, () => { entry.outAll = false; showOutput(); }, fakeScroller());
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

test('Show less\'s arrow points up and is not read out on every page, its words underlined in a high contrast theme where the count is', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, 'body[data-agent] .out-more.out-foot-less::after'), { content: "'\\eab7' / ''" },
    'the codicon arrow up, with no words for a screen reader, on any agent\'s page: a Codex page\'s count has the icon font\'s chevron down (chat.css)');
  assert.deepEqual(of(rules, 'body.vscode-high-contrast[data-agent]:not([data-agent="Codex"]) .out-more.out-foot-less > .out-words'), { 'text-decoration': 'underline', 'text-underline-offset': '2px' },
    'its words underlined, not the arrow: a flex item would take the underline of the button too');
  assert.deepEqual(of(rules, 'body.vscode-high-contrast[data-agent]:not([data-agent="Codex"]) .tool-out .out-foot > .out-more.out-foot-less'), { 'text-decoration': 'none' },
    'not the button itself, which claude-out-fold.css underlines as a count on a Claude Code or OpenCode page');
  for (const r of rules) assert.match(r.selector, /\.out-more\.out-foot-less/, `${r.selector}: this Show less alone`);
  /* On a Claude Code or OpenCode page claude-out-fold.css draws the arrow as the new look's caret, by a rule that comes
     first in its cascade: it names the box, one class more than this one. */
  const FOLD = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-fold.css'), 'utf8');
  assert.ok(FOLD.includes('body:not([data-agent="Codex"]) .tool-out .out-more.out-foot-less::after'), 'the caret there, by a rule that names the box');
  /* claude-out-tail.css draws the page's other Show less by its own class, which this one does not take. */
  assert.ok(!CSS.replace(/\/\*[\s\S]*?\*\//g, '').includes('.out-less'), 'no rule of the other Show less');
});

/* ---------- the page ---------- */

test('the page folds a whole output again with this Show less on every page, where no other fold draws one', () => {
  assert.match(PAGE, /const OF = window\.ClaudeOutLess \? window\.ClaudeOutLess : null;/, 'on a Codex and an OpenCode page too, not on a Claude Code page alone');
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  const foot = 'if (OF && shell) OF.foot(entry, !!entry.outAll && !tailed && !(entry.outLess && entry.outLess.isConnected));';
  assert.ok(body.includes(foot), 'not under an output folded over its middle, nor under a long listing\'s own Show less');
  assert.ok(body.indexOf(foot) > body.indexOf('window.ClaudeOutLines.less(entry'), 'after the page, its lines and the other folds have set the foot');
  assert.match(PAGE, /entry\.outMore\.hidden = true;\n\s*if \(OF\) OF\.holds\(entry\.outMore\);/, 'the button takes no held key\'s repeat');
  const press = PAGE.match(/const more = target\.closest\('button\.out-more'\);[\s\S]*?\n {6}return;\n {4}\}/);
  assert.ok(press, 'the press of the button is found');
  assert.match(press[0], /if \(OF && OF\.isLess\(more\) && !\('whole' in more\.dataset\)\) \{\n\s*OF\.fold\(entry, more, e\.detail === 0, \(\) => \{\n\s*entry\.outAll = false;\n\s*entry\.outPresses = 0;[\s\S]*?\}, log\);\n\s*return;\n\s*\}/,
    'Show less folds it, a key\'s press having no pointer\'s click count, the log keeping the button in place; Find in session\'s whole output is left to the page');
  assert.ok(press[0].indexOf('OF.fold(') < press[0].indexOf("const whole = 'whole' in more.dataset;"), 'before the page\'s own presses');
  assert.match(press[0], /showOutput\(entry, declined \? declined\.reason : entry\.item\.result \|\| ''\);\n\s*\/\*[^*]*\*\/\n\s*if \(OF && OF\.isLess\(more\)\) OF\.shown\(more, e\.detail === 0\);/,
    'turned into Show less, the button keeps the focus');
  assert.match(PAGE, /!entry\.outMore\.hidden && !\(OF && OF\.isLess\(entry\.outMore\)\)\);/, 'a box that shows the whole output does not open in an editor for this button');
});

test('the page loads this Show less\'s style after the other folds\' and its script before chat.js', () => {
  assert.ok(at('claude-out-less.css') > at('chat.css') && at('claude-out-less.css') > at('claude-out-fold.css') && at('claude-out-less.css') > at('claude-out-tail.css'));
  assert.ok(at('claude-out-less.js') > at('claude-out-lines.js') && at('claude-out-less.js') < at('chat.js'));
});
