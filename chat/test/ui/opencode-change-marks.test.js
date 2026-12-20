// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The counts and marks of a call's row on an OpenCode page, as on a Claude Code page and as the Claude Code panel's
 * new look writes them (media/chat.js MARKS, changeLabel and the row's drawChange; media/claude-request-card.js
 * countParts and signOf): "+1 −1" with a minus sign (U+2212), the thousands grouped, a nought left out, a new file's
 * lines as "+N", and a line removed marked with the minus sign, in one column and side by side. A Codex page keeps its
 * own: "+1 -1", "+0", "3 lines" and a hyphen.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const RC = require('../../media/claude-request-card.js');
const vm = require('../../src/ui/view-model');
const { SCRIPTS } = require('../../src/ui/page-files');
const { el, fakeEl } = require('./codex-fake-page');
const chatText = require('./page-text');
const { pageHook } = require('./page-hook');

const PAGE = chatText.script();
const MINUS = '−';

/* The text of chat.js from the line that starts with `from` up to the one that starts with `to`. */
function slice(from, to) {
  const a = PAGE.indexOf(from);
  const b = PAGE.indexOf(to, a + from.length);
  assert.ok(a > 0 && b > a, `chat.js has ${from.trim()}`);
  return PAGE.slice(a, b);
}

/* MARKS as the page sets it on a page of `agent`, its window holding the request card's helpers. */
function marksOn(agent) {
  const line = PAGE.split('\n').find((l) => l.startsWith('  const MARKS = '));
  assert.ok(line, 'the page has MARKS');
  return new Function('AGENT', 'window', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${line}\nreturn MARKS;`)(agent, { ClaudeRequestCard: RC });
}

const document = { createTextNode: (t) => { const n = fakeEl('#text'); n._text = String(t); return n; } };
/* chat.js's diffCell, fileHead, splitRows, drawChange and changeLabel, on a page of `agent`. */
function pageOf(agent) {
  const code = slice('  /* `paint`, where given, fills the text of row `i` of the change', '\n  /* A todowrite call\'s list');
  return new Function('document', 'el', 'inFolder', 'AGENT', 'MARKS', 'hook', `const LOOK = AGENT === 'Codex' ? 'codex' : 'panel';\n${code}\nreturn { drawChange, changeLabel };`)(document, el, (t) => t, agent, marksOn(agent), pageHook({ AGENT: agent }));
}
const OPENCODE = pageOf('OpenCode');
const CODEX = pageOf('Codex');

/* What changeLabel writes for `change` on page `p`: its text and its parts. */
function labelOf(p, change) {
  const target = el('span', 'tool-state');
  p.changeLabel(target, change);
  return { text: target.textContent, parts: target.children.filter((c) => c.tagName !== '#TEXT').map((c) => [c.className, c.textContent]) };
}

/* The page's code that draws a call's row's change, run on page `p` with `MARKS` as on a page of `agent`; `wide` for a
   box wide enough to draw the change side by side. The marks of its lines, in order. */
function rowMarks(agent, p, change, wide) {
  const from = PAGE.indexOf('        if (entry.change !== change) {\n          entry.change = change;\n          const split = SIDES');
  const to = PAGE.indexOf('\n        }\n', from) + 10;
  assert.ok(from > 0 && to > from, "the page draws a row's change");
  const SIDES = { of: () => wide, follow: () => {} };
  const run = new Function('entry', 'change', 'SIDES', 'MARKS', 'CD', 'rowPainter', 'drawChange', 'window', PAGE.slice(from, to));
  const entry = { diffBox: el('div', 'tool-diff'), change: undefined };
  run(entry, change, SIDES, marksOn(agent), null, () => null, p.drawChange, {});
  const signs = [];
  const walk = (n) => { for (const c of n.children) { if (String(c.className).split(' ').includes('diff-sign')) signs.push(c.textContent); else walk(c); } };
  walk(entry.diffBox);
  return signs;
}

/* The change OpenCode's own call gives, as the chat's view makes it of the events the engine sends. */
function changeOfCall(name, input) {
  const at = Date.UTC(2026, 0, 5, 9, 0, 0);
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll([
    { type: 'turnStart', turnId: 't1', at },
    { type: 'toolCall', id: 'call-1', name, input, at: at + 1000 },
    { type: 'toolResult', id: 'call-1', content: 'done', at: at + 2000 },
  ], s, at + 3000);
  const item = vm.toView(s).items.find((i) => i.kind === 'tool');
  assert.ok(item && item.change, `the view gives OpenCode's ${name} call a change`);
  return item.change;
}

test('an OpenCode page takes the request card\'s marks and counts, as a Claude Code page does; a Codex page does not', () => {
  assert.equal(marksOn('OpenCode'), RC);
  assert.equal(marksOn('Claude Code'), RC);
  assert.equal(marksOn('Codex'), null);
  const at = (f) => SCRIPTS.findIndex((e) => e[0] === 'media' && e[1] === f);
  assert.ok(at('claude-request-card.js') >= 0 && at('claude-request-card.js') < at('chat.js'), 'the page loads the request card before chat.js, on every page');
  assert.match(PAGE, /const RC = AGENT === 'Claude Code' && window\.ClaudeRequestCard/, "the card's answers, its menu of places and its file lines stay Claude Code's");
});

test('an OpenCode row counts its lines as the Claude Code panel\'s new look does: "+1 −1", the thousands grouped, a nought left out', () => {
  assert.deepEqual(labelOf(OPENCODE, { kind: 'edit', added: 1, removed: 1 }), { text: `+1 ${MINUS}1`, parts: [['n-add', '+1'], ['n-del', `${MINUS}1`]] });
  assert.equal(labelOf(OPENCODE, { kind: 'edit', added: 1204, removed: 31 }).text, `+1,204 ${MINUS}31`);
  assert.deepEqual(labelOf(OPENCODE, { kind: 'edit', added: 0, removed: 3 }), { text: `${MINUS}3`, parts: [['n-del', `${MINUS}3`]] });
  assert.deepEqual(labelOf(OPENCODE, { kind: 'edit', added: 2, removed: 0 }), { text: '+2', parts: [['n-add', '+2']] });
  assert.deepEqual(labelOf(OPENCODE, { kind: 'edit', added: 0, removed: 0 }), { text: '', parts: [] }, 'nothing for a change of no lines');
  assert.ok(!labelOf(OPENCODE, { kind: 'edit', added: 5, removed: 5 }).text.includes('-'), 'no hyphen');
});

test("an OpenCode row of a new file counts its lines as added, as Claude Code's panel counts a new file's", () => {
  assert.deepEqual(labelOf(OPENCODE, { kind: 'write', added: 8, removed: 0 }), { text: '+8', parts: [['n-add', '+8']] });
  assert.deepEqual(labelOf(OPENCODE, { kind: 'write', added: 1, removed: 0 }), { text: '+1', parts: [['n-add', '+1']] });
});

test("OpenCode's own edit and write calls count as the panel does, from the change the chat's view makes of them", () => {
  const edit = changeOfCall('edit', { filePath: '/work/app/limits.js', oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' });
  assert.equal(labelOf(OPENCODE, edit).text, `+1 ${MINUS}1`);
  const many = changeOfCall('edit', { filePath: '/work/app/table.js', oldString: Array.from({ length: 31 }, (_, i) => `old ${i}`).join('\n'),
    newString: Array.from({ length: 1204 }, (_, i) => `new ${i}`).join('\n') });
  assert.equal(labelOf(OPENCODE, many).text, `+1,204 ${MINUS}31`);
  const write = changeOfCall('write', { filePath: '/work/app/total.js', content: 'const a = 1;\nconst b = 2;\nmodule.exports = a + b;\n' });
  assert.equal(write.kind, 'write');
  assert.equal(labelOf(OPENCODE, write).text, '+3');
});

test("an OpenCode row marks a line removed with the minus sign, in one column and side by side", () => {
  const change = { kind: 'edit', added: 1, removed: 1, more: 0, rows: [{ k: ' ', t: 'const NAME = "x";' }, { k: '-', t: 'const LIMIT = 10;' }, { k: '+', t: 'const LIMIT = 12;' }] };
  assert.deepEqual(rowMarks('OpenCode', OPENCODE, change, false), ['', MINUS, '+']);
  assert.deepEqual(rowMarks('OpenCode', OPENCODE, change, true), ['', '', MINUS, '+'], 'the unchanged line on both sides, the removed one at the left');
  assert.deepEqual(rowMarks('Claude Code', pageOf('Claude Code'), change, false), ['', MINUS, '+'], 'as on a Claude Code page');
});

test('a Codex page keeps its own counts and marks', () => {
  assert.deepEqual(labelOf(CODEX, { kind: 'edit', added: 1, removed: 1 }), { text: '+1 -1', parts: [['n-add', '+1'], ['n-del', '-1']] });
  assert.equal(labelOf(CODEX, { kind: 'edit', added: 1204, removed: 0 }).text, '+1204');
  assert.equal(labelOf(CODEX, { kind: 'edit', added: 0, removed: 0 }).text, '+0');
  assert.equal(labelOf(CODEX, { kind: 'write', added: 3, removed: 0 }).text, '3 lines');
  const change = { kind: 'edit', added: 1, removed: 1, more: 0, rows: [{ k: '-', t: 'a' }, { k: '+', t: 'b' }] };
  assert.deepEqual(rowMarks('Codex', CODEX, change, false), ['-', '+']);
});
