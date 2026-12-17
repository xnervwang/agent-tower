// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The colours of the lines of an edit's or a write's change on its call row, on a Claude Code or OpenCode page, as the
 * Claude Code panel's new look colours the lines it draws (media/claude-card-diff.js stretchesOf and colorsOf, the
 * fold's painter in media/claude-diff-fold.js painterOf): only the lines the row shows count, and a line cut short
 * (media/claude-line-cut.js) is a stretch of its own, coloured from what is kept of it. A line over LINE_CHARS
 * characters whole is coloured once it is cut to fewer, and leaves the other lines of its side coloured; one still over
 * LINE_CHARS as it is cut stays plain on its own; one whose start is cut off stays plain. The request card, which cuts
 * none, colours its change as before. The extension sends a page each line of a change clipped to 400 characters
 * (src/ui/view-model.js changeView), so these are the page's rules for whatever lines it is given.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CD = require('../../media/claude-card-diff.js');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');

const ROOT = path.join(__dirname, '..', '..');
/* highlight.js's browser build, as the page loads it from Agent Tower's node_modules. */
const HLJS = path.join(ROOT, '..', 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js');
const hl = fs.existsSync(HLJS) ? require(HLJS) : null;
const NO_HL = !hl && 'no highlight.js here';

/* The size of a line's text on a 13px page. */
const FONT = 13 * 0.85;
/* A line of JavaScript holding the numbers 0 to n - 1. */
const numbers = (n) => `const values = [${Array.from({ length: n }, (_, i) => i).join(', ')}];`;
const LONG = numbers(160);
/* An edit of a function that changes a line and adds line `added` after it. */
const edit = (added = LONG) => ({
  kind: 'edit',
  path: 'src/load.js',
  rows: [
    { k: ' ', t: 'function load() {', o: 1, n: 1 },
    { k: '-', t: '  return 1;', o: 2 },
    { k: '+', t: '  return 2;', n: 2 },
    { k: '+', t: added, n: 3 },
    { k: ' ', t: '}', o: 3, n: 4 },
  ],
});
const kinds = (tokens) => (tokens || []).filter((x) => x.kind).map((x) => x.kind);

/* ---------- a stand-in DOM, enough for paintText and dress ---------- */

function standIn() {
  class Text {
    constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
    get textContent() { return this.nodeValue; }
  }
  class El {
    constructor(tag) {
      Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], attrs: {}, parentNode: null, vars: {} });
      this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
    }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
    append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
    appendChild(x) { this.append(x); return x; }
    replaceChildren(...xs) { this.childNodes = []; this.append(...xs); }
    insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
    removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
  }
  const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v) };
  const span = (t) => { const s = new El('span'); s.className = 'diff-text'; s.append(new Text(t)); return s; };
  /* The elements under `e`, in order. */
  const all = (e) => e.children.flatMap((c) => [c, ...all(c)]);
  return { doc, span, all };
}

/* ---------- the stretches ---------- */

test('a line cut short is a stretch of its own; a file\'s name, a hunk and unchanged lines left out end one, as before', () => {
  const rows = [
    { k: 'f', t: 'Update a.py' }, { k: '+', t: 'x = 1' }, { k: '+', t: 'y = 2' }, { k: '~', count: 3 },
    { k: '+', t: 'z', cut: [0, 4] }, { k: '+', t: 'w' }, { k: 'f', t: 'Update b.rs' }, { k: '@', t: '@@ -1 +1 @@' }, { k: '-', t: 'v' },
  ];
  assert.deepEqual(CD.stretchesOf(rows, 'c.js'), [['a.py', 1, 3], ['a.py', 4, 5], ['a.py', 5, 6], ['b.rs', 8, 9]]);
  assert.deepEqual(CD.stretchesOf([{ k: '+', t: 'a', cut: [0, 9] }, { k: '+', t: 'b', cut: [0, 9] }], 'c.js'), [['c.js', 0, 1], ['c.js', 1, 2]], 'two cut lines, two stretches');
  assert.deepEqual(CD.stretchesOf([{ k: ' ', t: 'a' }, { k: '+', t: 'b' }], 'c.js'), [['c.js', 0, 2]], 'no line cut: one stretch');
  assert.deepEqual(CD.stretchesOf(null, 'c.js'), []);
});

/* ---------- colours of the lines drawn ---------- */

test('the whole change, as the request card colours it, leaves a side plain for a line over LINE_CHARS', { skip: NO_HL }, () => {
  const code = CD.codeOf(hl, edit().rows, 'js');
  assert.ok(LONG.length > CD.LINE_CHARS);
  assert.deepEqual([0, 1, 2, 3].map((i) => code.has(i)), [false, true, false, false], 'the old side coloured, the new one plain');
});

test('a call row colours a line over LINE_CHARS from what it keeps of it, and the other lines of its side with it', { skip: NO_HL }, () => {
  const change = edit();
  const kept = F.fold(change, { width: 600, fontSize: FONT });
  const cut = kept.change.rows[3];
  assert.equal(kept.shortened, true);
  assert.ok(cut.t.length < CD.LINE_CHARS && cut.cut[0] === 0 && cut.cut[1] > 0, `cut to ${cut.t.length} characters off its end`);
  assert.deepEqual(CD.stretchesOf(kept.change.rows, change.path), [['src/load.js', 0, 3], ['src/load.js', 3, 4], ['src/load.js', 4, 5]]);
  const drawn = CD.colorsOf(hl, change, kept.change.rows);
  assert.deepEqual([0, 1, 2, 3].map((i) => drawn.has(i)), [true, true, true, true]);
  assert.equal(drawn.get(3).map((x) => x.text).join(''), cut.t, 'from the characters drawn');
  assert.deepEqual([...new Set(kinds(drawn.get(3)))], ['declaration', 'variable', 'operator', 'number']);
  assert.deepEqual(kinds(drawn.get(2)), ['control', 'number'], 'the line before it on its side');
  assert.deepEqual(kinds(drawn.get(0)).slice(0, 2), ['declaration', 'function']);
  const pressed = F.fold(change, { width: 600, fontSize: FONT, more: 1 });
  const kept500 = pressed.change.rows[3];
  assert.deepEqual([pressed.shortened, kept500.t.length <= 500, kept500.cut && kept500.cut[1] > 0], [false, true, true], 'Show more keeps the cut to 500 characters the panel makes as it builds a change');
  assert.deepEqual([0, 1, 2, 3].map((i) => CD.colorsOf(hl, change, pressed.change.rows).has(i)), [true, true, true, true], 'and colours what it keeps');
});

test('a line a box wide enough for more is still cut to 500 characters, and coloured from them', { skip: NO_HL }, () => {
  const change = edit(numbers(400));
  const kept = F.fold(change, { width: 1400, fontSize: FONT });
  const cut = kept.change.rows[3];
  assert.ok(cut.cut && cut.cut[0] === 0 && cut.t.length <= CD.LINE_CHARS, `cut to ${cut.t.length} characters`);
  const drawn = CD.colorsOf(hl, change, kept.change.rows);
  assert.deepEqual([0, 1, 2, 3].map((i) => drawn.has(i)), [true, true, true, true]);
});

test('a line whose start a call row cuts off stays plain and is no part of its side', { skip: NO_HL }, () => {
  const head = `const message = "${'word '.repeat(40)}`;
  const change = { kind: 'edit', path: 'm.js', rows: [{ k: '-', t: `${head}one";`, o: 1 }, { k: '+', t: `${head}two";`, n: 1 }, { k: ' ', t: 'send(message);', o: 2, n: 2 }] };
  const kept = F.fold(change, { width: 265, fontSize: FONT });
  assert.ok(kept.change.rows[0].cut[0] > 0 && kept.change.rows[1].cut[0] > 0, 'both cut off their start');
  const drawn = CD.colorsOf(hl, change, kept.change.rows);
  assert.deepEqual([0, 1, 2].map((i) => drawn.has(i)), [false, false, true]);
  const code = CD.codeOf(hl, [{ k: '+', t: '"; x = 1', cut: [30, 0] }, { k: '+', t: 'let y = 2;' }], 'js');
  assert.equal(code.has(0), false);
  assert.equal(kinds(code.get(1))[0], 'declaration', 'the next line coloured as the first of its side');
});

test('lines a call row leaves out do not count: a long line past those it shows leaves them coloured', { skip: NO_HL }, () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ k: '+', t: `let a${i} = ${i};`, n: i + 1 }));
  rows.push({ k: '+', t: numbers(200), n: 31 });
  const change = { kind: 'edit', path: 'n.js', rows };
  const kept = F.fold(change, { width: 600, fontSize: FONT });
  assert.ok(kept.left > 0 && !kept.index.includes(30), 'the long line is not drawn');
  assert.equal(CD.codeOf(hl, rows, 'js').size, 0, 'the whole change: its only side plain');
  const drawn = CD.colorsOf(hl, change, kept.change.rows);
  assert.deepEqual(kept.index.map((i) => drawn.has(i)), kept.index.map(() => true));
});

/* ---------- the fold's painter ---------- */

test('the fold paints each line it shows with the colours of the lines as drawn, where its painter gives them', () => {
  const all = Array.from({ length: 6 }, (_, i) => ({ k: '+', t: `r${i}` }));
  const calls = [];
  const paint = (i, text, tokens) => calls.push([i, text, tokens]);
  paint.colorsOf = (shown) => { calls.push(['shown', shown.map((r) => r.t)]); return new Map([[1, [{ text: 'r4', kind: 'string' }]]]); };
  const kept = { index: [0, 4], change: { rows: [all[0], all[4]] } };
  const p = F.painterOf(kept, () => paint, all)();
  p(0, 'x');
  p(1, 'y');
  assert.deepEqual(calls, [['shown', ['r0', 'r4']], [0, 'x', []], [4, 'y', [{ text: 'r4', kind: 'string' }]]], 'marked as the whole change, coloured as drawn');
  const same = [];
  const plain = (i, text, tokens) => same.push([i, text, tokens]);
  plain.colorsOf = () => new Map();
  F.painterOf({ index: [0, 1], change: { rows: all.slice(0, 2) } }, () => plain, all)()(1, 'z');
  assert.deepEqual(same, [[1, 'z', []]], 'a fold that shows the first rows as they are is coloured as drawn too');
});

test('each drawing works the colours out again from the lines it shows, the painter it is given made once', () => {
  const all = Array.from({ length: 4 }, (_, i) => ({ k: '+', t: `r${i}` }));
  const asked = [];
  const made = [];
  const paint = () => {};
  paint.colorsOf = (shown) => { asked.push(shown.map((r) => r.t)); return new Map(); };
  const once = () => { made.push(1); return paint; };
  const given = (() => { const p = once(); return () => p; })();
  const first = F.painterOf({ index: [0, 1], change: { rows: all.slice(0, 2) } }, given, all);
  const wider = F.painterOf({ index: [0, 1, 2], change: { rows: all.slice(0, 3) } }, given, all);
  first();
  wider();
  first();
  assert.equal(made.length, 1, 'the painter made once');
  assert.deepEqual(asked, [['r0', 'r1'], ['r0', 'r1', 'r2'], ['r0', 'r1']], 'the colours of the lines drawn, each time');
});

test('a call row\'s cut line is drawn in its colours, its marks those of the whole change, clipped to what is kept', { skip: NO_HL }, () => {
  const { doc, span, all } = standIn();
  const change = edit();
  const kept = F.fold(change, { width: 600, fontSize: FONT });
  const whole = CD.changePainter(hl, change, doc)(change.rows);
  const dressed = L.painterOf(doc, kept.change.rows, F.painterOf(kept, () => whole, change.rows))(kept.change.rows);
  const row = kept.change.rows[3];
  const s = span(row.t);
  dressed(3, s);
  assert.equal(s.textContent, `${row.t}${L.endWords(row.cut)}`);
  assert.ok(all(s).some((e) => e.className === 'cc-code-number') && all(s).some((e) => e.className === 'cc-code-declaration'), 'in colour');
  const added = span('  return 2;');
  dressed(2, added);
  const word = all(added).find((e) => e.tagName === 'INS');
  assert.equal(word && word.textContent, '2', 'the character it changed against the line it took the place of');
  assert.ok(all(added).some((e) => e.className === 'cc-code-control'));
});

test('a call row does not colour its whole change when it colours the lines it draws', { skip: NO_HL }, () => {
  const { doc, span } = standIn();
  const seen = [];
  const counting = { getLanguage: (n) => hl.getLanguage(n), highlight: (code, o) => { seen.push(code); return hl.highlight(code, o); } };
  const change = edit();
  const kept = F.fold(change, { width: 600, fontSize: FONT });
  const whole = CD.changePainter(counting, change, doc)(change.rows);
  const dressed = L.painterOf(doc, kept.change.rows, F.painterOf(kept, () => whole, change.rows))(kept.change.rows);
  kept.change.rows.forEach((r, i) => dressed(i, span(r.t)));
  assert.ok(seen.length > 0);
  assert.equal(seen.some((code) => code.includes(LONG)), false, 'never the whole long line');
});

test('the request card, whose lines are not cut, is coloured from the rows it is given, as before', { skip: NO_HL }, () => {
  const { doc, span, all } = standIn();
  const rows = [{ k: '-', t: 'const a = 1;' }, { k: '+', t: 'const a = 2;' }];
  const paint = CD.changePainter(hl, { path: 'c.js' }, doc)(rows);
  const s = span(rows[1].t);
  paint(1, s);
  assert.equal(all(s)[0].className, 'cc-code-declaration');
  assert.equal(typeof paint.colorsOf, 'function');
});
