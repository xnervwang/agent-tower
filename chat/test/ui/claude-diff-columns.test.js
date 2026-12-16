// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The columns before the text of a change's lines on a Claude Code or OpenCode page, as the Claude Code panel's new
 * look lays them out (media/claude-diff-columns.js, the rules in media/chat.css, drawChange and the call row in
 * media/chat.js): the number in a column as wide as the widest number, at least two, then three columns for the sign,
 * one column in when there are numbers; an edit's row without numbers that has no result yet or failed keeping the
 * room of two digits. A Codex page keeps its own columns.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DC = require('../../media/claude-diff-columns.js');
const WF = require('../../media/claude-whole-file.js');
const { fakeEl, findAll } = require('./codex-fake-page');
const { at } = require('./page-order');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

const rows = (...nums) => nums.map(([k, o, n]) => ({ k, t: 'x', ...(o ? { o } : {}), ...(n ? { n } : {}) }));

test('the numbers take as many columns as the widest of them, old or new, and at least two; none when no line has one', () => {
  assert.equal(DC.digitsOf({ rows: rows(['-', 3, 0], ['+', 0, 3]) }), 2, 'one digit still takes the two the panel keeps at the least');
  assert.equal(DC.digitsOf({ rows: rows([' ', 98, 99], ['-', 99, 0], ['+', 0, 99]) }), 2);
  assert.equal(DC.digitsOf({ rows: rows([' ', 99, 100]) }), 3, 'a new number of three digits');
  assert.equal(DC.digitsOf({ rows: rows(['-', 1000, 0], ['+', 0, 998]) }), 4, 'an old number of four digits');
  assert.equal(DC.digitsOf({ rows: [{ k: '-', t: 'a' }, { k: '+', t: 'b' }, { k: '~', count: 4 }, { k: '@', t: '' }] }), 0, "an edit's own strings have no numbers");
  assert.equal(DC.digitsOf({ rows: [{ k: '+', t: 'a', n: 0 }, { k: '+', t: 'b', n: -4 }, { k: '+', t: 'c', n: 2.5 }, { k: '+', t: 'd', n: '7' }] }), 0, 'what is not a line number is none');
  assert.equal(DC.digitsOf(null), 0);
  assert.equal(DC.digitsOf({}), 0);
  assert.equal(DC.MIN_DIGITS, WF.MIN_DIGITS, 'the same least width as a whole file');
});

const EDIT = JSON.stringify({ file_path: '/w/total.js', old_string: 'const LIMIT = 10;', new_string: 'const LIMIT = 12;', replace_all: false }, null, 2);
const call = (over) => ({ kind: 'tool', name: 'Edit', state: 'running', input: EDIT, change: { kind: 'edit', rows: [{ k: '-', t: 'const LIMIT = 10;' }, { k: '+', t: 'const LIMIT = 12;' }] }, ...over });

test("an edit's row keeps the room of its numbers while the call has no result, and when it ended in an error", () => {
  assert.equal(DC.keepsNumberRoom(call()), true, 'waiting on its request, or running');
  assert.equal(DC.keepsNumberRoom(call({ state: 'error' }), true), true, 'declined or failed');
  assert.equal(DC.keepsNumberRoom(call({ state: 'aborted' }), true), true, 'stopped');
  assert.equal(DC.keepsNumberRoom(call({ state: 'done', outcome: 'declined' }), true), true, 'a call drawn not applied though it ended');
  assert.equal(DC.keepsNumberRoom(call({ state: 'done' })), false, 'one that has its result');
  assert.equal(DC.keepsNumberRoom(call({ state: 'done' }), false), false);
  assert.equal(DC.keepsNumberRoom(call({ input: JSON.stringify({ file_path: '/w/a', old_string: 'a', new_string: 'b', replace_all: true }) })), true,
    'replacing every match, as the panel keeps it for any row it draws itself');
  assert.equal(DC.keepsNumberRoom(call({ name: 'edit', input: JSON.stringify({ filePath: '/w/a', oldString: 'a', newString: 'b' }) })), true, "OpenCode's edit");
  assert.equal(DC.keepsNumberRoom(call({ input: { file_path: '/w/a', old_string: 'a', new_string: 'b' } })), true, 'an input given as an object');
});

test("a subagent's row, an edit between tabs and spaces, and any other call keep no room", () => {
  assert.equal(DC.keepsNumberRoom(call({ subagent: { childId: 'sub-7f3a', title: 'Check' } })), false, "a subagent's row");
  const indented = (before, after) => call({ state: 'error', input: JSON.stringify({ file_path: '/w/a', old_string: before, new_string: after }) });
  assert.equal(DC.keepsNumberRoom(indented('if (a) {\n\treturn 1;\n}', 'if (a) {\n  return 1;\n}'), true), false, 'tabs into spaces');
  assert.equal(DC.keepsNumberRoom(indented('if (a) {\n  return 1;\n}', 'if (a) {\n\treturn 1;\n}'), true), false, 'spaces into tabs');
  assert.equal(DC.keepsNumberRoom(indented('if (a) {\n\treturn 1;\n}', 'if (a) {\n\treturn 2;\n}'), true), true, 'tabs kept as tabs');
  assert.equal(DC.keepsNumberRoom(indented('if (a) {\n    return 1;\n}', 'if (a) {\n    return 2;\n}'), true), true, 'spaces kept as spaces');
  assert.equal(DC.keepsNumberRoom(call({ name: 'Write', input: JSON.stringify({ file_path: '/w/a', content: 'a\n' }) })), false, 'a write');
  assert.equal(DC.keepsNumberRoom(call({ name: 'MultiEdit', input: JSON.stringify({ file_path: '/w/a', edits: [{ old_string: 'a', new_string: 'b' }] }) })), false, 'several edits');
  assert.equal(DC.keepsNumberRoom(call({ name: 'apply_patch', input: JSON.stringify({ patchText: '*** Begin Patch' }), change: { kind: 'patch', rows: [] } })), false, 'a patch');
  assert.equal(DC.keepsNumberRoom(call({ input: '' })), false, 'no input');
  assert.equal(DC.keepsNumberRoom(null), false);
});

test("a long edit's input, cut short on the page, has its change's lines stand for its texts", () => {
  const cut = `{\n  "file_path": "/w/a",\n  "old_string": "${'x'.repeat(40)}\n… (300 more characters)`;
  const change = (k1, t1, k2, t2) => ({ kind: 'edit', rows: [{ k: ' ', t: 'if (a) {' }, { k: k1, t: t1 }, { k: k2, t: t2 }, { k: '~', count: 3 }, { k: ' ', t: '}' }] });
  const texts = DC.editTexts({ input: cut, change: change('-', '\treturn 1;', '+', '\treturn 2;') });
  assert.deepEqual(texts, { before: 'if (a) {\n\treturn 1;\n}', after: 'if (a) {\n\treturn 2;\n}' }, 'each side its unchanged lines and its own');
  assert.equal(DC.keepsNumberRoom({ state: 'error', input: cut, change: change('-', '\treturn 1;', '+', '\treturn 2;') }, true), true);
  assert.equal(DC.keepsNumberRoom({ state: 'error', input: cut, change: change('-', '\treturn 1;', '+', '  return 1;') }, true), false, 'tabs into spaces there too');
  assert.equal(DC.editTexts({ input: `{\n  "file_path": "/w/a",\n  "edits": [\n    { "old_string": "a`, change: change('-', 'a', '+', 'b') }), null, 'several edits cut short');
  assert.equal(DC.editTexts({ input: `{\n  "file_path": "/w/a",\n  "old_string": "a`, change: { kind: 'patch', rows: [] } }), null, 'not an edit');
});

/* An element as the page makes one, its style taking custom properties. */
function el(tag, cls, text) {
  const e = fakeEl(tag);
  const props = new Map();
  e.style = { setProperty: (k, v) => props.set(k, String(v)), getPropertyValue: (k) => props.get(k) || '' };
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/* chat.js's drawChange with its rows side by side, given `dc` as the page's DC and `wf` as its WF; either left
   undeclared, as the other checks run it, when undefined. */
const cwdFrom = PAGE.indexOf('  const CWDS = (document.body.dataset.cwd');
const cwdTo = PAGE.indexOf('\n', PAGE.indexOf('  const inFolder = ', cwdFrom)) + 1;
const drawFrom = PAGE.indexOf('  function diffCell(');
const drawTo = PAGE.indexOf('\n  }\n', PAGE.indexOf('  function drawChange(')) + 4;
function drawWith(dc, wf) {
  assert.ok(cwdFrom > 0 && cwdTo > cwdFrom && drawFrom > 0 && drawTo > drawFrom, 'the page has its folders and drawChange');
  const document = { body: { dataset: { cwd: '/w' } } };
  const names = ['document', 'el', ...(dc === undefined ? [] : ['DC']), ...(wf === undefined ? [] : ['WF'])];
  const args = [document, el, ...(dc === undefined ? [] : [dc]), ...(wf === undefined ? [] : [wf])];
  return new Function(...names, `${PAGE.slice(cwdFrom, cwdTo)}\n${PAGE.slice(drawFrom, drawTo)}\nreturn drawChange;`)(...args);
}
const digitsDrawn = (box) => box.children[0].style.getPropertyValue('--digits');

test('the page sets the columns of the widest number on the rows of a numbered change, in one column and side by side', () => {
  const numbered = { kind: 'edit', path: '/w/a.js', rows: rows([' ', 8, 8], ['-', 9, 0], ['+', 0, 9], [' ', 10, 10]) };
  for (const split of [false, true]) {
    const box = el('div', 'tool-diff');
    drawWith(DC, WF)(box, numbered, split);
    assert.equal(digitsDrawn(box), '2', split ? 'side by side' : 'in one column');
    assert.equal(findAll(box, /\bdiff-n\b/).length > 0, true, 'the lines have their numbers');
  }
  const long = el('div', 'tool-diff');
  drawWith(DC, WF)(long, { kind: 'edit', path: '/w/a.js', rows: rows(['-', 120, 0], ['+', 0, 1204]) }, false);
  assert.equal(digitsDrawn(long), '4');

  const own = el('div', 'tool-diff');
  drawWith(DC, WF)(own, { kind: 'edit', path: '/w/a.js', rows: [{ k: '-', t: 'a' }, { k: '+', t: 'b' }] }, false);
  assert.equal(digitsDrawn(own), '', "an edit's own strings leave it to the sheet");
  assert.deepEqual(own.children[0].children[0].children.map((c) => c.className), ['diff-sign', 'diff-text'], 'and have no number before their sign');

  const whole = el('div', 'tool-diff');
  drawWith(DC, WF)(whole, { kind: 'write', path: '/w/t.js', rows: Array.from({ length: 120 }, (_, i) => ({ k: '+', t: `row ${i}` })) }, false);
  assert.equal(digitsDrawn(whole), '3', "a whole file's, as before");
});

test('a page without the module, and a check that runs drawChange alone, set no columns but a whole file\'s', () => {
  const numbered = { kind: 'edit', path: '/w/a.js', rows: rows(['-', 9, 0], ['+', 0, 9]) };
  for (const dc of [null, undefined]) {
    const box = el('div');
    drawWith(dc, WF)(box, numbered, false);
    assert.equal(digitsDrawn(box), '', 'a Codex page has no DC');
  }
  const box = el('div');
  drawWith(undefined, WF)(box, { kind: 'write', path: '/w/t.js', rows: [{ k: '+', t: 'a' }] }, false);
  assert.equal(digitsDrawn(box), '2');
});

test('the page takes the module on a Claude Code or OpenCode page, marks the rows that keep the room, and loads it before chat.js', () => {
  assert.match(PAGE, /const DC = AGENT !== 'Codex' && window\.ClaudeDiffColumns \? window\.ClaudeDiffColumns : null;/);
  assert.match(PAGE, /const digits = whole \? whole\.digits : typeof DC !== 'undefined' && DC \? DC\.digitsOf\(change\) : 0;\n\s*if \(digits\) list\.style\.setProperty\('--digits', String\(digits\)\);/);
  assert.match(PAGE, /entry\.diffBox\.classList\.toggle\('not-applied', !!CD && !!change && CD\.rowNotApplied\(item\)\);\n(?:\s*\/\*[^\n]*\*\/\n)?\s*entry\.diffBox\.classList\.toggle\('keeps-room', !!DC && !!change && DC\.keepsNumberRoom\(item, !!CD && CD\.rowNotApplied\(item\)\)\);/,
    "the call's row marks its box as it marks it not applied");
  assert.ok(at('claude-diff-columns.js') > 0 && at('claude-diff-columns.js') < at('chat.js'), 'the page loads it before chat.js');
});

/* Each rule of a sheet: its selector and its declarations. */
function rulesOf(css) {
  const out = [];
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    out.push({ selector: m[1].trim(), decl });
  }
  return out;
}
const RULES = rulesOf(CSS);
const ruleOf = (selector) => (RULES.find((r) => r.selector === selector) || {}).decl;
const P = 'body:not([data-agent="Codex"])';

test('the sheet lays out the columns as the panel\'s new look does, on every page but Codex\'s', () => {
  assert.deepEqual(ruleOf(`${P} .diff-rows`), { '--digits': '0' }, 'no number column unless the page sets one');
  assert.deepEqual(ruleOf(`${P} .tool-diff.cc-row.keeps-room > .diff-rows`), { '--digits': String(DC.ROOM_DIGITS) }, 'a row that keeps the room keeps two columns');
  assert.deepEqual(ruleOf(`${P} .diff-n`), { 'min-width': 'calc(var(--digits) * 1ch)', 'padding-right': '0' }, 'the number as wide as the widest, nothing after it');
  assert.deepEqual(ruleOf(`${P} .diff-sign`), { 'box-sizing': 'border-box', width: '3ch', 'padding-left': 'min(calc(var(--digits) * 1ch), 1ch)' },
    'three columns for the sign, the sign one in when there are numbers');
  assert.deepEqual(ruleOf(`${P} .diff-sign:first-child`), { 'margin-left': 'calc(var(--digits) * 1ch)' }, 'a line without a number leaves the number column empty');
  assert.deepEqual(ruleOf('.diff-n'), { flex: 'none', 'min-width': '3ch', 'padding-right': '8px', 'text-align': 'right', color: 'var(--muted)', opacity: '0.7', 'user-select': 'none' },
    "a Codex page's numbers as they were");
  assert.deepEqual(ruleOf('.diff-sign'), { flex: 'none', width: '2ch', 'user-select': 'none' }, "a Codex page's signs as they were");
  assert.ok(CSS.indexOf(`${P} .diff-sign {`) > CSS.indexOf('\n.diff-sign {'), 'after the rules they replace');
});
