// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for a code block's copy icon on a Claude Code or OpenCode page (chat.js copySquares): two squares with round
 * corners in lines, the front one over the top left of the one behind, as the Claude Code panel's new look draws its
 * copy icon (on a 16 unit grid, the front square from 2.625 to 10.375 each way, the one behind shown from 10.375 across
 * and down to 13.375, lines 1.25 wide with round ends and joins, 16px). A Codex page keeps Codex's copy icon, before a
 * copy and after its tick.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const body = (name) => {
  const at = PAGE.indexOf(`  function ${name}(`);
  return at < 0 ? '' : PAGE.slice(at, PAGE.indexOf('\n  }\n', at) + 4);
};

/* The points a path of h, v and a commands goes through, from its first M. */
function pathPoints(d) {
  const tokens = d.match(/[MmHhVvAa]|-?\d*\.?\d+/g);
  let x = 0, y = 0, i = 0;
  const pts = [];
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const c = tokens[i++];
    if (c === 'M') { x = num(); y = num(); }
    else if (c === 'h') x += num();
    else if (c === 'v') y += num();
    else if (c === 'a') { i += 5; x += num(); y += num(); }
    pts.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
  }
  return pts;
}

test('the icon is two squares in lines 1.25 wide with round ends, 16px', () => {
  const f = body('copySquares');
  for (const [k, v] of [['width', '16'], ['height', '16'], ['viewBox', '0 0 16 16'], ['fill', 'none'], ['stroke', 'currentColor'],
    ['stroke-width', '1.25'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) {
    assert.ok(f.includes(`svg.setAttribute('${k}', '${v}');`), k);
  }
  assert.match(f, /\['x', '2\.625'\], \['y', '2\.625'\], \['width', '7\.75'\], \['height', '7\.75'\], \['rx', '1\.6'\]/);
});

test('the square behind shows from the front one\'s right side across and down to its own corner, and back up under it', () => {
  const d = /back\.setAttribute\('d', '([^']+)'\)/.exec(body('copySquares'))[1];
  const pts = pathPoints(d);
  assert.deepEqual(pts[0], [10.375, 5.625], 'starts on the front square\'s right side');
  assert.deepEqual(pts.at(-1), [5.625, 10.375], 'ends on the front square\'s bottom side');
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  assert.equal(Math.max(...xs), 13.375);
  assert.equal(Math.max(...ys), 13.375);
  assert.equal(Math.min(...xs), 5.625);
  assert.equal(Math.min(...ys), 5.625);
});

test('a code block\'s copy button draws it on a Claude Code or OpenCode page and keeps Codex\'s icon on a Codex page', () => {
  assert.match(body('codeCopyIcon'), /const cxCopy = hook\('copyIcon'\);\n\s*return cxCopy \? cxCopy\(\) : copySquares\(\);/);
  assert.match(chatText.script(), /function copyIcon\(\) \{\n\s*return icon\('copy'\);/);
  assert.match(PAGE, /const btn = el\('button', 'copy'\);[\s\S]{0,200}btn\.appendChild\(codeCopyIcon\(\)\);/);
  assert.match(PAGE, /copy\.replaceChildren\(icon\('check'\)\);[\s\S]{0,120}copy\.replaceChildren\(codeCopyIcon\(\)\); copy\.title = 'Copy code';/,
    'back to the same icon after the tick');
  assert.ok(!PAGE.includes("btn.appendChild(icon('copy'));\n      wrap.appendChild(btn);"));
  assert.match(CSS, /body\[data-look="panel"\] \.code > \.copy > \.copy-squares \{\n\s*flex: none;/);
});
