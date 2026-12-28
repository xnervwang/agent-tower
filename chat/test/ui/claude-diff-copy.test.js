// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a selection of a file's change takes and copies on a Claude Code or OpenCode page, as the Claude Code panel's
 * new look has it (media/claude-diff-copy.js, its rules in media/claude-diff-copy.css): the text after the change, a
 * removed line's code not selected, the text before it once a selection begins on a removed line, and a Claude Code
 * Write's row copying as the text it writes when a selection holds its whole box (copyOf), the page keeping that text
 * for each row's box.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DCP = require('../../media/claude-diff-copy.js');
const WF = require('../../media/claude-whole-file.js');
const { at } = require('./page-order');
const chatText = require('./page-text');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const PAGE = chatText.script();
const SRC = fs.readFileSync(path.join(MEDIA, 'claude-diff-copy.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-diff-copy.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/* The declarations of the rule whose selectors are `selectors`, in that order, '' for none. */
function rule(selectors) {
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].split(/,(?![^(]*\))/).map((x) => x.trim().replace(/\s+/g, ' '));
    if (JSON.stringify(sel) === JSON.stringify(selectors)) return m[2].replace(/\s+/g, ' ').trim();
  }
  return '';
}
const write = (content, more = {}) => ({ kind: 'tool', name: 'Write', input: JSON.stringify({ file_path: '/w/a.py', content }), ...more });
const TEXT = 'import os\n\ndef run():\n    return 1\n';

test('a Write of a new file copies as the text it writes', () => {
  const change = { kind: 'write', rows: TEXT.split('\n').slice(0, 4).map((t) => ({ k: '+', t })) };
  assert.equal(DCP.copyOf(write(TEXT), change, WF), TEXT, 'a whole file, its lines without numbers');
  const whole = { kind: 'edit', whole: true, rows: [{ k: ' ', t: 'import os', o: 1, n: 1 }, { k: ' ', t: 'x', o: 2, n: 2 }] };
  assert.equal(DCP.copyOf(write(TEXT), whole, WF), TEXT, "the whole text shown for a file that may hold secrets is a whole file's too");
});

test("a Write over a file copies as its text while each line the row shows added or unchanged is that text's line", () => {
  const rows = [{ k: ' ', t: '', o: 2, n: 2 }, { k: '-', t: 'def go():', o: 3 }, { k: '+', t: 'def run():', n: 3 }, { k: ' ', t: '    return 1', o: 4, n: 4 }];
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows }, WF), TEXT);
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows: [{ k: '~', count: 3 }, ...rows] }, WF), TEXT, 'a row of unchanged lines left out is no line');
  assert.equal(DCP.copyOf(write(TEXT.replace(/\n/g, '\r\n')), { kind: 'edit', rows }, WF), TEXT.replace(/\n/g, '\r\n'), "spaces at a line's ends aside");
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows: rows.map((r) => (r.k === '+' ? { ...r, t: 'def other():' } : r)) }, WF), null, 'a line the text does not have');
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows: rows.map((r) => (r.k === '+' ? { ...r, n: 9 } : r)) }, WF), null, 'a line the text has elsewhere');
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows: rows.map((r) => ({ ...r, n: undefined })) }, WF), null, 'lines without numbers that are not a whole file');
  assert.equal(DCP.copyOf(write(TEXT), { kind: 'edit', rows: [{ k: '-', t: 'gone', o: 1 }] }, WF), null, 'only removed lines');
  const long = `x = "${'a'.repeat(500)}"\n`;
  const cut = [{ k: '+', t: `${long.slice(0, 400)}…`, n: 1 }, { k: '-', t: 'x = 1', o: 1 }];
  assert.equal(DCP.copyOf(write(long), { kind: 'edit', rows: cut }, WF), long, 'a line the page cut short is the start of its line');
});

test("other rows copy as their lines: not a Write's, a text cut short or empty, no change", () => {
  const change = { kind: 'write', rows: [{ k: '+', t: 'a' }] };
  assert.equal(DCP.copyOf(write('a', { name: 'Edit' }), change, WF), null);
  assert.equal(DCP.copyOf(write('a', { name: 'write' }), change, WF), null, "OpenCode's write");
  assert.equal(DCP.copyOf({ kind: 'tool', name: 'Write', input: '{"file_path": "/w/a.py", "cont' }, change, WF), null, 'the input the page holds cut short');
  assert.equal(DCP.copyOf(write(''), change, WF), null, 'an empty text');
  assert.equal(DCP.copyOf(write('a'), null, WF), null);
  assert.equal(DCP.copyOf(null, change, WF), null);
  assert.equal(DCP.copyOf({ ...write('a'), kind: 'permission' }, change, WF), null);
});

test("a selection takes the text after the change, and before it once begun on a removed line, as the panel's", () => {
  const P = 'body[data-look="panel"] :is(.tool-diff.cc-row, .perm-diff.cc-card)';
  assert.equal(rule([`${P} :is(.d-del, .diff-split > .diff-cell.d-ctx:first-child) > .diff-text`,
    `${P}[data-selects-before] :is(.d-add, .diff-split > .diff-cell.d-ctx:last-child) > .diff-text`]), '-webkit-user-select: none; user-select: none;');
  assert.equal(rule([`${P}[data-selects-before] :is(.d-del, .diff-split > .diff-cell.d-ctx:first-child) > .diff-text`]), '-webkit-user-select: text; user-select: text;');
  assert.equal(DCP.BEFORE, '.diff-row.d-del, .diff-split > .diff-cell.d-ctx:first-child', 'the lines a selection begun on takes the text before the change');
  assert.equal(DCP.BOXES, '.tool-diff.cc-row, .perm-diff.cc-card');
  assert.match(SRC, /if \(e\.button !== 0 \|\| e\.shiftKey \|\| !ours\(\)\) return;/, 'a press of the main button without Shift, not on a Codex page');
  assert.match(SRC, /if \(on === box\.hasAttribute\(SELECTS_BEFORE\)\) return;\n\s*box\.toggleAttribute\(SELECTS_BEFORE, on\);\n\s*const sel = [^\n]*\n\s*if \(sel\) sel\.removeAllRanges\(\);/,
    'a change of the mark clears the selection');
  assert.match(SRC, /if \(at && !box\.contains\(at\.closest\(BEFORE\)\)\) box\.removeAttribute\(SELECTS_BEFORE\);/, 'unmarked once anchored outside those lines');
});

test("a copy of a Write's whole box: its lines hidden for that copy, the text in their place till the next frame", () => {
  assert.equal(rule(['body[data-look="panel"] .tool-diff.cc-row[data-copied] > :is(.diff-rows, .diff-rest)']), 'visibility: hidden;');
  assert.equal(rule(['body[data-look="panel"] .tool-diff.cc-row > pre[data-copy]']), 'margin: 0; white-space: pre-wrap; animation: cc-copy-takes-no-room 1ms forwards;');
  assert.match(CSS, /@keyframes cc-copy-takes-no-room \{\s*0%, 100% \{\s*position: absolute;\s*height: 1px;\s*overflow: hidden;\s*\}\s*\}/);
  assert.match(SRC, /if \(!text \|\| box\.hidden \|\| box\.closest\('\[hidden\]'\) \|\| !sel\.containsNode\(box, false\)\) continue;/, 'a box shown that the selection holds whole');
  assert.match(SRC, /doc\.addEventListener\('copy', \(\) => \{/);
});

test('the page follows it and keeps the text of each row, loading it before chat.js', () => {
  assert.ok(at('claude-diff-copy.js') > at('claude-diff-fold.js') && at('claude-diff-copy.js') < at('chat.js'));
  assert.match(PAGE, /const DCP = LOOK === 'panel' && window\.ClaudeDiffCopy \? window\.ClaudeDiffCopy\.follow\(window\) : null;/);
  assert.match(PAGE, /const nameChange = hook\('nameRowChange'\);\n\s*if \(nameChange\) nameChange\(entry, change, item\);\n\s*if \(DCP\) DCP\.keep\(entry\.diffBox, window\.ClaudeDiffCopy\.copyOf\(item, change, WF\)\);/);
});
