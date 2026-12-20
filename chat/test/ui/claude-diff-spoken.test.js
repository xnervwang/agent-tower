// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file's change on a Claude Code page laid out for a screen reader, as the Claude Code panel's new look lays out its
 * lines then (media/claude-diff-spoken.js, its rules in media/claude-diff-spoken.css): each line a paragraph, an added or
 * removed line's number and sign one part saying "<number> <sign> ", any other line's number and sign each with a space
 * after it, a whole file's lines never joined; laid out otherwise again, the lines as drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SP = require('../../media/claude-diff-spoken.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-diff-spoken.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* A stand-in document whose body has classes `classes`, and elements with what lay uses of them. */
function fakeDoc(classes = []) {
  const doc = { body: { classList: { contains: (c) => classes.includes(c) } } };
  doc.createElement = (tag) => {
    const e = {
      tagName: tag.toUpperCase(), className: '', dataset: {}, attrs: {}, children: [], parent: null, ownerDocument: doc, _text: '',
      get classList() {
        const list = () => e.className.split(/\s+/).filter(Boolean);
        return { contains: (c) => list().includes(c), add: (c) => { if (!list().includes(c)) e.className = [...list(), c].join(' '); }, remove: (c) => { e.className = list().filter((x) => x !== c).join(' '); } };
      },
      get textContent() { return e._text + e.children.map((c) => c.textContent).join(''); },
      set textContent(t) { e._text = String(t); e.children = []; },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute(k) { return k in e.attrs ? e.attrs[k] : null; },
      removeAttribute(k) { delete e.attrs[k]; },
      append(...kids) { for (const k of kids) { k.parent = e; e.children.push(k); } },
      remove() { if (e.parent) e.parent.children = e.parent.children.filter((c) => c !== e); e.parent = null; },
      before(k) { k.parent = e.parent; e.parent.children.splice(e.parent.children.indexOf(e), 0, k); },
      querySelector(sel) {
        const m = /^:scope > \.([\w-]+)$/.exec(sel);
        return m ? e.children.find((c) => c.classList.contains(m[1])) || null : null;
      },
      querySelectorAll() {
        const out = [];
        for (const c of e.children) {
          if (c.classList.contains('diff-split')) out.push(...c.children.filter((x) => /\bd-(?:add|del|ctx)\b/.test(x.className)));
          else if (/\bdiff-row\b/.test(c.className) && /\bd-(?:add|del|ctx)\b/.test(c.className)) out.push(c);
        }
        return out;
      },
    };
    return e;
  };
  return doc;
}
const span = (doc, cls, text) => { const e = doc.createElement('span'); e.className = cls; e.textContent = text; return e; };
/* The rows drawChange draws: [kind, number, sign, text], with a gap row where kind is '~'. */
function rowsOf(doc, rows, whole = false) {
  const list = doc.createElement('div');
  list.className = whole ? 'diff-rows whole-file' : 'diff-rows';
  for (const [k, n, s, t] of rows) {
    const row = doc.createElement('div');
    if (k === '~') { row.className = 'diff-row d-gap'; row.textContent = t; list.append(row); continue; }
    row.className = `diff-row ${k === '+' ? 'd-add' : k === '-' ? 'd-del' : 'd-ctx'}`;
    if (n !== null) row.append(span(doc, 'diff-n', n));
    row.append(span(doc, 'diff-sign', s), span(doc, 'diff-text', t));
    list.append(row);
  }
  return list;
}
const parts = (row) => row.children.map((c) => [c.className, c.textContent]);

test('laid out for a screen reader: each line a paragraph, a changed line\'s number and sign one part', () => {
  const doc = fakeDoc([SP.SPOKEN]);
  const list = rowsOf(doc, [[' ', '9', '', 'a = 1'], ['-', '10', '−', 'b = 2'], ['+', '10', '+', 'b = 3'], ['~', null, '', '4 unchanged lines']]);
  SP.lay(list, doc);
  const [ctx, del, add, gap] = list.children;
  assert.deepEqual([ctx, del, add].map((r) => r.getAttribute('role')), ['paragraph', 'paragraph', 'paragraph']);
  assert.equal(gap.getAttribute('role'), null, 'a row that is not a line is not one');
  assert.deepEqual(parts(del), [['diff-sign diff-n-sign', '10 − '], ['diff-text', 'b = 2']]);
  assert.deepEqual(parts(add), [['diff-sign diff-n-sign', '10 + '], ['diff-text', 'b = 3']]);
  assert.deepEqual(parts(ctx), [['diff-n', '9 '], ['diff-sign', ''], ['diff-text', 'a = 1']], 'an unchanged line: its number with a space after it');
  SP.lay(list, doc);
  assert.deepEqual(parts(add), [['diff-sign diff-n-sign', '10 + '], ['diff-text', 'b = 3']], 'laid out twice, the same');
});

test("a line without a number, and a whole file's lines, keep their number and sign apart", () => {
  const doc = fakeDoc([SP.SPOKEN]);
  const bare = rowsOf(doc, [['-', null, '−', 'x'], ['+', '', '+', 'y']]);
  SP.lay(bare, doc);
  assert.deepEqual(parts(bare.children[0]), [['diff-sign', '− '], ['diff-text', 'x']]);
  assert.deepEqual(parts(bare.children[1]), [['diff-n', ''], ['diff-sign', '+ '], ['diff-text', 'y']]);
  const whole = rowsOf(doc, [['+', '1', '+', 'first'], ['+', '2', '+', 'second']], true);
  SP.lay(whole, doc);
  assert.deepEqual(parts(whole.children[1]), [['diff-n', '2 '], ['diff-sign', '+ '], ['diff-text', 'second']]);
  assert.equal(whole.children[1].getAttribute('role'), 'paragraph');
});

test('laid out otherwise, the lines are as drawn, and a page that stops being laid out for a screen reader gets them back', () => {
  const plainDoc = fakeDoc();
  const drawn = rowsOf(plainDoc, [['-', '3', '−', 'old'], ['+', '3', '+', 'new']]);
  SP.lay(drawn, plainDoc);
  assert.deepEqual(parts(drawn.children[0]), [['diff-n', '3'], ['diff-sign', '−'], ['diff-text', 'old']]);
  assert.equal(drawn.children[0].getAttribute('role'), null);
  const on = fakeDoc([SP.SPOKEN]);
  const list = rowsOf(on, [[' ', '2', '', 'kept'], ['-', '3', '−', 'old'], ['+', '3', '+', 'new']]);
  SP.lay(list, on);
  const off = fakeDoc();
  for (const r of list.children) r.ownerDocument = off;
  SP.lay(list, off);
  assert.deepEqual(list.children.map(parts), [[['diff-n', '2'], ['diff-sign', ''], ['diff-text', 'kept']], [['diff-n', '3'], ['diff-sign', '−'], ['diff-text', 'old']],
    [['diff-n', '3'], ['diff-sign', '+'], ['diff-text', 'new']]]);
  assert.deepEqual(list.children.map((r) => r.getAttribute('role')), [null, null, null]);
  assert.deepEqual(list.children[1].children[1].dataset, {}, 'nothing left of the joined part');
});

test("the lines side by side too, the old side's unchanged copy a paragraph as well", () => {
  const doc = fakeDoc([SP.SPOKEN]);
  const list = doc.createElement('div');
  list.className = 'diff-rows';
  const split = doc.createElement('div');
  split.className = 'diff-split';
  const cell = (cls, n, s, t) => { const c = doc.createElement('div'); c.className = `diff-row diff-cell ${cls}`; c.append(span(doc, 'diff-n', n), span(doc, 'diff-sign', s), span(doc, 'diff-text', t)); return c; };
  split.append(cell('d-del', '4', '−', 'a'), cell('d-add', '4', '+', 'b'));
  list.append(split);
  SP.lay(list, doc);
  assert.deepEqual(split.children.map(parts), [[['diff-sign diff-n-sign', '4 − '], ['diff-text', 'a']], [['diff-sign diff-n-sign', '4 + '], ['diff-text', 'b']]]);
});

test("the look: a number reaching a column into the sign's place, the joined part across both places at their right", () => {
  const decl = (sel) => { for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (m[1].trim() === sel) return m[2].replace(/\s+/g, ' ').trim(); return ''; };
  const L = 'body[data-agent="Claude Code"] .diff-rows .diff-row[role="paragraph"]';
  assert.equal(decl(`${L} > .diff-n`), 'min-width: calc((var(--digits) + 1) * 1ch); white-space: pre; margin-right: -1ch;');
  assert.equal(decl(`${L} > .diff-sign`), 'white-space: pre;');
  assert.equal(decl(`${L} > .diff-sign.diff-n-sign`), 'width: calc((var(--digits) + 3) * 1ch); margin-left: 0; padding-left: 0; text-align: right;');
});

test('the page lays out each change it draws, on a Claude Code page alone, loading it before chat.js', () => {
  assert.ok(at('claude-diff-spoken.js') >= 0 && at('claude-diff-spoken.js') < at('chat.js'));
  assert.match(PAGE, /const DSP = AGENT === 'Claude Code' && window\.ClaudeDiffSpoken \? window\.ClaudeDiffSpoken\.follow\(window\) : null;/);
  assert.match(PAGE, /list\.replaceChildren\(\.\.\.rows\);\n(?:\s*\/\*[\s\S]*?\*\/\n)?\s*if \(typeof DSP !== 'undefined' && DSP\) DSP\.lay\(list\);\n\s*box\.replaceChildren\(list\);/);
});

test("laid out for a screen reader the code shows as text alone, unless the change's lines hold a right-to-left script", () => {
  const SRC = fs.readFileSync(path.join(MEDIA, 'claude-diff-spoken.js'), 'utf8');
  assert.ok(SP.RIGHT_TO_LEFT.test('x = "שלום עולם"'), 'Hebrew');
  assert.ok(SP.RIGHT_TO_LEFT.test('label = "مرحبا"'), 'Arabic');
  assert.ok(!SP.RIGHT_TO_LEFT.test('total = width * height'), 'no script written right to left');
  assert.match(SRC, /const text = on && !lines\.some\(\(l\) => RIGHT_TO_LEFT\.test\(/, 'one such line keeps every line of the change in colour');
  assert.match(SRC, /coloured\.set\(code, Array\.from\(code\.childNodes\)\.map\(\(n\) => n\.cloneNode\(true\)\)\);\n\s*for \(let k = code\.querySelector\(KIND\); k; k = code\.querySelector\(KIND\)\) k\.replaceWith\(\.\.\.Array\.from\(k\.childNodes\)\);/,
    'the pieces of its kinds give way to their text, the marks of its changed words kept, and what was drawn is kept');
  assert.match(SRC, /if \(was\) \{ code\.replaceChildren\(\.\.\.was\); coloured\.delete\(code\); \}/, 'laid out otherwise again, the code as it was drawn');
});
