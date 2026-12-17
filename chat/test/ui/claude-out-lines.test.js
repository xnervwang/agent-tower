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
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-lines.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const P = 'body:not([data-agent="Codex"]) .tool-out.out-lined';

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

/* A stand-in for the few parts of the DOM the box's lines use, with a ResizeObserver a test fires itself. */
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
    contains: (c) => o.className.split(' ').includes(c),
  });
  const win = { ResizeObserver: RO };
  const doc = { defaultView: win };
  const make = (tag) => {
    const o = { tagName: tag.toUpperCase(), className: '', textContent: '', props: {}, scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20 };
    o.classList = classList(o);
    o.style = { setProperty: (k, v) => { o.props[k] = v; } };
    return o;
  };
  doc.createElement = make;
  const pre = make('pre');
  pre.ownerDocument = doc;
  pre.children = [];
  pre.replaceChildren = (...kids) => { pre.children = kids; pre.textContent = kids.map((k) => k.textContent).join(''); };
  const entry = { outPre: pre, outBox: make('div'), outMore: make('button'), outOpen: make('button') };
  entry.outMore.hidden = true;
  entry.outOpen.hidden = true;
  const fire = () => { for (const o of observers) o.cb([...o.on].map((target) => ({ target }))); };
  return { entry, pre, observers, fire };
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
  /* A wrapping line with rows left out counts as cut. */
  L.paint(entry, 'a\nb\nc\nd', 'sh four.sh', false);
  pre.children[3].scrollHeight = 66;
  fire();
  assert.equal(entry.outMore.hidden, false, 'a wrapping line cut to two rows shows Show more');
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

/* ---------- the style sheet ---------- */

test('a kept line is cut short with an ellipsis and clipped, a wrapping one wraps anywhere set in, a cut one has two rows', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, `${P} .out-line`), { display: 'block', overflow: 'clip', 'white-space': 'pre', 'text-overflow': 'ellipsis' });
  assert.deepEqual(of(rules, `${P} .out-wraps`), { 'white-space': 'pre-wrap', 'overflow-wrap': 'anywhere', 'text-indent': 'var(--hang, 2ch) hanging' });
  assert.deepEqual(of(rules, `${P} .out-clamp`), { display: '-webkit-box', '-webkit-box-orient': 'vertical', '-webkit-line-clamp': '2', overflow: 'hidden' });
  assert.ok(rules.every((r) => r.selector.startsWith('body:not([data-agent="Codex"])')), 'a Codex page keeps its own box');
  assert.ok(!/(?:^|[^\w-])(?:scroll|auto)(?:;|\s)/.test(CSS.replace(/\/\*[\s\S]*?\*\//g, '')), 'nothing in the lines scrolls');
});

/* ---------- the page ---------- */

test('the page draws a command\'s output line by line on a Claude Code or OpenCode page, not on Codex\'s nor for a failed command', () => {
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  assert.match(body, /const OL = AGENT !== 'Codex' && shell && it\.state !== 'error' \? window\.ClaudeOutLines : null;/);
  assert.match(body, /if \(!OL\) \{\n\s*if \(window\.ClaudeOutLines\) window\.ClaudeOutLines\.clear\(entry\);\n\s*(?:if \(!FO\) )?setText\(entry, 'outShown', entry\.outPre, fold \? fold\.head : result\);\n\s*\}/,
    'any other box gets its text as one run, its lines cleared');
  /* The lines are painted after the page has set the box's foot, which paint may show Show more in. */
  assert.ok(body.indexOf('if (OL) OL.paint(entry, fold ? fold.head : result, P.commandOf(it.input), !!fold, !!entry.outAll);') > body.indexOf("entry.outMore.title = 'Show the whole output';"),
    'painted, with whether it is the whole output, after the page has set its foot');
  assert.match(PAGE, /P\.partCut\(\[\.\.\.box\.querySelectorAll\('pre, \.out-line'\)\]/, 'a line cut short makes the box open in an editor on a click');
  /* Show more is the page's out-more button, whose click shows the whole output. */
  assert.match(PAGE, /const more = target\.closest\('button\.out-more'\);[\s\S]{0,200}entry\.outAll = true;/);
});

test('the page loads the lines\' style after chat.css and their script before chat.js', () => {
  assert.ok(at('claude-out-lines.css') > at('chat.css'));
  assert.ok(at('claude-out-lines.js') >= 0 && at('claude-out-lines.js') < at('chat.js'));
});
