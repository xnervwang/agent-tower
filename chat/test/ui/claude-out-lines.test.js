// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command's output line by line on a Claude Code or OpenCode page (media/claude-out-lines.js, media/claude-out-lines.css
 * and their wiring in media/chat.js and src/ui/page-files.js), as the Claude Code panel's new look draws it: a line kept
 * on one row cut short with "…" and not scrolled sideways, the words whole for a copy; the last line of a command's
 * output, or all of a short one, wrapping with its rows set in; every line kept for a command that lists what it found
 * and for an output folded behind its count; Show more under a box with something cut; every line wrapping once the
 * whole output shows. A Codex page keeps the box's text as one run; a failed command's output is not drawn here
 * (claude-failed-out.test.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { at } = require('./page-order');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'media', 'claude-out-lines.js'));
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-lines.css'), 'utf8');
const PAGE = chatText.script();
const P = 'body[data-look="panel"] .tool-out.out-lined';

/* ---------- which commands list what they found ---------- */

test('a command each of whose steps lists what it found keeps every line of its output on one row', () => {
  for (const c of ['grep -rn "def " src', 'cat notes.txt', 'ls -la', 'cd src && ls', 'find . -name "*.js" | sort | uniq', 'head -n 20 a.txt',
    'sed -n 1,20p a.txt', 'rg TODO', 'git log --oneline -5', 'git status', 'git diff', 'git --no-pager diff HEAD~1', 'git -C repo show HEAD',
    'git --no-pager -C repo diff', 'grep -n "a|b" x.txt', "grep -n 'a;b' x.txt", 'cat a.txt | grep x', 'gh pr view 12', 'gh issue list --limit 5',
    'gh search repos tower', 'gh api repos/o/r/pulls', 'cat', 'ls\nls src']) {
    assert.equal(L.listsOnly(c), true, c);
    assert.equal(L.wrapsFrom(c, ['a', 'b', 'c'], false), 3, `${c}: none of its lines wraps`);
  }
});

test('any other command, a step that is unsure, an empty step or an open quote is not a listing', () => {
  for (const c of ['', '   ', 'sh long.sh', 'python3 x.py', 'npm test', 'git --no-pager log', 'git commit -m x', 'git -C repo log', 'echo hi',
    'cat $(ls)', 'cat `ls`', "grep $'a' x", 'find . -name x -exec rm {} ;', 'find . -delete', 'ls;', 'ls || cat a', '(cd src && ls)',
    'grep "open', "cat 'open", 'catalog x', 'ls\tsrc', 'sed -i s/a/b/ x', 'gh pr create', 'gh run view 5 --log', 'gh run view 5 --log-failed',
    'gh api -X POST repos/o/r', 'gh api repos/o/r/actions/runs/1/logs', 'gh api repos/o/r --method PATCH', 'grep x a | sh']) {
    assert.equal(L.listsOnly(c), false, JSON.stringify(c));
  }
});

/* ---------- which lines wrap ---------- */

test('of any other command, the last line wraps, all of three lines or fewer, none after two lines in columns', () => {
  const run = 'sh run.sh';
  assert.equal(L.wrapsFrom(run, ['one'], false), 0, 'a line alone wraps');
  assert.equal(L.wrapsFrom(run, ['a', 'b', 'c'], false), 0, 'three lines all wrap');
  assert.equal(L.wrapsFrom(run, ['a', 'b', 'c', 'd'], false), 3, 'of four, only the last');
  assert.equal(L.wrapsFrom(run, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], false), 7, 'of eight, only the last');
  assert.equal(L.wrapsFrom(run, ['a', 'name  size', 'c'], false), 2, 'three lines with one in columns: the last wraps');
  assert.equal(L.wrapsFrom(run, ['a', 'x\ty', 'z  w'], false), 3, 'the last two in columns: none wraps');
  assert.equal(L.wrapsFrom(run, ['x\ty'], false), 0, 'one line in columns alone still wraps');
  assert.equal(L.wrapsFrom(run, ['a', 'b', 'c', 'd', 'e'], true), 5, 'an output folded behind its count keeps every line');
  assert.equal(L.wrapsFrom('grep x', ['a'], false), 1, 'a listing keeps its one line');
});

test('a wrapping line is set in by its leading spaces and two characters more, ten at most, two with a tab', () => {
  assert.equal(L.hang('plain'), 2);
  assert.equal(L.hang('    four'), 6);
  assert.equal(L.hang(`${' '.repeat(12)}deep`), 10);
  assert.equal(L.hang('  \tx'), 2);
  assert.equal(L.hang(''), 2);
  assert.deepEqual(L.lineShapes('sh five.sh', 'one\n    two\nthree\nfour\nfive\n', false).map((s) => [s.line, s.wraps, s.clamp, s.hang]), [
    ['one', false, false, 2], ['    two', false, false, 2], ['three', false, false, 2], ['four', false, false, 2], ['five', true, true, 2]],
  'a last line break makes no line; only the last wraps, cut to two rows after kept lines');
  assert.deepEqual(L.lineShapes('sh short.sh', 'alpha\n  beta\nomega', false).map((s) => [s.wraps, s.clamp, s.hang]), [
    [true, false, 2], [true, false, 4], [true, false, 2]], 'all of a short output wraps, none of it cut to two rows');
  assert.deepEqual(L.lineShapes('grep x', 'a\n    b\nc\nd\ne', false, true).map((s) => [s.wraps, s.clamp, s.hang]), [
    [true, false, 2], [true, false, 6], [true, false, 2], [true, false, 2], [true, false, 2]],
  'the whole output, shown after Show more, wraps every line, a listing\'s too, none cut to two rows');
});

/* ---------- the box ---------- */

/* A stand-in for the few parts of the DOM the box's lines use, with a ResizeObserver a test fires itself: each part
   has its sizes, a line height of LH, a place on the page (`top`) and its attributes; the box's foot holds the count and
   Open in editor. */
const LH = 20;
function fakeBox() {
  const observers = [];
  class RO {
    constructor(cb) { this.cb = cb; this.on = new Set(); observers.push(this); }
    observe(t) { this.on.add(t); }
    unobserve(t) { this.on.delete(t); }
  }
  const classList = (o) => ({
    add: (c) => { const s = new Set(o.className.split(' ').filter(Boolean)); s.add(c); o.className = [...s].join(' '); },
    remove: (c) => { o.className = o.className.split(' ').filter((x) => x && x !== c).join(' '); },
    toggle: (c, on) => { if (on) o.classList.add(c); else o.classList.remove(c); },
    contains: (c) => o.className.split(' ').includes(c),
  });
  const win = { ResizeObserver: RO, getComputedStyle: () => ({ lineHeight: `${LH}px`, paddingTop: '0px', paddingBottom: '0px' }) };
  const doc = { defaultView: win, activeElement: null };
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', textContent: '', props: {}, attrs: {}, heard: {}, parent: null,
      scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20, scrollTop: 0, top: 0, clicks: 0 };
    o.ownerDocument = doc;
    o.classList = classList(o);
    o.style = { setProperty: (k, v) => { o.props[k] = v; }, removeProperty: (k) => { delete o.props[k]; } };
    o.dataset = {};
    o.setAttribute = (k, v) => { o.attrs[k] = String(v); };
    o.getAttribute = (k) => (k in o.attrs ? o.attrs[k] : null);
    o.hasAttribute = (k) => k in o.attrs;
    o.removeAttribute = (k) => { delete o.attrs[k]; };
    o.addEventListener = (type, fn) => { o.heard[type] = fn; };
    o.focus = () => { doc.activeElement = o; };
    o.click = () => { o.clicks++; };
    o.getBoundingClientRect = () => ({ top: o.top, bottom: o.top + o.clientHeight });
    o.remove = () => { if (o.parent) { o.parent.children = o.parent.children.filter((k) => k !== o); o.parent = null; } };
    o.after = (k) => { k.remove(); const kids = o.parent.children; kids.splice(kids.indexOf(o) + 1, 0, k); k.parent = o.parent; };
    Object.defineProperty(o, 'previousElementSibling', { get: () => (o.parent ? o.parent.children[o.parent.children.indexOf(o) - 1] || null : null) });
    Object.defineProperty(o, 'isConnected', { get: () => !!o.parent });
    return o;
  };
  doc.createElement = make;
  const pre = make('pre');
  pre.children = [];
  pre.replaceChildren = (...kids) => { pre.children = kids; pre.textContent = kids.map((k) => k.textContent).join(''); };
  const foot = make('div');
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  foot.children = [entry.outMore, entry.outOpen];
  for (const b of foot.children) b.parent = foot;
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  const fire = () => { for (const o of observers) o.cb([...o.on].map((target) => ({ target }))); };
  return { entry, pre, foot, observers, fire, doc };
}

test('the box draws a block per line, its words whole with the line breaks between them, and its own class', () => {
  const { entry, pre } = fakeBox();
  entry.outShown = 'what was there';
  L.paint(entry, 'one\n    four: indented\nfive\nsix\n', 'sh five.sh', false);
  assert.deepEqual(pre.children.map((s) => [s.className, s.textContent, s.props['--hang'] || '']), [
    ['out-line', 'one\n', ''], ['out-line', '    four: indented\n', ''], ['out-line', 'five\n', ''], ['out-line out-wraps out-clamp', 'six', '']]);
  assert.equal(pre.textContent, 'one\n    four: indented\nfive\nsix', 'the box holds the output as it was, for a copy and a search');
  assert.ok(entry.outBox.classList.contains('out-lined'));
  assert.equal(entry.outShown, null, 'a later write of the text as one run is not skipped');
  L.paint(entry, 'a\n  b\nc', 'sh short.sh', false);
  assert.deepEqual(pre.children.map((s) => [s.className, s.props['--hang'] || '']), [['out-line out-wraps', ''], ['out-line out-wraps', '4ch'], ['out-line out-wraps', '']]);
  L.clear(entry);
  assert.ok(!entry.outBox.classList.contains('out-lined'), 'cleared, the box is its text as one run again');
  assert.equal(entry.outLined, null);
});

test('a box not folded shows Show more and Open in editor once a line is cut, measured as its size changes', () => {
  const { entry, pre, observers, fire } = fakeBox();
  L.paint(entry, 'alpha\nbeta\nomega', 'cat short.txt', false);
  assert.equal(observers.length, 1, 'one observer for the page');
  assert.ok(observers[0].on.has(pre), 'the box is watched');
  fire();
  assert.equal(entry.outMore.hidden, true, 'nothing cut, no Show more');
  pre.children[1].scrollWidth = 400;
  fire();
  assert.equal(entry.outMore.hidden, false);
  assert.equal(entry.outMore.textContent, L.SHOW_MORE);
  assert.equal(entry.outOpen.hidden, false, 'with Open in editor beside it');
  /* The page sets the foot for the output again, then paints the same lines: Show more stays. */
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  L.paint(entry, 'alpha\nbeta\nomega', 'cat short.txt', false);
  assert.equal(entry.outMore.hidden, false, 'kept until it is measured again');
  pre.children[1].scrollWidth = 100;
  fire();
  assert.equal(entry.outMore.hidden, true, 'once nothing is cut, it goes');
  /* A wrapping line with two rows or more left out counts as cut. */
  L.paint(entry, 'a\nb\nc\nd', 'sh four.sh', false);
  pre.children[3].scrollHeight = 4 * LH;
  fire();
  assert.equal(entry.outMore.hidden, false, 'a wrapping line cut to two rows of four shows Show more');
  /* Folded, the box is not watched and its foot is the page's count. */
  entry.outMore.hidden = false;
  entry.outMore.textContent = '7 more lines';
  L.paint(entry, 'a\nb\nc\nd\ne', 'grep x', true);
  assert.ok(!observers[0].on.has(pre), 'a folded box is not watched');
  fire();
  assert.equal(entry.outMore.textContent, '7 more lines');
  /* The whole output is not watched either, and has no Show more of its own. */
  L.paint(entry, 'a\nb', 'sh x.sh', false);
  assert.ok(observers[0].on.has(pre));
  entry.outMore.hidden = true;
  L.paint(entry, 'a\nb', 'sh x.sh', false, true);
  assert.ok(!observers[0].on.has(pre), 'the whole output is not watched');
  pre.children[0].scrollWidth = 400;
  fire();
  assert.equal(entry.outMore.hidden, true, 'nor does it show Show more');
  assert.deepEqual(pre.children.map((s) => s.className), ['out-line out-wraps', 'out-line out-wraps']);
  L.paint(entry, 'a\nb', 'sh x.sh', false);
  L.clear(entry);
  assert.ok(!observers[0].on.has(pre), 'nor a cleared one');
});

test('an output of more than 250 characters has its wrapping lines cut to two rows, one long line alone too', () => {
  const x300 = 'x'.repeat(300);
  assert.equal(L.OPENS_PAST, 250);
  assert.deepEqual(L.lineShapes('python3 -c "print(1)"', x300, false).map((s) => [s.wraps, s.clamp]), [[true, true]], 'one line of 300 characters: cut to two rows');
  assert.deepEqual(L.lineShapes('sh a.sh', 'y'.repeat(250), false).map((s) => [s.wraps, s.clamp]), [[true, false]], 'of 250: it wraps whole');
  const two = `${'a'.repeat(200)}\n${'b'.repeat(200)}`;
  assert.deepEqual(L.lineShapes('sh a.sh', two, false).map((s) => [s.wraps, s.clamp]), [[true, true], [true, true]], 'two long lines: each cut to two rows');
  assert.deepEqual(L.lineShapes('sh a.sh', x300, false, true).map((s) => s.clamp), [false], 'the whole output, after Show more: none cut');
  assert.deepEqual(L.lineShapes('cat a.txt', x300, false).map((s) => s.wraps), [false], 'a listing keeps its line on one row');
});

test('a long line cut to two rows shows Show more and Open in editor, the one row more it would need shown instead', () => {
  const { entry, pre, fire } = fakeBox();
  const x300 = 'x'.repeat(300);
  L.paint(entry, x300, 'python3 -c "print(1)"', false);
  assert.deepEqual(pre.children.map((s) => s.className), ['out-line out-wraps out-clamp']);
  pre.children[0].scrollHeight = 5 * LH;
  pre.children[0].clientHeight = 2 * LH;
  fire();
  assert.deepEqual([entry.outMore.hidden, entry.outMore.textContent, entry.outOpen.hidden, pre.classList.contains('out-row-spare')], [false, L.SHOW_MORE, false, false],
    'three rows left out: Show more and Open in editor under it');
  pre.children[0].scrollHeight = 3 * LH;
  fire();
  assert.equal(pre.classList.contains('out-row-spare'), true, 'one row left out: it shows too');
  assert.equal(entry.outMore.hidden, true, 'and nothing is cut');
  assert.equal(L.cutRows(pre), 1, 'still counted against two rows, so that the next measure holds');
  pre.children[0].scrollHeight = 2 * LH;
  fire();
  assert.equal(pre.classList.contains('out-row-spare'), false, 'none left out: no row spared');
  /* A kept line cut short at the box's edge has Show more however few rows the wrapping ones leave out. */
  L.paint(entry, `a\nb\nc\n${x300}`, 'sh four.sh', false);
  pre.children[0].scrollWidth = 400;
  pre.children[3].scrollHeight = 3 * LH;
  fire();
  assert.equal(L.cutRows(pre), Infinity);
  assert.deepEqual([pre.classList.contains('out-row-spare'), entry.outMore.hidden], [false, false], 'a kept line cut short: no row spared, Show more');
  pre.classList.add('out-row-spare');
  L.paint(entry, 'a\nb', 'sh x.sh', false, true);
  assert.equal(pre.classList.contains('out-row-spare'), false, 'drawn afresh, the box gives no row until measured again');
});

/* A listing of `n` lines of `len` characters each (those numbered in `blank` blank) drawn whole after `presses` presses
   of its count in the stand-in box, whose text is `width` pixels wide at a font of 11.05px, 40 columns at 280 (or 0, not
   laid out yet); Show less made as the page has it after the box is drawn. */
function pressedListing(n, presses, { len = 30, width = 280, blank = [] } = {}) {
  const f = fakeBox();
  const { entry, pre } = f;
  f.doc.defaultView.getComputedStyle = () => ({ lineHeight: `${LH}px`, paddingTop: '0px', paddingBottom: '0px', paddingLeft: '4px', paddingRight: '4px', fontSize: '11.05px' });
  pre.clientWidth = width ? width + 8 : 0;
  const line = (i) => (blank.includes(i + 1) ? '' : `${String(i + 1).padStart(3, '0')} ${'x'.repeat(Math.max(0, len - 4))}`);
  f.lines = Array.from({ length: n }, (_, i) => line(i));
  f.draw = () => {
    entry.outAll = true;
    L.paint(entry, f.lines.join('\n'), 'ls -la', false, true, { total: n });
    L.less(entry, true);
    return f;
  };
  entry.outPresses = presses;
  return f.draw();
}
const shownText = (pre) => pre.children.filter((x) => x.classList.contains('out-line')).map((x) => x.textContent.replace(/\n$/, ''));

test('a listing pressed open shows its first five lines and as many more as take 40 rows, the rest counted under it', () => {
  const { entry, pre, foot, lines } = pressedListing(60, 1);
  assert.deepEqual(shownText(pre), lines.slice(0, 45), 'lines of a row each: five and 40 more, as the panel shows sixty');
  assert.deepEqual(pre.children.map((x) => x.className).filter((c) => c !== 'out-line out-wraps'), ['out-rest'], 'every line wraps, the rest after them');
  const rest = pre.children[pre.children.length - 1];
  assert.deepEqual([rest.hidden, rest.textContent], [true, lines.slice(45).join('\n')], 'the rest hidden for a copy of the box');
  assert.deepEqual([entry.outMore.hidden, entry.outMore.textContent, entry.outMore.title], [false, '15 more lines', '']);
  assert.deepEqual(foot.children, [entry.outMore, entry.outLess, entry.outOpen], 'then Show less, then Open in editor, under the box');
  assert.equal(entry.outOpen.hidden, false);
  assert.equal(entry.outBox.classList.contains('out-whole'), true, 'the box as tall as the lines it shows');
  assert.equal(pre.children.includes(entry.outLess), false, 'no Show less in the box at the right of its first line');
});

test('a press counts each line in the rows it wraps onto at the box\'s width, measured when it is pressed', () => {
  const two = pressedListing(36, 1, { len: 60 });
  assert.deepEqual([shownText(two.pre).length, two.entry.outMore.textContent], [25, '11 more lines'], 'lines of two rows each at 40 columns: five and 20 more');
  /* Measured at the press: the box made wider after it shows as many as before, until the next press. */
  two.pre.clientWidth = 1000;
  two.draw();
  assert.equal(shownText(two.pre).length, 25, 'the columns of the press are kept');
  two.entry.outPresses = 2;
  two.draw();
  assert.deepEqual([shownText(two.pre).length, two.entry.outMore.hidden], [36, true], 'pressed again at its new width, 120 rows show all 36');
  /* Folded by Show less and pressed again: measured afresh, a line of 60 one row at the new width. */
  two.entry.outPresses = 0;
  L.paint(two.entry, two.lines.slice(0, 5).join('\n'), 'ls -la', true, false, { total: 36, rest: two.lines.slice(5).join('\n') });
  two.entry.outPresses = 1;
  two.draw();
  assert.deepEqual([shownText(two.pre).length, two.entry.outMore.hidden], [36, true], 'pressed again once folded, its rows counted at the width it has then');
  const near = pressedListing(48, 1);
  assert.deepEqual([shownText(near.pre).length, near.entry.outMore.hidden], [48, true], 'three left past the 40: all of them, no count');
  const unlaid = pressedListing(60, 1, { width: 0 });
  assert.equal(shownText(unlaid.pre).length, 45, 'a box not laid out is taken to be 40 columns wide');
  const wide = pressedListing(14, 1, { len: 4000 });
  const cut = wide.pre.children.filter((x) => x.classList.contains('out-rows'));
  assert.deepEqual([shownText(wide.pre).length, cut.length, cut[0] && cut[0].props['--rows'], wide.entry.outMore.textContent], [9, 9, '10', '5 more lines'],
    'lines far longer than the box share the 40 rows four ways, each cut to ten rows');
});

test('the count pressed from the keyboard until all show gives the focus to Show less; Find in session\'s whole output has no count', () => {
  const f = pressedListing(60, 1);
  f.entry.outMore.focus();
  f.entry.outPresses = 2;
  f.draw();
  assert.deepEqual([shownText(f.pre).length, f.entry.outMore.hidden, f.doc.activeElement === f.entry.outLess], [60, true, true]);
  const found = pressedListing(300, 0);
  assert.deepEqual([shownText(found.pre).length, found.entry.outMore.hidden, found.entry.outBox.classList.contains('out-whole')], [300, true, true]);
  L.less(found.entry, false);
  assert.deepEqual([found.entry.outLess.isConnected, found.entry.outBox.classList.contains('out-whole')], [false, false], 'folded: no Show less');
});

test('the box of an output of more than three lines or 250 characters, shown whole or cut, is a stop of the Tab key, Enter or Space opening it in an editor', () => {
  const { entry, pre, fire } = fakeBox();
  L.paint(entry, 'a\nb\nc', 'sh short.sh', false);
  fire();
  assert.deepEqual([pre.hasAttribute('tabindex'), entry.outOpen.hasAttribute('tabindex')], [false, false], 'three short lines, none cut: no stop, Open in editor one');
  L.paint(entry, 'a\nb\nc', 'cat short.txt', false);
  pre.children[1].scrollWidth = 400;
  fire();
  assert.equal(pre.getAttribute('tabindex'), '0', 'a line cut short: a stop');
  pre.children[1].scrollWidth = 100;
  fire();
  assert.equal(pre.hasAttribute('tabindex'), false, 'nothing cut again: none');
  L.paint(entry, 'a\nb', 'sh x.sh', false, true);
  assert.equal(pre.getAttribute('tabindex'), '0', 'shown whole after Show more: a stop');
  L.paint(entry, 'a\nb\nc\nd', 'sh four.sh', false);
  assert.deepEqual([pre.getAttribute('tabindex'), pre.getAttribute('aria-description'), entry.outOpen.getAttribute('tabindex'), 'outStop' in pre.dataset],
    ['0', 'Press Enter to open the full text in an editor tab', '-1', true], 'four lines: the box a stop in the panel\'s words, Open in editor out of the order');
  L.paint(entry, 'x'.repeat(251), 'sh x.sh', false);
  assert.equal(pre.getAttribute('tabindex'), '0', 'one line of 251 characters: a stop');
  L.paint(entry, 'a\nb\nc\nd\ne', 'grep x', true, false, { total: 12 });
  assert.equal(pre.getAttribute('tabindex'), '0', 'folded behind its count: a stop, the whole output counted');
  const key = (k, o = {}) => { let stopped = false; pre.heard.keydown({ target: pre, key: k, repeat: false, preventDefault: () => { stopped = true; }, ...o }); return stopped; };
  assert.equal(key('Enter'), true);
  assert.equal(entry.outOpen.clicks, 1, 'Enter opens the output as Open in editor does');
  key(' ');
  key('Enter', { repeat: true });
  key('Enter', { target: entry.outMore });
  key('a');
  assert.equal(entry.outOpen.clicks, 2, 'Space too; not a held key, a key on something in it or any other key');
  /* Focused from the keyboard the row is ringed; from the pointer, not. */
  pre.matches = () => true;
  pre.heard.focus();
  assert.equal(entry.outBox.classList.contains('out-ringed'), true);
  pre.heard.blur();
  assert.equal(entry.outBox.classList.contains('out-ringed'), false);
  pre.matches = () => false;
  pre.heard.focus();
  assert.equal(entry.outBox.classList.contains('out-ringed'), false);
  L.paint(entry, 'a\nb', 'sh x.sh', false);
  assert.deepEqual([pre.hasAttribute('tabindex'), pre.hasAttribute('aria-description'), entry.outOpen.hasAttribute('tabindex'), 'outStop' in pre.dataset],
    [false, false, false, false], 'a short output again: no stop');
  L.paint(entry, 'a\nb\nc\nd', 'sh four.sh', false);
  L.clear(entry);
  assert.equal(pre.hasAttribute('tabindex'), false, 'cleared: no stop');
});

/* ---------- the style sheet ---------- */

test('a kept line is cut short with an ellipsis and clipped, a wrapping one wraps anywhere set in, a cut one has two rows', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, `${P} .out-line`), { display: 'block', overflow: 'clip', 'white-space': 'pre', 'text-overflow': 'ellipsis' });
  assert.deepEqual(of(rules, `${P} .out-wraps`), { 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere', 'text-indent': 'var(--hang, 2ch) hanging' });
  assert.deepEqual(of(rules, `${P} .out-clamp`), { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': '2', overflow: 'hidden' });
  assert.ok(rules.every((r) => r.selector.startsWith('body[data-look="panel"]')), 'a Codex page keeps its own box');
  assert.ok(!/(?:^|[^\w-])(?:scroll|auto)(?:;|\s)/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'nothing in the lines scrolls');
  assert.equal(of(rules, `${P} pre.out-row-spare .out-clamp`)['-webkit-line-clamp'], '3', 'a row spared shows');
  assert.deepEqual(of(rules, `${P} .out-rows`), { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': 'var(--rows)', overflow: 'hidden' },
    'a pressed listing\'s line longer than its share cut to it');
  assert.deepEqual(of(rules, `${P} .out-wrap > pre[data-out-stop]:focus-visible`), { outline: 'none' }, 'the box draws no ring of its own');
  assert.deepEqual(of(rules, 'body[data-look="panel"] .tool-out.out-lined.out-ringed'),
    { outline: 'var(--at-focus-outline, 1px solid var(--vscode-focusBorder))', 'outline-offset': '-2px', 'border-radius': '0 0 7px 7px' }, 'its row ringed 2px inside its edge');
});

/* ---------- the page ---------- */

test('the page draws a command\'s output line by line on a Claude Code or OpenCode page, not on Codex\'s nor for a failed command', () => {
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  assert.match(body, /const linesOf = hook\('outLines'\);\n\s*const OL = linesOf \? linesOf\(shell, it\) : null;/);
  assert.match(PAGE, /function outLines\(shell, it\) \{\n\s*return shell && it\.state !== 'error' \? window\.ClaudeOutLines : null;/);
  assert.match(body, /if \(!OL\) \{\n\s*if \(window\.ClaudeOutLines\) window\.ClaudeOutLines\.clear\(entry\);\n\s*(?:if \(!FO\) )?setText\(entry, 'outShown', entry\.outPre, fold \? fold\.head : result\);\n\s*\}/,
    'any other box gets its text as one run, its lines cleared');
  /* The lines are painted after the page has set the box's foot, which paint may show Show more in. */
  assert.ok(body.indexOf('OL.paint(entry, fold ? fold.head : result, command, !!fold, !!entry.outAll,') > body.indexOf("entry.outMore.title = 'Show the whole output';"),
    'painted, with whether it is the whole output, after the page has set its foot');
  assert.match(PAGE, /P\.partCut\(\[\.\.\.box\.querySelectorAll\('pre, \.out-line'\)\]/, 'a line cut short makes the box open in an editor on a click');
  /* Show more is the page's out-more button, whose click shows the whole output. */
  assert.match(PAGE, /const more = target\.closest\('button\.out-more'\);[\s\S]{0,1400}entry\.outAll = true;/);
});

test('the page loads the lines\' style after chat.css and their script before chat.js', () => {
  assert.ok(at('claude-out-lines.css') > at('chat.css'));
  assert.ok(at('claude-out-lines.js') >= 0 && at('claude-out-lines.js') < at('chat.js'));
});
