// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the line of the caret after a call row's pill or count on a Claude Code or OpenCode page
 * (media/claude-ended-fold.js caret()): a chevron pointing right through (6,4), (10,8) and (6,12) of its 16-unit box,
 * drawn as one open line, written in the relative form the page's other chevrons use; the pill's button and the
 * count's button draw the same one.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const EF = require('../../media/claude-ended-fold.js');
const { fakeEl } = require('./codex-fake-page');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'claude-ended-fold.js'), 'utf8');
/* The page's document for the caret: elements made as the page makes them. */
const DOC = { createElementNS: (ns, tag) => Object.assign(fakeEl(tag), { ns }) };

/* The points path data `d` passes through, one list per line it draws, and whether any line is closed; only the
   commands a caret could use (M, L, H, V, Z, absolute or relative). Throws on any other. */
function points(d) {
  const tokens = String(d).match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
  const lines = [];
  let x = 0, y = 0, cmd = '', closed = false, i = 0;
  const num = () => { const v = Number(tokens[i++]); assert.ok(Number.isFinite(v), `a number in ${d}`); return v; };
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': {
        const a = num(), b = num();
        x = rel ? x + a : a; y = rel ? y + b : b;
        lines.push([[x, y]]);
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L': { const a = num(), b = num(); x = rel ? x + a : a; y = rel ? y + b : b; lines[lines.length - 1].push([x, y]); break; }
      case 'H': { const a = num(); x = rel ? x + a : a; lines[lines.length - 1].push([x, y]); break; }
      case 'V': { const b = num(); y = rel ? y + b : b; lines[lines.length - 1].push([x, y]); break; }
      case 'Z': closed = true; break;
      default: throw new Error(`a command a caret does not use: ${cmd} in ${d}`);
    }
  }
  return { lines, closed };
}

/* The caret in a call row's state that `paint` has made a fold button of: `count` a change's count, else a pill. */
function caretOf(count) {
  const h = fakeEl('div');
  h.className = 'tool-head';
  h.setAttribute('role', 'button');
  const state = fakeEl('span');
  state.className = 'tool-state';
  if (count) {
    const add = fakeEl('span');
    add.className = 'n-add';
    add.textContent = '+1';
    state.append(add);
  } else state.textContent = 'Declined';
  const chev = fakeEl('span');
  chev.className = 'chev';
  h.append(state, chev);
  EF.paint(state, true, true, DOC);
  return state.children.find((c) => c.getAttribute('class') === EF.CARET);
}

test('the caret is a chevron pointing right through (6,4), (10,8) and (6,12) of its 16-unit box, one open line', () => {
  const svg = EF.caret(DOC);
  assert.equal(svg.getAttribute('viewBox'), '0 0 16 16');
  assert.equal(svg.children.length, 1, 'one line');
  const d = svg.children[0].getAttribute('d');
  assert.equal(d, EF.CARET_LINE);
  assert.deepEqual(points(d), { lines: [[[6, 4], [10, 8], [6, 12]]], closed: false });
  /* Turned 90 degrees about the box's middle, as claude-ended-fold.css turns it while the change shows: pointing down. */
  const down = points(d).lines[0].map(([px, py]) => [16 - py, px]);
  assert.deepEqual(down, [[12, 6], [8, 10], [4, 6]], 'turned, a chevron pointing down');
});

test("the line is written in the relative form of the page's other chevrons, and only there", () => {
  assert.equal(EF.CARET_LINE, 'M6 4l4 4-4 4');
  assert.match(EF.CARET_LINE, /^M[\d.]+ [\d.]+(?:[a-z][-\d. ]+)+$/, 'a move, then relative lines');
  assert.deepEqual([...SOURCE.matchAll(/setAttribute\('d', ([^)]+)\)/g)].map((m) => m[1]), ['CARET_LINE'], 'the file draws its line from that one constant');
  assert.doesNotMatch(SOURCE, /'M[-\d. ]+L[-\d. ]/, 'no line in the file written with absolute line commands');
});

test("the pill's button and the count's button draw the same caret", () => {
  const pill = caretOf(false);
  const count = caretOf(true);
  assert.ok(pill && count, 'both buttons have a caret');
  for (const c of [pill, count]) {
    assert.deepEqual([c.ns, c.getAttribute('viewBox'), c.getAttribute('aria-hidden'), c.children.length], ['http://www.w3.org/2000/svg', '0 0 16 16', 'true', 1]);
    assert.equal(c.children[0].getAttribute('d'), EF.CARET_LINE);
  }
});
