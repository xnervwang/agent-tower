// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a long word of an edit's or a write's line breaks on its call row, on a Claude Code or OpenCode page, as the
 * Claude Code panel's new look breaks it (media/claude-line-cut.js breaksOf, joinsOf, dress and painterOf, its .css,
 * and the characters a row holds that media/claude-diff-fold.js gives it): a word of 20 characters or more that is
 * longer than a row may also break after "(", ",", "/" and before a member's "."; an arrow or a flag's dashes with the
 * character after them stay on one row; none of it on an unchanged line of an edit or for a screen reader, and no
 * arrow kept whole in prose or right-to-left text. The line still breaks anywhere where nothing else lets it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../../media/claude-line-cut.js');
const F = require('../../media/claude-diff-fold.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const ROW = 'body:not([data-agent="Codex"]) .tool-diff.cc-row';
const FONT = 13 * 0.85;

const URL_LINE = "    const page = await fetch('https://example.com/api/v2/items/list?page=1&size=20', options);";
const ARROWS = '$order->customerAddress->postalCode->format($style)';

/* The text before each break `positions` gives line `text`. */
const pieces = (text, positions) => [0, ...positions, text.length].slice(1).map((p, i, a) => text.slice(i ? a[i - 1] : 0, p));

test('a long word longer than a row may also break after "(", ",", "/" and before a member\'s ".", not before what closes', () => {
  assert.deepEqual(pieces(URL_LINE, L.breaksOf(URL_LINE, 25)),
    ['    const page = await fetch(', "'https://", 'example', '.com/', 'api/', 'v2/', 'items/', "list?page=1&size=20', options);"],
    'a path and a call: "https:/" stays whole, the second slash before a letter');
  assert.deepEqual(L.breaksOf('x = this.props.someObject?.nestedProperty.deeplyNested.toString()', 25), [8, 14, 25, 41, 54], 'before "." and "?."');
  assert.deepEqual(L.breaksOf('result = transform(firstArgument,secondArgument,3,4,thirdArgument)', 25), [19, 33, 52], 'not after a comma before a digit');
  assert.deepEqual(L.breaksOf('name = "config.production.settings.json"; other.method1().method2()', 25), [14, 25],
    'not before a file\'s extension in quotes, nor in a word of 25 characters, which a row of 25 holds');
  assert.deepEqual(L.breaksOf("html = '<section></section><article></article>'", 20), [], 'not after the "<" of a closing tag');
  assert.deepEqual(L.breaksOf('f(g(h(aVeryLongArgumentName)),(x),/,/*c*/)', 20), [2, 4, 6, 30, 31], 'not before ")", ",", "/", "*"');
  assert.deepEqual(L.breaksOf('call(argumentNameNumberOne)', 26), [5], 'a word of 27 characters is longer than 26');
  assert.deepEqual(L.breaksOf('call(argumentNameNumberOne)', 27), [], 'not than 27');
  assert.deepEqual(L.breaksOf('call(argument,name,in,a,word)', Infinity), [], 'a box too narrow to reckon: none');
  assert.deepEqual(L.breaksOf(`${'word '.repeat(100)}call(argumentNameNumberOne)`, 20), [], 'only in the first 500 characters');
  assert.deepEqual(L.breaksOf('a(b,c/d.e)f', 0), [], 'a word under 20 characters never');
  assert.deepEqual(L.breaksOf(''), []);
});

test('an arrow, or a flag\'s dashes with the character after them, stay on one row where the word reaches past three quarters of one', () => {
  assert.deepEqual(L.joinsOf(ARROWS, 25), [{ at: 6, end: 8, before: true }, { at: 23, end: 25, before: true }, { at: 35, end: 37, before: true }],
    'a break before each arrow after four word characters');
  assert.deepEqual(L.joinsOf('run --some-very-long-flag-name=value --other -x a-b', 25),
    [{ at: 4, end: 7, before: false }, { at: 37, end: 40, before: false }, { at: 45, end: 47, before: false }, { at: 49, end: 51, before: false }],
    'a flag\'s two dashes and its first letter; the dashes inside a long word are its own');
  assert.deepEqual(L.joinsOf('a-very-long-hyphenated-name stays', 25), [], 'a long word of word characters and dashes is no flag');
  assert.deepEqual(L.joinsOf('x?->y', 4).map((j) => [j.at, j.end, j.before]), [[1, 4, false]], '"?->" is one arrow; "x" is no four word characters');
  assert.deepEqual(L.joinsOf('f(x)->y', 4).map((j) => j.before), [true], 'after a closing bracket');
  assert.deepEqual(L.joinsOf('a->b = someFunctionCall()', 36), [], 'a word that ends before 27 of 36 columns');
  assert.deepEqual(L.joinsOf('    a->b = someFunctionCall()', 4, 4).length, 1, 'counted from where the line is drawn: 8 > 4 + 3');
  assert.deepEqual(L.joinsOf('    a->b = someFunctionCall()', 4, 0).length, 1);
  assert.deepEqual(L.joinsOf('    a->b = x', 8, 4), [], '8 is not past 4 + 6');
  assert.equal(L.joinsOf('a->b', Infinity).length, 1, 'a box too narrow to reckon: every one');
  assert.equal(L.joinsOf(Array.from({ length: 60 }, (_, i) => `x${i}->y`).join(' '), 1).length, 40, 'forty at most');
  assert.deepEqual(L.joinsOf(`${'word '.repeat(100)}a->b`, 1), [], 'only in the first 500 characters');
  assert.deepEqual([L.JOIN_REACH, L.JOINS], [0.75, 40]);
});

test('the characters a row holds: whole ones, half the box\'s on two sides, none reckoned under 20', () => {
  assert.deepEqual([F.longestOf(265, FONT), F.longestOf(310, FONT), F.longestOf(339, FONT)], [25, 31, 36], '(width - 98) / (0.6 em), rounded down');
  assert.equal(F.longestOf(230, FONT), Infinity, '19 characters');
  assert.equal(F.longestOf(231, FONT), 20);
  assert.deepEqual([F.longestOf(2400, FONT, true), F.longestOf(2400, FONT, false), F.longestOf(1000, FONT, true)], [166, 347, 136], 'two sides from 1200px');
  assert.equal(F.longestOf(339, 14), 28, 'at the editor\'s font size where it is not VS Code\'s own');
  assert.equal(F.longestOf(0), Infinity, 'a box not laid out');
  assert.equal(F.LEAST_WHOLE, 20);
  const rows = [{ k: '+', t: URL_LINE, n: 1 }];
  const kept = F.fold({ kind: 'edit', rows }, { width: 339, fontSize: FONT });
  assert.equal(kept.longest, 36, 'the fold gives it');
  const word = "fetch('https://example.com/api/v2/item";
  assert.equal(word.length, 38);
  const at = (width) => F.fold({ kind: 'edit', rows: [{ k: '+', t: `x = ${word}`, n: 1 }] }, { width, fontSize: FONT }).sig;
  assert.equal(at(339), at(330), 'drawn again only where the breaks change: a word of 38 characters breaks in rows of 36 and of 34 alike');
  assert.notEqual(at(339), at(360), 'not in rows of 39');
  assert.equal(at(360), at(380), 'nor in rows of 42');
});

test('the size they are reckoned at: the editor\'s in a wide box whose change is applied, where it is over 12/13 of the page\'s', () => {
  assert.equal(F.wordFont(14, 13, false, 600), 14, 'a wide box draws its lines at the editor\'s 14px');
  assert.equal(F.wordFont(14, 13, false, 447), 13 * 0.85, 'a narrow one at the meta size');
  assert.equal(F.wordFont(14, 13, false, 600, true), 13 * 0.85, 'nor a change not applied');
  assert.equal(F.wordFont(12, 13, false, 600), 13 * 0.85, 'an editor size not over 12/13 of the page\'s');
  assert.equal(F.wordFont(16, 13, false, 300), 16, 'an editor size of the user\'s own, at any width');
  assert.equal(F.wordFont(14, 13, true, 300), 14, 'on a Mac 14 is the user\'s own');
  const change = { kind: 'edit', rows: [{ k: '+', t: URL_LINE, n: 1 }] };
  assert.equal(F.fold(change, { width: 600, fontSize: FONT, wordSize: 14 }).longest, 59, '(600 - 98) / 8.4');
  assert.equal(F.fold(change, { width: 600, fontSize: FONT }).longest, 75, 'the lines\' size where none is given');

  const sized = (editor) => ({ document: {}, navigator: { userAgent: 'Linux' },
    getComputedStyle: () => ({ fontSize: '13px', getPropertyValue: (k) => (k === '--vscode-editor-font-size' ? `${editor}px` : '') }) });
  const box = { clientWidth: 600 };
  const DF = F.folds(sized(14));
  let applied = true;
  DF.hold(box, () => !applied);
  assert.equal(DF.fold(box, change, false, false).longest, 59, 'the page\'s fold reckons a wide box at the editor\'s size');
  applied = false;
  assert.equal(DF.fold(box, change, false, false).longest, 75, 'and one not applied at the meta size');
  box.clientWidth = 400;
  applied = true;
  const narrow = F.folds(sized(14));
  narrow.hold(box, () => false);
  assert.equal(narrow.fold(box, change, false, false).longest, 45, 'a narrow box at the meta size: (400 - 98) / 6.63');
});

/* ---------- the page: a stand-in DOM ---------- */

class Text {
  constructor(v) { Object.assign(this, { nodeType: 3, nodeValue: String(v), parentNode: null }); }
  get textContent() { return this.nodeValue; }
}
class El {
  constructor(tag) {
    Object.assign(this, { nodeType: 1, tagName: tag.toUpperCase(), className: '', childNodes: [], parentNode: null, vars: {}, attrs: {} });
    this.style = { setProperty: (k, v) => { this.vars[k] = v; } };
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get classList() { return { contains: (c) => this.className.split(/\s+/).includes(c) }; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.childNodes = []; this.append(new Text(v)); }
  get attributes() { return Object.entries(this.attrs).map(([name, value]) => ({ name, value })); }
  append(...xs) { for (const x of xs) { x.parentNode = this; this.childNodes.push(x); } }
  appendChild(x) { this.append(x); return x; }
  insertBefore(x, ref) { x.parentNode = this; const i = this.childNodes.indexOf(ref); if (i < 0) this.childNodes.push(x); else this.childNodes.splice(i, 0, x); return x; }
  removeChild(x) { this.childNodes.splice(this.childNodes.indexOf(x), 1); x.parentNode = null; return x; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  removeAttribute(k) { delete this.attrs[k]; }
}
const doc = { createElement: (tag) => new El(tag), createTextNode: (v) => new Text(v) };
/* A line's text span: plain text, or pieces { cls, text, tag, attrs } in that element. */
function span(...parts) {
  const s = new El('span');
  s.className = 'diff-text';
  for (const p of parts) {
    if (typeof p === 'string') { s.append(new Text(p)); continue; }
    const c = new El(p.tag || 'span');
    c.className = p.cls;
    for (const [k, v] of Object.entries(p.attrs || {})) c.setAttribute(k, v);
    c.append(new Text(p.text));
    s.append(c);
  }
  return s;
}
/* The text between the <wbr>s under node `n`, the indent that takes no room left out. */
function rowsOf(n) {
  const out = [''];
  const walk = (x) => {
    for (const c of x.childNodes) {
      if (c.nodeType === 3) out[out.length - 1] += c.nodeValue;
      else if (c.tagName === 'WBR') out.push('');
      else if (!c.classList.contains('diff-indent')) walk(c);
    }
  };
  walk(n);
  return out;
}
/* All elements under node `n` in order. */
const all = (n) => n.children.flatMap((c) => [c, ...all(c)]);
const wholes = (n) => all(n).filter((c) => c.className === 'diff-whole').map((c) => c.textContent);
const wbrs = (n) => all(n).filter((c) => c.tagName === 'WBR');

test('a line drawn gets a <wbr>, which a screen reader skips, at each break, in the pieces its colours are in', () => {
  const row = { k: '+', t: URL_LINE };
  const s = span('    const page = await fetch(', { cls: 'cc-code-string', text: "'https://example.com/api/v2/items/list?page=1&size=20'" }, ', options);');
  L.dress(doc, s, row, '', false, { longest: 25 });
  assert.equal(s.textContent, URL_LINE, 'every character still there, in order');
  assert.deepEqual(rowsOf(s), ['const page = await fetch(', "'https://", 'example', '.com/', 'api/', 'v2/', 'items/', "list?page=1&size=20', options);"]);
  assert.ok(wbrs(s).every((w) => w.getAttribute('aria-hidden') === 'true'));
  assert.deepEqual(s.children.map((c) => c.className || c.tagName), ['diff-indent', 'WBR', 'cc-code-string'], 'the first after the plain text, the rest inside the string\'s colour');
  assert.equal(s.className, 'diff-text diff-padded', 'its indent drawn as room, as before');
  assert.deepEqual(wholes(s), []);
});

test('an arrow stays on one row in an element of its own, across the pieces it is in, a changed word split with it', () => {
  const row = { k: '+', t: ARROWS };
  const s = span('$order', { cls: 'cc-code-operator', text: '->' }, 'customerAddress-',
    { cls: 'cc-word', tag: 'ins', text: '>postalCode', attrs: { 'data-start': '', 'data-end': '' } }, '->format($style)');
  L.dress(doc, s, row, '', false, { longest: 25 });
  assert.equal(s.textContent, ARROWS);
  assert.deepEqual(wholes(s), ['->', '->', '->']);
  assert.deepEqual(rowsOf(s), ['$order', '->customerAddress', '->postalCode', '->format(', '$style)'], 'a break before each arrow, and after the call\'s "("');
  const [, second] = all(s).filter((c) => c.className === 'diff-whole');
  assert.deepEqual(second.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : [c.tagName, c.textContent, c.getAttribute('data-start'), c.getAttribute('data-end')])),
    ['-', ['INS', '>', '', null]], 'the changed word\'s first part starts it and ends nothing');
  const rest = all(s).filter((c) => c.tagName === 'INS').at(-1);
  assert.deepEqual([rest.textContent, rest.getAttribute('data-start'), rest.getAttribute('data-end'), rest.className], ['postalCode', null, '', 'cc-word'], 'its last part ends it');
  const first = all(s).find((c) => c.className === 'diff-whole');
  assert.deepEqual(first.children.map((c) => c.className), ['cc-code-operator'], 'an arrow that is a piece of its own: that piece inside it');
});

test('none of it on an unchanged line of an edit, for a screen reader, or without the characters a row holds; no arrow kept in prose or right-to-left text', () => {
  const dressed = (row, o = {}, d = doc) => { const s = span(row.t); L.dress(d, s, row, '', !!o.whole, o); return s; };
  const same = dressed({ k: ' ', t: ARROWS }, { longest: 25 });
  assert.deepEqual([wbrs(same).length, wholes(same)], [0, []], 'an unchanged line of an edit');
  const file = dressed({ k: ' ', t: ARROWS }, { longest: 25, whole: true });
  assert.deepEqual([wbrs(file).length, wholes(file).length], [4, 3], 'a whole file\'s');
  const reader = { ...doc, body: new El('body') };
  reader.body.className = 'vscode-dark vscode-using-screen-reader';
  const spoken = dressed({ k: '+', t: ARROWS }, { longest: 25 }, reader);
  assert.deepEqual([wbrs(spoken).length, wholes(spoken)], [0, []], 'a screen reader');
  const bare = dressed({ k: '+', t: ARROWS });
  assert.deepEqual([wbrs(bare).length, wholes(bare)], [0, []], 'no characters a row holds given');
  const prose = dressed({ k: '+', t: ARROWS }, { longest: 25, prose: true });
  assert.deepEqual([rowsOf(prose), wholes(prose)], [['$order->customerAddress->postalCode->format(', '$style)'], []], 'prose: its breaks, no arrow');
  const rtl = `${ARROWS} // שלום`;
  const right = dressed({ k: '-', t: rtl }, { longest: 25 });
  assert.deepEqual([wbrs(right).length, wholes(right)], [1, []], 'right-to-left text: the same');
  const narrow = dressed({ k: '+', t: ARROWS }, { longest: Infinity });
  assert.deepEqual([wbrs(narrow).length, wholes(narrow).length], [3, 3], 'a box too narrow to reckon: no break of its own, every arrow kept, a break before each');
});

test('a line cut breaks in what is left of it, its words after it; a shared indent counts from where it is drawn', () => {
  const t = URL_LINE.slice(0, 60);
  const row = { k: '+', t, cut: [0, URL_LINE.length - 60, 'changed'] };
  const s = span(URL_LINE);
  L.dress(doc, s, row, '', false, { longest: 25 });
  assert.equal(s.textContent, `${t}… 34 more characters, with changes`);
  assert.deepEqual(rowsOf(s), ['const page = await fetch(', "'https://", 'example', '.com/', 'api/', 'v2/', 'ite… 34 more characters, with changes']);
  assert.equal(s.children.at(-1).className, 'diff-cut diff-cut-end', 'the end words after the last break');

  const front = { k: '+', t: 'customerAddress->postalCode->format($style)', cut: [8, 0] };
  const f = span(ARROWS);
  L.dress(doc, f, front, '        ', false, { longest: 25 });
  assert.deepEqual([f.children[0].className, wholes(f)], ['diff-cut', ['->', '->']], 'cut off its start: "… " first, its own arrows');

  const rows = [{ k: '+', t: '        a->b' }, { k: '+', t: '        c' }];
  const shared = L.sharedIndent(rows);
  const near = span(rows[0].t);
  L.dress(doc, near, rows[0], shared, false, { longest: 20 });
  assert.deepEqual(wholes(near), [], '"a->b" ends 4 columns into what is drawn, not past 15');
  const far = span(rows[0].t);
  L.dress(doc, far, rows[0], shared, false, { longest: 4 });
  assert.deepEqual(wholes(far), ['->'], 'past 3');
});

test('the painter dresses each line with the characters a row holds and whether its file is prose, by the file each is of', () => {
  const rows = [{ k: '+', t: ARROWS }, { k: 'f', t: 'Update notes/README.md' }, { k: '+', t: ARROWS }];
  const paint = L.painterOf(doc, rows, null, false, { longest: 25, path: 'src/order.php' })(rows);
  const a = span(ARROWS);
  const b = span(ARROWS);
  paint(0, a);
  paint(2, b);
  assert.deepEqual([wholes(a).length, wholes(b).length], [3, 0], 'the second file is prose');
  assert.deepEqual([wbrs(a).length, wbrs(b).length], [4, 1]);
  const md = span(ARROWS);
  L.painterOf(doc, [rows[0]], null, false, { longest: 25, path: 'docs/guide.markdown' })([rows[0]])(0, md);
  assert.deepEqual(wholes(md), [], 'a change of a prose file');
  const none = span(ARROWS);
  L.painterOf(doc, [rows[0]], null)([rows[0]])(0, none);
  assert.deepEqual([wbrs(none).length, wholes(none)], [0, []], 'as before where it is given none');

  const win = { document: doc, navigator: { userAgent: 'Linux' }, getComputedStyle: () => ({ fontSize: '13px', getPropertyValue: () => '' }) };
  const DF = F.folds(win);
  const kept = F.fold({ kind: 'edit', path: 'src/order.php', rows: [{ k: '+', t: ARROWS, n: 1 }] }, { width: 265, fontSize: FONT });
  const s = span(ARROWS);
  DF.dressOf(kept, null)(kept.change.rows)(0, s);
  assert.deepEqual([wbrs(s).length, wholes(s).length], [4, 3], 'the page\'s fold gives it the characters its box holds, 25');
  const prose = F.fold({ kind: 'edit', path: 'CHANGES.txt', rows: [{ k: '+', t: ARROWS, n: 1 }] }, { width: 265, fontSize: FONT });
  const p = span(ARROWS);
  DF.dressOf(prose, null)(prose.change.rows)(0, p);
  assert.deepEqual(wholes(p), [], 'and its file');
});

test('a kept arrow is laid out on one row; the line\'s text still breaks anywhere where nothing else lets it, as the panel\'s', () => {
  const css = fs.readFileSync(path.join(MEDIA, 'claude-line-cut.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((x) => x.trim().replace(/\s+/g, ' ')).includes(`${ROW} .diff-whole`));
  assert.equal(rules.length, 1);
  assert.equal(rules[0][2].trim().replace(/\s+/g, ' '), 'white-space: pre;');
  const chat = fs.readFileSync(path.join(MEDIA, 'chat.css'), 'utf8');
  const row = /\n\.diff-row \{([^}]*)\}/.exec(chat)[1];
  assert.match(row, /white-space: pre-wrap;/);
  assert.match(row, /overflow-wrap: anywhere;/, 'kept: the panel\'s line text has it too');
  assert.doesNotMatch(css, /overflow-wrap|word-break/, 'nothing of this sheet changes it');
});
