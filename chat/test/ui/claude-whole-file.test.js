// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A write of a whole file on a Claude Code or OpenCode page, in a call's row and in its request card, as the Claude
 * Code panel's new look draws a new file (media/claude-whole-file.js, media/claude-whole-file.css, drawChange in
 * media/chat.js): each line with its number in the file, in a column as wide as the widest number and at least two
 * wide, the place of the sign left empty, no fill on the line; never side by side. Any other change, and a Codex page,
 * keep their drawing.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const WF = require('../../media/claude-whole-file.js');
const { fakeEl, findAll } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const SHEET = fs.readFileSync(path.join(ROOT, 'media', 'claude-whole-file.css'), 'utf8');

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* chat.js's drawChange with its rows side by side (diffCell, fileHead, splitRows), given `wf` as the page's WF, or
   with no WF declared at all as the other checks run it. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawWith(wf) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  const body = `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`;
  return wf === undefined ? new Function('document', 'el', body)(document, el) : new Function('document', 'el', 'WF', body)(document, el, wf);
}
/* What each line of a drawn change shows: its kind, number, sign and text. */
const lines = (box) => findAll(box, /\bdiff-row\b/).map((r) => [r.className.replace(/^diff-row\s*/, ''), ...r.children.map((c) => c.textContent)]);

/* A new file's text as the call's input gives it (view-model.js changeOf): every line added, none numbered. */
const INPUT = Object.freeze({ kind: 'write', path: '/w/total.js', added: 3, removed: 0, more: 0,
  rows: Object.freeze([{ k: '+', t: 'function total(items) {' }, { k: '+', t: '  return items.length;' }, { k: '+', t: '}' }]) });

test('a write all of whose lines are added is a whole file: each line numbered as in the file, the numbers at least two columns wide', () => {
  const w = WF.wholeFile(INPUT);
  assert.ok(w, 'the input of a write is a whole file');
  assert.deepEqual(w.change.rows.map((r) => [r.k, r.n, r.t]), [['+', 1, 'function total(items) {'], ['+', 2, '  return items.length;'], ['+', 3, '}']]);
  assert.equal(w.digits, 2, 'three lines take the two columns the panel keeps at the least');
  assert.equal(w.change.kind, 'write');
  assert.equal(w.change.path, '/w/total.js');
  assert.equal(INPUT.rows[0].n, undefined, 'the change it was given stays as it was');

  const long = { kind: 'write', path: '/w/t.txt', rows: Array.from({ length: 160 }, (_, i) => ({ k: '+', t: `row ${i + 1}` })), more: 140 };
  assert.equal(WF.wholeFile(long).digits, 3, 'a hundred lines and more take three columns');
  assert.equal(WF.wholeFile(long).change.more, 140, 'the lines left out stay counted');
});

test("the numbers a request's texts give a new file's lines are kept", () => {
  /* view-model.js changeOfTexts with no file before: every line added, numbered from 1. */
  const card = { kind: 'write', path: '/w/total.js', rows: [{ k: '+', t: 'a', n: 1 }, { k: '+', t: 'b', n: 2 }] };
  assert.deepEqual(WF.wholeFile(card).change.rows, card.rows);
});

test('an edit, a patch, a write that replaces lines, an empty write and no change are not whole files', () => {
  assert.equal(WF.wholeFile({ kind: 'edit', rows: [{ k: '+', t: 'a', n: 1 }] }), null, 'the numbered change of a result is an edit');
  assert.equal(WF.wholeFile({ kind: 'patch', rows: [{ k: 'f', t: 'Add File a.txt' }, { k: '+', t: 'a' }] }), null);
  assert.equal(WF.wholeFile({ kind: 'write', rows: [{ k: ' ', t: 'a', o: 1, n: 1 }, { k: '+', t: 'b', n: 2 }] }), null);
  assert.equal(WF.wholeFile({ kind: 'write', rows: [] }), null);
  assert.equal(WF.wholeFile(null), null);
});

test("the page draws a whole file's lines numbered, its sign's place kept, never side by side", () => {
  const draw = drawWith(WF);
  const box = el('div', 'tool-diff');
  draw(box, INPUT, true, (k) => (k === '-' ? '−' : k === '+' ? '+' : ''));
  const list = box.children[0];
  assert.equal(list.className, 'diff-rows whole-file');
  assert.equal(list.style.getPropertyValue('--digits'), '2');
  assert.equal(findAll(box, /\bdiff-split\b/).length, 0, 'not side by side even when asked');
  assert.deepEqual(lines(box), [['d-add', '1', '+', 'function total(items) {'], ['d-add', '2', '+', '  return items.length;'], ['d-add', '3', '+', '}']]);

  const card = el('div', 'perm-diff');
  draw(card, { ...INPUT, rows: INPUT.rows.map((r, i) => ({ ...r, n: i + 1 })) }, false, null);
  assert.equal(card.children[0].className, 'diff-rows whole-file', "the request card's draws it the same way");
});

test('any other change is drawn as before, and so is every change on a page without WF', () => {
  const edit = { kind: 'edit', path: '/w/a.js', rows: [{ k: '-', t: 'x', o: 1 }, { k: '+', t: 'y', n: 1 }] };
  for (const wf of [WF, null, undefined]) {
    const box = el('div');
    drawWith(wf)(box, edit, false);
    assert.equal(box.children[0].className, 'diff-rows');
    assert.deepEqual(lines(box), [['d-del', '1', '-', 'x'], ['d-add', '1', '+', 'y']]);
  }
  for (const wf of [null, undefined]) {
    const box = el('div');
    drawWith(wf)(box, INPUT, false);
    assert.equal(box.children[0].className, 'diff-rows', 'a Codex page, and a check that runs drawChange alone, have no whole file');
    assert.deepEqual(lines(box)[0], ['d-add', '+', 'function total(items) {']);
  }
});

test('the page takes the module on a Claude Code or OpenCode page, not on a Codex one, and loads it before chat.js', () => {
  assert.match(PAGE, /const WF = AGENT !== 'Codex' && window\.ClaudeWholeFile \? window\.ClaudeWholeFile : null;/);
  assert.ok(at('claude-whole-file.js') >= 0 && at('claude-whole-file.js') < at('chat.js'));
  assert.ok(at('claude-whole-file.css') > at('chat.css') && at('claude-whole-file.css') > at('claude-card-diff.css'),
    'its sheet comes after those whose rules for the lines it replaces');
});

/* Each rule of the sheet: its selector and its declarations. */
function rules(css) {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ selector: m[1].trim(), decl });
  }
  return out;
}

test("the sheet draws a whole file's lines as the panel's new look does, on every page but Codex's", () => {
  const all = rules(SHEET);
  assert.ok(all.length && all.every((r) => /^body:not\(\[data-agent="Codex"\]\) (\.perm-diff )?\.diff-rows\.whole-file /.test(r.selector)), 'a Codex page keeps its own');
  const of = (selector) => (all.find((r) => r.selector === `body:not([data-agent="Codex"]) ${selector}`) || {}).decl;
  assert.deepEqual(of('.diff-rows.whole-file .diff-row'), { 'padding-left': '10px', background: 'none' }, 'a line starts 10px in, with no fill');
  assert.deepEqual(of('.diff-rows.whole-file .diff-n'), { 'min-width': 'calc(var(--digits, 2) * 1ch)', 'padding-right': '0', color: 'var(--cc-quiet, var(--muted))', opacity: '1' },
    'its number in the quiet ink, in a column as wide as the widest number');
  assert.deepEqual(of('.diff-rows.whole-file .diff-sign'), { width: '1.5ch', visibility: 'hidden' }, "the sign's place, one and a half columns, left empty");
  assert.deepEqual(of('.perm-diff .diff-rows.whole-file .d-add .diff-n'), { color: 'var(--cc-primary, var(--vscode-foreground))' },
    "on the request card a line added has its number in the text colour, as on the panel's card");
});
