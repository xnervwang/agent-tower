// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A long command output on a Claude Code or OpenCode page folds as the Claude Code panel's new look folds it
 * (media/claude-out-lines.js foldOf and paint, media/claude-out-fold.css, their wiring in media/chat.js,
 * media/claude-find.js and src/ui/page-files.js). A listing keeps its first five lines, more when a line of dashes
 * under a table's heads is among them, over a count of the rest; any other command keeps its first three lines, a row
 * with the count of the lines left out and Open in editor, then its last five, the last of them wrapping. A GitHub CLI
 * view lists only when its output folds. A Codex page keeps its own fold.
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
const { pageHook } = require('./page-hook');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'claude-out-fold.css'), 'utf8');
const PAGE = chatText.script();
const FIND = fs.readFileSync(path.join(ROOT, 'media', 'claude-find.js'), 'utf8');
/* A Claude Code or an OpenCode page; not a Codex page. */
const PAGES = 'body[data-look="panel"]';
const ROW = `${PAGES} .tool-out.out-lined .out-fold`;

/* An output of `n` lines, "line 1" to "line n". */
const out = (n, at1 = 1) => Array.from({ length: n }, (_, i) => `line ${i + at1}`).join('\n');
const count = (s) => (s == null ? null : s.split('\n').length);

/* ---------- how an output folds ---------- */

test('another command\'s output of more than eight lines keeps its first three and last five about the count of the rest', () => {
  for (const n of [1, 3, 8, 9, 10, 11]) assert.equal(L.foldOf('sh run.sh', out(n)), null, `${n} lines show whole`);
  assert.deepEqual(L.foldOf('sh long.sh', `${out(12)}\n`), {
    head: 'line 1\nline 2\nline 3', hidden: 4, rest: out(4, 4), tail: out(5, 8), total: 12,
  }, 'as the panel folds a script of twelve lines: three, "4 more lines", the last five');
  const twenty = L.foldOf('python3 x.py', out(20));
  assert.deepEqual([count(twenty.head), twenty.hidden, twenty.tail], [3, 12, out(5, 16)]);
  const many = L.foldOf('sh many.sh', out(1234));
  assert.deepEqual([count(many.head), many.hidden, count(many.tail)], [3, 1226, 5]);
  assert.equal(L.moreWords(many.hidden), '1,226 more lines', 'the count in the panel\'s words, its thousands parted');
  assert.equal(L.moreWords(1), '1 more line');
});

test('blank lines at the edges of what is left out stay in it, and the output is trimmed first', () => {
  const lines = ['line 1', 'line 2', '', 'line 4', 'line 5', 'line 6', 'line 7', 'line 8', 'line 9', '', 'line 11', 'line 12', 'line 13', 'line 14'];
  const f = L.foldOf('sh gap.sh', lines.join('\n'));
  assert.deepEqual([f.head, f.hidden, f.tail], ['line 1\nline 2', 8, 'line 11\nline 12\nline 13\nline 14'], 'as the panel folds it: two, "8 more lines", four');
  assert.equal(f.rest, lines.slice(2, 10).join('\n'));
  assert.equal(L.trimmed('\n  \n\tone\ntwo  \n\n'), '\tone\ntwo', 'blank lines first and blanks last are not drawn');
  assert.equal(L.foldOf('sh x.sh', `\n\n${out(8)}\n\n\n`), null, 'eight lines among blank ones show whole');
  assert.equal(L.foldOf('sh x.sh', `\n\n${out(12)}`).head, 'line 1\nline 2\nline 3');
});

test('a listing\'s output keeps its first five lines over the count of the rest, more when a table\'s rule is among them', () => {
  assert.equal(L.foldOf('cat twelve.txt', out(8)), null, 'eight lines show whole');
  assert.deepEqual(L.foldOf('cat twelve.txt', out(9)), { head: out(5), hidden: 4, rest: out(4, 6), total: 9 }, 'nine fold, unlike another command\'s');
  assert.deepEqual(L.foldOf('grep -n x a.txt', out(12)), { head: out(5), hidden: 7, rest: out(7, 6), total: 12 }, 'no row under the count, no last lines');
  const table = ['Listing of the sample folder', '', 'Name        Size', '----        ----', ...out(10).split('\n')];
  assert.deepEqual([count(L.foldOf('cat table.txt', table.join('\n')).head), L.foldOf('cat table.txt', table.join('\n')).hidden], [7, 7],
    'as the panel folds it: the rule on the fourth line keeps three more under it');
  assert.equal(L.foldOf('cat table.txt', table.slice(0, 10).join('\n')), null, 'and lets three more stay unfolded');
  const late = [...out(5).split('\n'), '----  ----', ...out(10, 6).split('\n')];
  assert.equal(count(L.foldOf('cat a.txt', late.join('\n')).head), 5, 'a rule past the fifth line keeps no more');
});

test('a GitHub CLI view lists only when its output folds, as the panel counts it; on other pages it lists always', () => {
  assert.equal(L.listsOnly('gh pr view 12', false), false);
  assert.equal(L.listsOnly('gh pr view 12', true), true);
  assert.equal(L.listsOnly('gh pr view 12'), true, 'left out, as before');
  assert.equal(L.listsOnly('cat a.txt | gh search repos x', false), false);
  assert.equal(L.listsOnly('git log -3', false), true, 'any other listing lists either way');
  assert.equal(L.foldOf('gh pr view 12', out(9)).hidden, 4, 'a long one folds as a listing');
  assert.equal(L.foldOf('gh pr view 12', out(12)).tail, undefined);
  assert.equal(L.wrapsFrom('gh pr view 12', ['a', 'b', 'c', 'd'], false, 4), 3, 'a short one\'s last line wraps on a Claude Code page');
  assert.equal(L.wrapsFrom('gh pr view 12', ['a', 'b', 'c', 'd'], false), 4, 'and on another page none does');
});

test('of the lines under the row, the last wraps, cut to two rows, as of the whole output', () => {
  const shapes = (text, total) => L.lineShapes('sh x.sh', text, false, false, total).map((s) => [s.wraps, s.clamp]);
  assert.deepEqual(shapes(out(5), 12), [[false, false], [false, false], [false, false], [false, false], [true, true]]);
  assert.deepEqual(shapes('line 13\nline 14', 14), [[false, false], [true, true]], 'two lines under it, of fourteen: only the last');
  assert.deepEqual(shapes('line 14', 14), [[true, true]], 'one alone is cut to two rows too: the box folds');
  assert.deepEqual(shapes('a  b\nc\td', 12), [[false, false], [false, false]], 'the last two in columns: none wraps');
  assert.deepEqual(shapes('a\nb\nc', 3), [[true, false], [true, false], [true, false]], 'a short output of its own wraps whole, uncut');
  assert.deepEqual(L.lineShapes('sh x.sh', out(3), true, false, 12).map((s) => s.wraps), [false, false, false], 'the lines over the row keep to a row each');
});

/* ---------- the box ---------- */

/* A stand-in for the parts of the DOM the box uses: elements and comments that move between parents. */
function fakeDom() {
  const kids = (p) => p.childNodes;
  const detach = (n) => { if (n.parentNode) { const k = kids(n.parentNode); k.splice(k.indexOf(n), 1); n.parentNode = null; } };
  const insert = (p, n, i) => { detach(n); kids(p).splice(i, 0, n); n.parentNode = p; };
  const node = (o) => Object.assign(o, {
    parentNode: null,
    before(...ns) { for (const n of ns) insert(this.parentNode, n, kids(this.parentNode).indexOf(this)); },
    after(...ns) { let at = kids(this.parentNode).indexOf(this) + 1; for (const n of ns) { insert(this.parentNode, n, at); at = kids(this.parentNode).indexOf(n) + 1; } },
    remove() { detach(this); },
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

test('the row of a fold stands between the lines kept over it and those under it, with the box\'s count and Open in editor', () => {
  const { entry, pre, foot } = fakeDom();
  const f = L.foldOf('sh long.sh', out(12));
  entry.outMore.textContent = L.moreWords(f.hidden);
  L.paint(entry, f.head, 'sh long.sh', true, false, { total: f.total, tail: f.tail, rest: f.rest });
  assert.deepEqual(pre.children.map((s) => [s.className, s.textContent, !!s.hidden]), [
    ['out-line', 'line 1\n', false], ['out-line', 'line 2\n', false], ['out-line', 'line 3\n', false],
    ['out-fold', '4 more linesOpen in editor', false], ['out-rest', `${out(4, 4)}\n`, true],
    ['out-line', 'line 8\n', false], ['out-line', 'line 9\n', false], ['out-line', 'line 10\n', false], ['out-line', 'line 11\n', false],
    ['out-line out-wraps out-clamp', 'line 12', false]], 'the lines left out hidden under the row, in their place for a copy');
  const row = pre.children[3];
  assert.deepEqual(row.children, [entry.outMore, entry.outOpen], 'the count, then Open in editor');
  assert.equal(row.outRest, out(4, 4), 'the row holds the lines it leaves out, for the page\'s search');
  assert.deepEqual(foot.children, [], 'nothing under the box');
  /* Painted again with the same fold, nothing is drawn again; with more lines, as a running command's output grows,
     the lines are drawn again around the same row, the buttons staying in it. */
  L.paint(entry, f.head, 'sh long.sh', true, false, { total: f.total, tail: f.tail, rest: f.rest });
  assert.equal(entry.outMore.parentNode, row, 'the same lines are not drawn again');
  const g = L.foldOf('sh long.sh', out(20));
  L.paint(entry, g.head, 'sh long.sh', true, false, { total: g.total, tail: g.tail, rest: g.rest });
  assert.equal(pre.children[3], row, 'the row is the one drawn before');
  assert.equal(entry.outMore.parentNode, row, 'with the buttons in it');
  assert.equal(row.outRest, g.rest, 'holding the lines the new fold leaves out');
  /* The whole output, after the count is pressed: the buttons back under the box, each where it was. */
  L.paint(entry, out(20), 'sh long.sh', false, true, { total: 20, tail: null, rest: null });
  assert.ok(pre.children.every((s) => s.className === 'out-line out-wraps'), 'every line wraps');
  assert.deepEqual(foot.children, [entry.outMore, entry.outOpen], 'back under the box, in their order');
  assert.equal(foot.childNodes.length, 2, 'no marker left');
  /* Cleared for a failed command's text as one run, they are back under it too. */
  L.paint(entry, g.head, 'sh long.sh', true, false, { total: g.total, tail: g.tail, rest: g.rest });
  assert.notEqual(entry.outMore.parentNode, foot);
  L.clear(entry);
  assert.deepEqual(foot.children, [entry.outMore, entry.outOpen]);
});

test('a listing folded behind its count keeps the count under the box; another page paints as before', () => {
  const { entry, pre, foot } = fakeDom();
  const f = L.foldOf('cat twelve.txt', out(12));
  L.paint(entry, f.head, 'cat twelve.txt', true, false, { total: f.total, tail: f.tail, rest: f.rest });
  assert.deepEqual(pre.children.map((s) => s.className), [...Array(5).fill('out-line'), 'out-rest'], 'its lines left out hidden after them, for a copy');
  assert.deepEqual(foot.children, [entry.outMore, entry.outOpen]);
  L.paint(entry, out(4), 'gh pr view 1', false, false);
  assert.deepEqual(pre.children.map((s) => s.className), Array(4).fill('out-line'), 'without the page\'s fold, a GitHub CLI view lists always');
  L.paint(entry, out(4), 'gh pr view 1', false, false, { total: 4 });
  assert.equal(pre.children[3].className, 'out-line out-wraps out-clamp', 'on a Claude Code page its short output\'s last line wraps');
});

test('a copy of a selection that holds a fold\'s hidden lines takes them, hidden again before the page is drawn', () => {
  let heard = null;
  const frames = [];
  const rest = [{ hidden: true, name: 'in' }, { hidden: true, name: 'out' }];
  const sel = { rangeCount: 1, containsNode: (e) => e.name === 'in' };
  const win = { getSelection: () => sel, requestAnimationFrame: (fn) => frames.push(fn) };
  const doc = { defaultView: win, querySelectorAll: (q) => (q === '.out-rest[hidden]' ? rest.filter((e) => e.hidden) : []),
    addEventListener: (type, fn, capture) => { if (type === 'copy' && capture === true) heard = heard ? 'twice' : fn; } };
  L.copiesRest(doc);
  L.copiesRest(doc);
  assert.equal(typeof heard, 'function', 'one listener for the window, heard before the page\'s own');
  heard();
  assert.deepEqual(rest.map((e) => e.hidden), [false, true], 'the fold the selection holds is shown for the copy, another not');
  assert.equal(frames.length, 1);
  frames[0]();
  assert.deepEqual(rest.map((e) => e.hidden), [true, true], 'and hidden again before the page is next drawn');
  sel.rangeCount = 0;
  heard();
  assert.equal(frames.length, 1, 'nothing selected, nothing shown');
});

/* ---------- the style sheet ---------- */

test('the row is the panel\'s: the quiet ink, the chat\'s font at 0.85 of its size, a hairline to Open in editor at the right', () => {
  const rules = rulesOf(CSS);
  assert.deepEqual(of(rules, ROW), {
    display: 'flex', 'align-items': 'center', 'column-gap': '8px', 'margin-block': '1px 2px', color: 'var(--at-ink-quiet)',
    'font-family': 'var(--at-page-font)', 'font-size': 'calc(var(--vscode-chat-font-size, 13px) * 0.85)', 'font-variant-numeric': 'tabular-nums',
    'line-height': '1.5', 'white-space': 'nowrap', 'user-select': 'none',
  });
  assert.deepEqual(of(rules, `${ROW}::after`), { content: '""', flex: '1', 'margin-left': '-6px', 'border-top': '1px solid var(--at-hairline)' });
  assert.deepEqual(of(rules, `${ROW} > .out-more`), {
    'align-self': 'auto', margin: '-1px 0 -1px -8px', padding: '0 5px 0 7px', border: '1px solid transparent', 'font-size': 'inherit', 'line-height': 'inherit',
  }, 'its words where the lines start, as high as the row');
  assert.deepEqual(of(rules, `${ROW} > .out-open`), { order: '1', margin: '0 0 0 auto', 'font-size': 'inherit', 'line-height': 'inherit' }, 'after the hairline, at the right end of its line or of the next line');
  assert.deepEqual(of(rules, `${ROW} > .out-more::after`), { 'line-height': '1' }, 'the arrow no taller than itself');
  assert.deepEqual(of(rules, `${PAGES} .tool-out.out-lined .out-open`), {
    'text-decoration-color': 'color-mix(in srgb, currentColor 75%, transparent)', 'text-underline-offset': '2px' }, 'underlined as the panel underlines it');
  assert.deepEqual(of(rules, `${PAGES}.vscode-high-contrast .tool-out.out-lined .out-open`), { 'text-decoration-color': 'currentColor' });
  assert.deepEqual(of(rules, `${PAGES}.vscode-high-contrast .tool-out.out-lined .out-more`), { 'text-decoration': 'underline', 'text-underline-offset': '2px' },
    'the count underlined in a high contrast theme');
  assert.ok(rules.every((r) => r.selector.startsWith(PAGES)), 'a Claude Code or OpenCode page\'s, not a Codex page\'s');
  assert.ok(at('claude-out-fold.css') > at('claude-out-lines.css') && at('claude-out-fold.css') > at('chat.css'), 'after the sheets whose rules it sets again');
});

/* ---------- the page ---------- */

test('a Claude Code or OpenCode page folds a command that did not fail with foldOf, trimmed, its count in the panel\'s words', () => {
  const m = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/);
  assert.ok(m, 'showOutput is found');
  const body = m[0];
  assert.match(body, /const linesOf = hook\('outLines'\);\n\s*const OL = linesOf \? linesOf\(shell, it\) : null;/, 'not a Codex page, nor a failed command');
  assert.match(PAGE, /function outLines\(shell, it\) \{\n\s*return shell && it\.state !== 'error' \? window\.ClaudeOutLines : null;/);
  assert.match(body, /const CF = OL;/, 'the page that draws the lines folds them');
  assert.match(body, /if \(CF\) result = CF\.trimmed\(result\);/);
  assert.match(body, /const foldOf = \(text\) => \{\n\s*if \(!CF\) return P\.headFold\(text\);\n\s*const base = OH \? OH\.fold\(command, text, CF\.foldOf\(command, text, ps\)\) : CF\.foldOf\(command, text, ps\);\n\s*return diffKinds \? OD\.fold\(command, text, base\) : base;\n\s*\};/, 'any other page keeps its own fold; on a Claude Code or OpenCode page git status\'s advice and a diff\'s head are folded too (claude-out-hints.js, claude-out-diff.js)');
  assert.match(body, /put\(entry\.outMore, CF \? CF\.moreWords\(fold\.hidden\) : `\$\{fold\.hidden\} more line\$\{fold\.hidden === 1 \? '' : 's'\}`\);/);
  assert.match(body, /CF \? \{ total: fold \? fold\.total : CF\.linesOf\(result\)\.length, tail: fold && fold\.tail, rest: fold && fold\.rest, \.\.\.\(ps \? \{ ps: CF\.linesOf\(result\) \} : \{\}\) \} : undefined\);/,
    'the lines under the row and those it leaves out go to the box');
  assert.match(PAGE, /const pre = e\.target\.closest && e\.target\.closest\('pre'\);\n(?:\s*\/\*.*\*\/\n)?\s*if \(e\.target\.closest && e\.target\.closest\('button'\)\) return;\n\s*if \(!pre \|\| !box\.contains\(pre\)/,
    'a press of the count in the row does not also open the editor');
  assert.match(PAGE, /const more = target\.closest\('button\.out-more'\);[\s\S]{0,1400}entry\.outAll = true;/, 'the count in the row shows more of the middle at each press (claude-out-tail.js press), any other count the whole output');
  assert.match(FIND, /if \(has\(foot, 'out-fold'\)\) return \[String\(foot\.outRest \|\| ''\)\];/, 'the search looks in the lines the row leaves out, not again in those under it');
});

/* showOutput run on a page of `agent` for a command that printed `text`: what it told ClaudeOutLines and the page. */
function shown(agent, text, state = 'done') {
  const body = PAGE.match(/function showOutput\(entry, result\) \{[\s\S]*?\n {2}\}\n/)[0];
  const calls = [];
  const OL = {
    trimmed: (t) => { calls.push('trimmed'); return t; },
    foldOf: (cmd, t) => { calls.push('foldOf'); return { head: 'head', hidden: 4, total: t.split('\n').length, tail: 'tail', rest: 'rest' }; },
    moreWords: (n) => `${n} more lines`,
    linesOf: (t) => t.split('\n'),
    paint: (e, t, cmd, folded, whole, page) => calls.push({ paint: t, folded, page }),
    clear: () => calls.push('clear'),
  };
  const P = {
    exitLess: (n, r) => r, isShell: (n) => n === 'bash', commandOf: (input) => JSON.parse(input).command, outcomeOf: () => null,
    headFold: () => { calls.push('headFold'); return { head: 'first five', hidden: 7 }; },
  };
  const put = (node, words) => { node.words = words; };
  const setText = (entry, key, node, value) => { node.text = value; };
  /* MR: a Monitor's row (claude-monitor-row.js), which these calls are not; OF: the Show less of a whole output that no
     fold here draws (claude-out-less.js), left out. */
  const run = new Function('AGENT', 'P', 'window', 'CT', 'MR', 'OF', 'put', 'setText', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${body}\nreturn showOutput;`)(agent, P, { ClaudeOutLines: OL }, null, null, null, put, setText, pageHook({ AGENT: agent, P, window: { ClaudeOutLines: OL } }));
  const entry = { item: { name: 'bash', state, input: JSON.stringify({ command: 'sh long.sh' }) }, outPre: {}, outMore: {}, outOpen: {} };
  run(entry, text);
  return { calls, entry };
}

test('an OpenCode page folds a long output as a Claude Code page does; a Codex page and a failed command keep the first lines', () => {
  const twelve = out(12);
  for (const agent of ['Claude Code', 'OpenCode']) {
    const { calls, entry } = shown(agent, twelve);
    assert.deepEqual(calls.slice(0, 2), ['trimmed', 'foldOf'], `${agent}: trimmed, then folded as the panel folds it`);
    assert.equal(calls.includes('headFold'), false, `${agent}: not the first lines over a count`);
    const paint = calls.find((c) => c && c.paint);
    assert.deepEqual(paint.page, { total: 12, tail: 'tail', rest: 'rest' }, `${agent}: the lines under the row and those left out go to the box`);
    assert.equal(entry.outMore.words, '4 more lines', `${agent}: the count in the panel's words`);
  }
  const codex = shown('Codex', twelve);
  assert.deepEqual(codex.calls, ['headFold', 'clear'], 'a Codex page: its first lines over a count, not drawn line by line');
  assert.equal(codex.entry.outMore.words, '7 more lines');
  const failed = shown('OpenCode', twelve, 'error');
  assert.deepEqual(failed.calls, ['headFold', 'clear'], 'a failed command on an OpenCode page keeps its first lines over a count');
});
