// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command output's foot and PowerShell output on a Claude Code page, as the Claude Code panel's new look draws them
 * (media/claude-out-lines.js listsOnly, foldOf and paint, media/claude-out-fold.css, their wiring in media/chat.js and
 * media/claude-find.js). A listing folded over its count keeps the lines it leaves out hidden after those it shows, for
 * a copy, and the page's search counts only those it shows as drawn. The foot is a row and a half of the row's font high,
 * 3px under the box's lines, the count's button reaching out of it as in the row of a fold; the count under the pointer
 * takes the text colour and no fill, in high contrast a dashed line inside it. A PowerShell command that folds is a
 * listing when the one statement it runs, after a cd or Set-Location, is a pipeline of cmdlets that list or shape what
 * they found, none reading on, with no error record in the output.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const L = require(path.join(ROOT, 'media', 'claude-out-lines.js'));
const chatText = require('./page-text');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-fold.css'), 'utf8');
const PAGE = chatText.script();
const FIND = fs.readFileSync(path.join(ROOT, 'media', 'claude-find.js'), 'utf8');
const BOX = 'body[data-look="panel"] .tool-out.out-lined';

/* An output of `n` lines, "line 1" to "line n". */
const out = (n, at1 = 1) => Array.from({ length: n }, (_, i) => `line ${i + at1}`).join('\n');
const lines = (n) => out(n).split('\n');

/* ---------- a listing's lines left out, for a copy ---------- */

test('a listing folded over its count has the lines it leaves out', () => {
  assert.deepEqual(L.foldOf('cat a.txt', out(12)), { head: out(5), hidden: 7, rest: out(7, 6), total: 12 });
  const table = ['A  B', 'a  b', '-- --', ...lines(11)].join('\n');
  const f = L.foldOf('ls -l', table);
  assert.equal(f.rest, out(11).split('\n').slice(3).join('\n'), 'after the three lines under a table\'s rule');
});

/* A stand-in for the parts of the DOM the box uses: elements and comments that move between parents. */
function fakeDom() {
  const kids = (p) => p.childNodes;
  const detach = (n) => { if (n.parentNode) { const k = kids(n.parentNode); k.splice(k.indexOf(n), 1); n.parentNode = null; } };
  const insert = (p, n, i) => { detach(n); kids(p).splice(i, 0, n); n.parentNode = p; };
  const node = (o) => Object.assign(o, {
    parentNode: null,
    before(n) { insert(this.parentNode, n, kids(this.parentNode).indexOf(this)); },
    replaceWith(n) { const p = this.parentNode; const i = kids(p).indexOf(this); detach(this); insert(p, n, i); },
  });
  const doc = { defaultView: { ResizeObserver: class { observe() {} unobserve() {} } } };
  doc.createComment = () => node({ nodeType: 8, textContent: '' });
  doc.createElement = (tag) => {
    const e = node({ nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], props: {}, hidden: false, ownerDocument: doc,
      scrollWidth: 100, clientWidth: 100, scrollHeight: 20, clientHeight: 20 });
    Object.defineProperty(e, 'children', { get: () => e.childNodes.filter((c) => c.nodeType === 1) });
    Object.defineProperty(e, 'textContent', {
      get: () => (e.childNodes.length ? e.childNodes.map((c) => c.textContent).join('') : e.text || ''),
      set: (v) => { e.childNodes.splice(0).forEach((c) => { c.parentNode = null; }); e.text = String(v); },
    });
    e.classList = {
      add: (c) => { if (!e.className.split(' ').includes(c)) e.className = `${e.className} ${c}`.trim(); },
      remove: (c) => { e.className = e.className.split(' ').filter((x) => x && x !== c).join(' '); },
      contains: (c) => e.className.split(' ').includes(c),
    };
    e.style = { setProperty: (k, v) => { e.props[k] = v; } };
    e.append = (...ns) => ns.forEach((n) => insert(e, n, e.childNodes.length));
    e.replaceChildren = (...ns) => { e.childNodes.splice(0).forEach((c) => { c.parentNode = null; }); e.append(...ns); };
    return e;
  };
  /* The box as chat.js builds it: the lines' pre, then a foot with the count and Open in editor. */
  const wrap = doc.createElement('div');
  const pre = doc.createElement('pre');
  const foot = doc.createElement('div');
  foot.className = 'out-foot';
  const entry = { outPre: pre, outBox: doc.createElement('div'), outMore: doc.createElement('button'), outOpen: doc.createElement('button') };
  entry.outMore.className = 'out-more';
  entry.outOpen.className = 'out-open';
  entry.outOpen.textContent = 'Open in editor';
  foot.append(entry.outMore, entry.outOpen);
  wrap.append(pre, foot);
  return { entry, pre, foot };
}

test('a listing\'s box holds the lines it leaves out hidden after those it shows, the last shown ending its line', () => {
  const { entry, pre, foot } = fakeDom();
  const f = L.foldOf('cat a.txt', out(12));
  entry.outMore.textContent = L.moreWords(f.hidden);
  L.paint(entry, f.head, 'cat a.txt', true, false, { total: f.total, tail: f.tail, rest: f.rest });
  assert.deepEqual(pre.children.map((s) => [s.className, s.textContent, !!s.hidden]), [
    ['out-line', 'line 1\n', false], ['out-line', 'line 2\n', false], ['out-line', 'line 3\n', false], ['out-line', 'line 4\n', false],
    ['out-line', 'line 5\n', false], ['out-rest', out(7, 6), true]]);
  assert.equal(pre.textContent, out(12), 'the box\'s words are the whole output, for a copy');
  assert.deepEqual(foot.children, [entry.outMore, entry.outOpen], 'the count and Open in editor stay under the box');
  L.paint(entry, out(12), 'cat a.txt', false, true, { total: 12 });
  assert.equal(pre.children.filter((s) => s.className === 'out-rest').length, 0, 'shown whole, nothing is hidden');
  L.paint(entry, out(3), 'cat b.txt', false, false, { total: 3 });
  assert.deepEqual(pre.children.map((s) => s.className), ['out-line', 'out-line', 'out-line'], 'a listing that does not fold has no hidden block');
});

test('the page\'s search counts the lines a listing shows without those it holds hidden', () => {
  const i = FIND.indexOf('function undrawn(');
  const body = FIND.slice(i, FIND.indexOf('\n    }\n', i));
  assert.match(body, /filter\(\(c\) => !has\(c, 'out-rest'\)\)/, 'the hidden block is left out of what the box shows');
  assert.match(body, /\.replace\(\/\\n\$\/, ''\)/, 'and the line break that ends the last shown line');
});

/* ---------- the foot and the count under the pointer ---------- */

test('the foot is 3px under the lines, a row and a half of the row\'s font high, the count reaching out of it', () => {
  const rules = rulesOf(CSS);
  const foot = of(rules, `${BOX} .out-foot`);
  assert.equal(foot['font-size'], 'calc(var(--vscode-chat-font-size, 13px) * 0.85)');
  assert.equal(foot['line-height'], '1.5');
  assert.equal(foot['font-family'], 'var(--at-page-font)');
  const parts = of(rules, `${BOX} .out-foot > :is(.out-more, .out-open)`);
  assert.deepEqual([parts['font-size'], parts['line-height']], ['inherit', 'inherit'], 'the count and Open in editor in the row\'s font');
  assert.equal(of(rules, `${BOX} .out-foot > .out-more`).margin, undefined, 'where the count stands is the shell box\'s');
  const ROW = fs.readFileSync(path.join(ROOT, 'media', 'claude-row-look.css'), 'utf8');
  const shell = of(rulesOf(ROW), 'body[data-agent] .tool.cc-shell .out-more');
  assert.equal(shell.padding, '3px 5px 3px 7px', 'the count\'s button 3px over and under its words, as the panel\'s');
});

test('the count under the pointer takes the text colour and no fill, in high contrast a dashed line inside it', () => {
  const rules = rulesOf(CSS);
  assert.equal(of(rules, `${BOX} .out-more:hover`).background, 'transparent');
  const hc = of(rules, 'body[data-look="panel"].vscode-high-contrast .tool-out.out-lined .out-more:hover:not(:focus-visible)');
  assert.equal(hc.outline, '1px dashed var(--vscode-focusBorder)');
  assert.equal(hc['outline-offset'], '-1px');
});

/* ---------- PowerShell ---------- */

test('a PowerShell command that folds lists when each part of its one statement lists or shapes what it found', () => {
  const long = lines(12);
  for (const c of ['Get-ChildItem', 'Get-ChildItem | Format-Table', 'gci -Recurse | Select-Object Name', 'cd src; Get-Content a.txt',
    'Set-Location C:\\work; Get-Process | Sort-Object CPU', 'Select-String foo *.txt', 'cmd /c type a.txt', 'findstr foo a.txt',
    '(Get-Item x).Length', 'Get-ChildItem | ForEach-Object { $_.Name }'.replace('ForEach-Object', 'Where-Object'), 'cat a.txt', 'git log']) {
    assert.equal(L.listsOnly(c, true, long), true, c);
  }
  for (const c of ['./build.ps1', 'Get-Content a.log -Tail 20', 'Get-Content a.log -Wait', 'Get-ChildItem | ForEach-Object { $_.Name }',
    'Get-Item x; Remove-Item y', 'npm test', 'Get-Content $(Get-Item x)']) {
    assert.equal(L.listsOnly(c, true, long), false, c);
  }
  assert.equal(L.listsOnly('Get-ChildItem', true, [...long, '    + CategoryInfo          : ObjectNotFound: (x:String) [Get-ChildItem]']), false,
    'an output with an error record does not list');
  assert.equal(L.listsOnly('Get-ChildItem', false, lines(3)), false, 'one that does not fold reads as a bash command');
  assert.equal(L.listsOnly('Get-ChildItem', true), false, 'nor does one that is not PowerShell\'s');
});

test('a PowerShell output folds as a command\'s: a listing under its count, another over its middle', () => {
  assert.deepEqual(L.foldOf('Get-ChildItem | Format-Table', out(12), true), { head: out(5), hidden: 7, rest: out(7, 6), total: 12 });
  const f = L.foldOf('./build.ps1', out(12), true);
  assert.deepEqual([f.head, f.hidden, f.tail], [out(3), 4, out(5, 8)]);
  assert.equal(L.foldOf('Get-ChildItem', out(12)).tail, out(5, 8), 'without `ps` it is not read as PowerShell');
});

test('a Claude Code page draws a PowerShell call\'s output as a command\'s, with its lines for the listing\'s test', () => {
  const i = PAGE.indexOf('function showOutput(');
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /const psOut = hook\('powerShellOut'\);\n\s*const ps = !!psOut && psOut\(it\);/);
  assert.match(PAGE, /function powerShellOut\(it\) \{\n\s*return it\.name === 'PowerShell';/);
  assert.match(body, /const shell = P\.isShell\(it\.name\) \|\| ps;/);
  assert.match(body, /CF\.foldOf\(command, text, ps\)/);
  assert.match(body, /\.\.\.\(ps \? \{ ps: CF\.linesOf\(result\) \} : \{\}\)/);
});

/* ---------- a press of the count ---------- */

test('each press of a listing\'s count shows 40, then 120, 280 rows in all of the lines left out, a line counted in the rows it wraps onto', () => {
  assert.deepEqual([1, 2, 3].map(L.stepShown), [40, 120, 280]);
  const rows = (n, len) => Array.from({ length: n }, () => 'x'.repeat(len));
  assert.equal(L.shownOf(rows(55, 30), 1, 40, 1), 40, 'lines of a row each: 40 of them the first time');
  assert.equal(L.shownOf(rows(55, 30), 2, 40, 1), 55, 'the second time 120 rows: all of them');
  assert.equal(L.shownOf(rows(31, 60), 1, 40, 1), 20, 'lines of two rows each: 20, as the panel shows a long ls -la in a narrow box');
  assert.equal(L.shownOf(rows(43, 30), 1, 40, 1), 43, 'three or fewer left: all of them');
  assert.equal(L.shownOf(rows(10, 4000), 1, 40, 2), 2, 'a line far longer than the box counts as the share of the rows, two lines sharing');
  assert.equal(L.columnsOf(280, 11.05), 40, 'the columns of a box 280 pixels wide at the panel\'s 0.6 of the font a character');
  assert.equal(L.columnsOf(0, 11.05), 40, 'a box not laid out: 40');
  assert.equal(L.sharersOf([...rows(3, 500), ...rows(2, 10)], 40), 3, 'the lines over ten rows long share');
  const list = L.foldOf('cat a.txt', out(60));
  assert.equal(L.unfold(list, 0), list, 'not pressed, the fold stays');
  assert.equal(L.unfold(list, 1), null, 'pressed: the whole output, which the box draws as far as the presses show');
  assert.equal(L.unfold(null, 1), null);
});

test('a Claude Code page counts the presses of a fold\'s count, and a Show more or another page\'s count shows the whole output', () => {
  const i = PAGE.indexOf('function showOutput(');
  const body = PAGE.slice(i, PAGE.indexOf('\n  }\n', i));
  assert.match(body, /entry\.outSteps = !!CF;\n\s*if \(fold && CF && entry\.outPresses && \(!fold\.tail \|\| fold\.diff\)\) \{ fold = fold\.hints \|\| fold\.diff \? null : CF\.unfold\(fold, entry\.outPresses\); if \(!fold\) entry\.outAll = true; \}/,
    'a listing\'s fold, a git status\'s fold with its advice hidden and a diff\'s head fold are shown whole once pressed; ClaudeOutTail handles any other fold over the middle');
  assert.match(body, /const tailed = !!TF && !OL\.listsOnly\(command, true, ps \? CF\.linesOf\(result\) : undefined\);/, 'a PowerShell listing is not a fold over the middle');
  assert.match(PAGE, /const whole = 'whole' in more\.dataset;\n\s*delete more\.dataset\.whole;\n\s*if \(whole\) entry\.outPresses = 0;\n\s*if \(whole \|\| !\(window\.ClaudeOutTail && window\.ClaudeOutTail\.press\(entry\)\)\) \{\n\s*if \(entry\.outSteps && !whole && more\.textContent !== window\.ClaudeOutLines\.SHOW_MORE\) entry\.outPresses = \(entry\.outPresses \|\| 0\) \+ 1;\n\s*else entry\.outAll = true;/);
  assert.match(FIND, /if \(m\.from\.more\) \{ if \(has\(m\.from\.box, 'out-more'\)\) m\.from\.box\.dataset\.whole = ''; m\.from\.box\.click\(\); return true; \}/,
    'Find in session going to a line left out has the whole output shown');
});

test('a copy of a selection that ends at a listing\'s last shown line takes the lines it holds hidden, to the box\'s end', () => {
  let heard = null;
  const frames = [];
  const box = { childNodes: [] };
  const text = { name: 'line 5 words' };
  const line = { name: 'line 5', contains: (n) => n === line || n === text };
  const rest = { hidden: true, nextSibling: null, previousElementSibling: line, parentNode: box };
  box.childNodes.push(line, rest);
  const set = [];
  const range = { endContainer: text, endOffset: 12, cloneRange: () => range, setEnd: (n, at) => set.push(['end', n, at]) };
  const sel = { rangeCount: 1, containsNode: () => false, getRangeAt: () => range,
    removeAllRanges: () => set.push(['clear']), addRange: (r) => set.push(['add', r]) };
  const win = { getSelection: () => sel, requestAnimationFrame: (fn) => frames.push(fn) };
  const doc = { defaultView: win, querySelectorAll: (q) => (q === '.out-rest[hidden]' && rest.hidden ? [rest] : []),
    addEventListener: (type, fn) => { if (type === 'copy') heard = fn; } };
  L.copiesRest(doc);
  heard();
  assert.equal(rest.hidden, false, 'shown for the copy');
  assert.deepEqual(set, [['end', box, 2], ['clear'], ['add', range]], 'the selection taken on to the box\'s end');
  frames[0]();
  assert.equal(rest.hidden, true, 'and hidden again before the page is next drawn');
  /* The selection's end in the box itself, past the last shown line, as when the box's contents are selected. */
  set.length = 0;
  Object.assign(range, { endContainer: box, endOffset: 2 });
  heard();
  assert.deepEqual(set, [['end', box, 2], ['clear'], ['add', range]], 'its end in the box past that line holds the block too');
  frames[1]();
  /* A selection that ends in an earlier line does not hold it. */
  set.length = 0;
  Object.assign(range, { endContainer: { name: 'line 2' }, endOffset: 3 });
  heard();
  assert.equal(rest.hidden, true, 'a selection ending before the last shown line leaves the block hidden');
  assert.deepEqual(set, []);
});
